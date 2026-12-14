import { z } from "zod";

import { parseAmountInput } from "@/lib/money/amount";
import { currencyDecimals, type CurrencyCode } from "@/lib/money/currencies";
import { amountMessage, currencySchema } from "@/lib/validation/money";
import { occurredOnSchema } from "@/lib/validation/transaction";

// A transfer's fields (unit 2.5), shared by the Transfer tab (browser) and the transfer actions (server).
// Holds no secrets. The form sets each currency from the chosen account; whether each account is the
// user's own, in that currency, is the data layer's check (the composite foreign keys), since the schema
// can't know. See context/feature-specs/phase-2/2.5-transfers.md, Validation.

export const TRANSFER_NOTE_MAX_LENGTH = 100;

export const FROM_REQUIRED_MESSAGE = "Choose the account the money left.";
export const TO_REQUIRED_MESSAGE = "Choose the account the money went to.";
export const SAME_ACCOUNT_MESSAGE = "Choose two different accounts.";
export const TO_AMOUNT_REQUIRED_MESSAGE = "Enter the amount received.";
export const FEE_FORMAT_MESSAGE = "Enter a fee, such as 1.50, or leave it empty.";
// A refusal from the database: the account isn't one of the user's in that currency.
export const TRANSFER_ACCOUNT_MESSAGE = "Choose an account from the list.";

// Optional text: a missing value, null or "" (after trimming) is null.
const optionalText = z
  .union([z.string(), z.null()], { error: "Enter text." })
  .optional()
  .transform((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  });

export const transferNoteSchema = optionalText
  .refine((value) => value === null || [...value].length <= TRANSFER_NOTE_MAX_LENGTH, {
    message: `Use at most ${TRANSFER_NOTE_MAX_LENGTH} characters.`,
  })
  .refine((value) => value === null || !/\p{Cc}/u.test(value), { message: "Remove line breaks and tabs." });

const feeSchema = z
  .union([z.string(), z.null()], { error: FEE_FORMAT_MESSAGE })
  .optional()
  .transform((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  });

// The fee's own wording for an unreadable value; decimal places and the range use unit 2.1's.
function feeMessage(reason: Parameters<typeof amountMessage>[0], currency: CurrencyCode): string {
  if (reason === "decimals" || reason === "too-large") {
    return amountMessage(reason, currency);
  }
  return currencyDecimals(currency) === 0 ? "Enter a fee, such as 150, or leave it empty." : FEE_FORMAT_MESSAGE;
}

const shape = {
  fromAccountId: z.uuid({ error: FROM_REQUIRED_MESSAGE }),
  toAccountId: z.uuid({ error: TO_REQUIRED_MESSAGE }),
  fromCurrency: currencySchema,
  toCurrency: currencySchema,
  amount: z.string({ error: "Enter an amount." }),
  // Asked only when the currencies differ; ignored (and set to `amount`) when they match.
  toAmount: z.union([z.string(), z.null()]).optional(),
  fee: feeSchema,
  occurredOn: occurredOnSchema,
  note: transferNoteSchema,
};

interface Loose {
  fromAccountId?: unknown;
  toAccountId?: unknown;
  fromCurrency?: unknown;
  toCurrency?: unknown;
  amount?: unknown;
  toAmount?: unknown;
  fee?: unknown;
}

const validCurrency = (value: unknown) => currencySchema.safeParse(value).success;

// Each check runs whenever its own inputs are valid, even while other fields fail (Zod's `when`), so one
// submit shows every problem. The final transform swaps in the canonical strings ("1,234.5" becomes
// "1234.50") and, in one currency, sets `toAmount` to `amount`. Unknown keys (an `id` or `userId`) are
// dropped. Parsing the output again gives the same result.
export const transferSchema = z
  .object(shape)
  .superRefine(
    (value, ctx) => {
      if (value.fromAccountId === value.toAccountId) {
        ctx.addIssue({ code: "custom", path: ["toAccountId"], message: SAME_ACCOUNT_MESSAGE });
      }
    },
    {
      when: ({ value }) => {
        const v = value as Loose | null;
        return z.uuid().safeParse(v?.fromAccountId).success && z.uuid().safeParse(v?.toAccountId).success;
      },
    },
  )
  .superRefine(
    (value, ctx) => {
      const parsed = parseAmountInput(value.amount, value.fromCurrency);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", path: ["amount"], message: amountMessage(parsed.reason, value.fromCurrency) });
      }
    },
    {
      when: ({ value }) => {
        const v = value as Loose | null;
        return typeof v?.amount === "string" && validCurrency(v.fromCurrency);
      },
    },
  )
  .superRefine(
    (value, ctx) => {
      if (value.fromCurrency === value.toCurrency) {
        return;
      }
      const text = value.toAmount ?? "";
      if (text.trim() === "") {
        ctx.addIssue({ code: "custom", path: ["toAmount"], message: TO_AMOUNT_REQUIRED_MESSAGE });
        return;
      }
      const parsed = parseAmountInput(text, value.toCurrency);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", path: ["toAmount"], message: amountMessage(parsed.reason, value.toCurrency) });
      }
    },
    {
      when: ({ value }) => {
        const v = value as Loose | null;
        return (
          (v?.toAmount === undefined || v.toAmount === null || typeof v.toAmount === "string") &&
          validCurrency(v?.fromCurrency) &&
          validCurrency(v?.toCurrency)
        );
      },
    },
  )
  .superRefine(
    (value, ctx) => {
      if (value.fee === null) {
        return;
      }
      const parsed = parseAmountInput(value.fee, value.fromCurrency);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", path: ["fee"], message: feeMessage(parsed.reason, value.fromCurrency) });
      }
    },
    {
      when: ({ value }) => {
        const v = value as Loose | null;
        return (v?.fee === undefined || v.fee === null || typeof v.fee === "string") && validCurrency(v?.fromCurrency);
      },
    },
  )
  .transform((value, ctx) => {
    const amount = parseAmountInput(value.amount, value.fromCurrency);
    const sameCurrency = value.fromCurrency === value.toCurrency;
    const toAmount = sameCurrency ? amount : parseAmountInput(value.toAmount ?? "", value.toCurrency);
    const fee = value.fee === null ? null : parseAmountInput(value.fee, value.fromCurrency);
    // The refinements above already reported these; this keeps the types honest.
    if (!amount.ok || !toAmount.ok || (fee !== null && !fee.ok)) {
      ctx.addIssue({ code: "custom", message: "Check the highlighted fields." });
      return z.NEVER;
    }
    return {
      fromAccountId: value.fromAccountId,
      toAccountId: value.toAccountId,
      fromCurrency: value.fromCurrency,
      toCurrency: value.toCurrency,
      amount: amount.amount,
      toAmount: toAmount.amount,
      fee: fee === null ? null : fee.amount,
      occurredOn: value.occurredOn,
      note: value.note,
    };
  });

export type TransferInput = z.input<typeof transferSchema>;
export type TransferValues = z.output<typeof transferSchema>;

// A transfer's ID, checked before any query, so a malformed one never reaches Postgres.
export const transferIdSchema = z.uuid();
