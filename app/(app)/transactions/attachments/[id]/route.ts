import { NextResponse, type NextRequest } from "next/server";

import { TWO_FACTOR_PATH } from "@/lib/auth/paths";
import { getSessionStatus } from "@/lib/auth/session";
import { getAttachment } from "@/lib/db/attachments";
import { createOpenUrl, receiptPath } from "@/lib/storage/receipts";
import { attachmentIdSchema } from "@/lib/validation/attachment";

// Opens a receipt (unit 2.7): checks the session and that the receipt is the user's own, finished and
// attached, then answers 303 to a Storage link that lasts 60 seconds. Every open asks again, so an
// address copied elsewhere is worthless without the owner's session. The preview's <img> and the
// "Open in new tab" / "Open PDF" links point here. A missing or another user's receipt is a plain 404,
// the same for both. The proxy already sends a signed-out browser to sign-in; this checks again, as
// every data endpoint does. Never logs the ID, path or link. See
// context/feature-specs/phase-2/2.7-receipt-attachments.md, Server Actions and the Open Route.

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function notFound(): NextResponse {
  return noStore(new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain" } }));
}

export async function GET(request: NextRequest, { params }: RouteContext<"/transactions/attachments/[id]">) {
  const { state, user } = await getSessionStatus();
  if (state === "needs-2fa") {
    return noStore(NextResponse.redirect(new URL(TWO_FACTOR_PATH, request.url), 303));
  }
  if (state !== "signed-in" || !user) {
    return noStore(NextResponse.redirect(new URL("/sign-in", request.url), 303));
  }

  const parsedId = attachmentIdSchema.safeParse((await params).id);
  if (!parsedId.success) {
    return notFound();
  }
  const receipt = await getAttachment(user.userId, parsedId.data);
  if (!receipt) {
    return notFound();
  }
  const url = await createOpenUrl(receiptPath(user.userId, receipt));
  if (!url) {
    return noStore(new NextResponse("Couldn't open this receipt. Try again.", { status: 502 }));
  }
  return noStore(NextResponse.redirect(url, 303));
}
