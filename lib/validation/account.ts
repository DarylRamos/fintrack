import { z } from "zod";

import { ACCOUNT_KINDS } from "@/lib/accounts/kinds";
import { type AmountProblem, parseSignedAmountInput } from "@/lib/money/amount";
import { currencyDecimals, type CurrencyCode } from "@/lib/money/currencies";
import { amountMessage, currencySchema } from "@/lib/validation/money";

// An account's fields (unit 2.4), shared by the account dialog (browser) and the account actions
// (server). Holds no secrets. See context/feature-specs/phase-2/2.4-accounts.md, Validation.

export const ACCOUNT_NAME_MAX_LENGTH = 40;

// Accounts per user, archived ones included (Question E).
export const ACCOUNTS_MAX = 30;

// Trimmed; 1 to 40 characters (counted as characters, like Postgres's varchar), with no control
// characters such as a line break or tab. Unique per user ignoring case, which only the database knows.
export const accountNameSchema = z
  .string({ error: "Enter a name." })
  .trim()
  .refine((value) => value !== "", { message: "Enter a name." })
  .refine((value) => [...value].length <= ACCOUNT_NAME_MAX_LENGTH, {
    message: `Use at most ${ACCOUNT_NAME_MAX_LENGTH} characters.`,
  })
  .refine((value) => !/\p{Cc}/u.test(value), { message: "Remove line breaks and tabs." });

export const accountKindSchema = z.enum(ACCOUNT_KINDS, { error: "Choose a kind of account." });

// One message per reason an opening balance was refused. A sign is allowed, so "empty", "format" and
// "sign" share the example; decimal places and the range use unit 2.1's wording.
export function openingBalanceMessage(reason: AmountProblem, currency: CurrencyCode): string {
  switch (reason) {
    case "empty":
    case "format":
    case "sign":
    case "zero":
      return currencyDecimals(currency) === 0
        ? "Enter an amount, such as 0 or -250."
        : "Enter an amount, such as 0 or -250.00.";
    case "decimals":
    case "too-large":
      return amountMessage(reason, currency);
  }
}

// Left empty, the opening balance is zero ("Zero by default", Data Model); the field's placeholder shows
// 0.00.
function withDefaultZero(text: string): string {
  return text.trim() === "" ? "0" : text;
}

// The opening balance is checked whenever the currency is valid, even while other fields fail (Zod's
// `when`), so one submit shows every problem. The final transform swaps in the signed canonical string
// ("-1,200" becomes "-1200.00"). Unknown keys (an `id` or `userId`) are dropped. Parsing the output again
// gives the same result.
export const accountSchema = z
  .object({
    name: accountNameSchema,
    kind: accountKindSchema,
    currency: currencySchema,
    openingBalance: z.string({ error: "Enter an amount, such as 0 or -250.00." }),
  })
  .superRefine(
    (value, ctx) => {
      const parsed = parseSignedAmountInput(withDefaultZero(value.openingBalance), value.currency);
      if (!parsed.ok) {
        ctx.addIssue({
          code: "custom",
          path: ["openingBalance"],
          message: openingBalanceMessage(parsed.reason, value.currency),
        });
      }
    },
    {
      when: ({ value }) => {
        const fields = value as { openingBalance?: unknown; currency?: unknown } | null;
        return typeof fields?.openingBalance === "string" && currencySchema.safeParse(fields.currency).success;
      },
    },
  )
  .transform((value, ctx) => {
    const parsed = parseSignedAmountInput(withDefaultZero(value.openingBalance), value.currency);
    if (!parsed.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["openingBalance"],
        message: openingBalanceMessage(parsed.reason, value.currency),
      });
      return z.NEVER;
    }
    return { ...value, openingBalance: parsed.amount };
  });

export type AccountInput = z.input<typeof accountSchema>;
export type AccountValues = z.output<typeof accountSchema>;

// An account's ID, checked before any query, so a malformed one never reaches Postgres.
export const accountIdSchema = z.uuid();

// Whether `typed` confirms deleting the account called `name` (Question E2; unit 2.5, F4): the same name
// ignoring case and surrounding spaces. Used by the delete dialog and again by the data layer.
export function nameMatches(typed: string, name: string): boolean {
  return typed.trim().toLowerCase() === name.trim().toLowerCase();
}

export const CONFIRM_NAME_MESSAGE = "Type the account's name to confirm.";

// What the user typed in the delete dialog, or null when the account has no history to confirm.
export const confirmNameSchema = z.union(
  [
    z
      .string()
      .trim()
      .refine((value) => [...value].length <= ACCOUNT_NAME_MAX_LENGTH, { message: CONFIRM_NAME_MESSAGE }),
    z.null(),
  ],
  { error: CONFIRM_NAME_MESSAGE },
);

// The delete dialog's choices (unit 2.5): the checkbox "Also delete its transactions" (owner's answer F)
// and the typed name, which the data layer requires for any account with history, checked or not (F4).
export const deleteAccountSchema = z.object(
  {
    deleteHistory: z.boolean({ error: "Choose whether to delete its transactions." }),
    confirmName: confirmNameSchema,
  },
  { error: CONFIRM_NAME_MESSAGE },
);

export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;
