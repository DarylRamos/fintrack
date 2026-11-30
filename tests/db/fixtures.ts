import { randomUUID } from "node:crypto";

import type { Client } from "pg";

import { createAccount } from "@/lib/db/accounts";
import type { CurrencyCode } from "@/lib/money/currencies";

// Shared set-up for the database tests (unit 2.4): every transaction needs an account in its own
// currency, so tests that aren't about accounts get one per user and currency through the data layer.
// The test file stubs `server-only` (vi.mock is hoisted there).

const accounts = new Map<string, string>();

// The ID of `userId`'s test account in `currency`, created on first use.
export async function accountFor(userId: string, currency: CurrencyCode): Promise<string> {
  const key = `${userId}:${currency}`;
  const known = accounts.get(key);
  if (known) {
    return known;
  }
  const created = await createAccount(userId, { name: `Test ${currency}`, kind: "bank", currency, openingBalance: "0" });
  if ("error" in created) {
    throw new Error("The test account was refused.");
  }
  accounts.set(key, created.id);
  return created.id;
}

// An account inserted with raw SQL, for tests of the tables' own constraints. A random name by default,
// so several per user never clash on the unique name index.
export async function insertAccount(
  client: Client,
  userId: string,
  currency = "SGD",
  name = `Raw ${randomUUID().slice(0, 8)}`,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `insert into accounts (user_id, name, kind, currency, opening_balance, updated_at)
     values ($1, $2, 'cash', $3, 0, now()) returning id::text as id`,
    [userId, name, currency],
  );
  return result.rows[0].id;
}
