import { Banknote, CreditCard, Landmark, Smartphone, Wallet, type LucideIcon } from "lucide-react";

// The kinds of account (unit 2.4, Question B2), in the order the Kind select lists them. The values match
// the Postgres enum `account_kind` (prisma/schema.prisma); the labels and icons are only shown, never
// stored. A debit card or a savings account is a Bank account. Holds no secrets and no database code, so
// forms and the server share it. See context/feature-specs/phase-2/2.4-accounts.md, Data Model.

export const ACCOUNT_KINDS = ["cash", "bank", "credit_card", "e_wallet", "other"] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

// A new account starts as a bank account (Pages and UI).
export const DEFAULT_ACCOUNT_KIND: AccountKind = "bank";

export const ACCOUNT_KIND_LABELS: Readonly<Record<AccountKind, string>> = {
  cash: "Cash",
  bank: "Bank account",
  credit_card: "Credit card",
  e_wallet: "E-wallet",
  other: "Other",
};

// Decorative: each row also names its kind in words.
export const ACCOUNT_KIND_ICONS: Readonly<Record<AccountKind, LucideIcon>> = {
  cash: Banknote,
  bank: Landmark,
  credit_card: CreditCard,
  e_wallet: Smartphone,
  other: Wallet,
};
