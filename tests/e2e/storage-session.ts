import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import type { BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Supabase Storage called directly with a browser's own session (unit 2.7), for the tests that check
// Storage's policies refuse what the app never asks for: another user's folder, and a session that
// still owes its 2FA code. The session is read from the context's auth cookie, as @supabase/ssr writes
// it (possibly in chunks, "base64-" then base64url JSON). The project's URL and publishable key are
// public values from .env.local. Nothing here prints the token, the user ID or any path. See
// context/feature-specs/phase-2/2.7-receipt-attachments.md, step 6.

const AUTH_COOKIE = /^sb-[a-z0-9]+-auth-token(?:\.(\d+))?$/;

function publicEnv() {
  const fromFile = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  return {
    url: fromFile.NEXT_PUBLIC_SUPABASE_URL ?? "",
    key: fromFile.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  };
}

async function sessionOf(context: BrowserContext): Promise<{ accessToken: string; userId: string }> {
  const chunks = (await context.cookies())
    .map((cookie) => ({ cookie, match: AUTH_COOKIE.exec(cookie.name) }))
    .filter((item) => item.match !== null)
    .sort((a, b) => Number(a.match?.[1] ?? -1) - Number(b.match?.[1] ?? -1));
  if (chunks.length === 0) {
    throw new Error("No Supabase session cookie in this browser context");
  }
  let raw = chunks.map((item) => item.cookie.value).join("");
  if (raw.startsWith("base64-")) {
    raw = Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8");
  }
  const session = JSON.parse(raw) as { access_token: string; user: { id: string } };
  return { accessToken: session.access_token, userId: session.user.id };
}

// The `receipts` bucket as this browser's session sees it, and the session's user ID (never printed).
export async function receiptsBucketFor(context: BrowserContext) {
  const { url, key } = publicEnv();
  const { accessToken, userId } = await sessionOf(context);
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  return { bucket: supabase.storage.from("receipts"), userId };
}

// A tiny real PNG (1×1) and PDF, made in the test: no fixture files, nothing personal.
export const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n" +
    "trailer<</Root 1 0 R>>\n%%EOF\n",
);
