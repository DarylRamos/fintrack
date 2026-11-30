-- CreateEnum
CREATE TYPE "account_kind" AS ENUM ('cash', 'bank', 'credit_card', 'e_wallet', 'other');

-- AlterTable
-- No backfill (unit 2.4, Question C2): the owner deletes every transaction before this migration. Postgres
-- refuses a NOT NULL column with no default on a table that has rows, so if any is left, the whole
-- migration fails and changes nothing.
ALTER TABLE "transactions" ADD COLUMN     "account_id" UUID NOT NULL;

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "kind" "account_kind" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "opening_balance" DECIMAL(19,4) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_id_user_id_currency_key" ON "accounts"("id", "user_id", "currency");

-- CreateIndex
CREATE INDEX "transactions_user_id_account_id_idx" ON "transactions"("user_id", "account_id");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_user_id_currency_fkey" FOREIGN KEY ("account_id", "user_id", "currency") REFERENCES "accounts"("id", "user_id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Hand-added (unit 2.4). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "accounts" ADD CONSTRAINT "accounts_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');
-- Signed (a credit card owing money starts below 0), up to 999,999,999,999 either way.
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_opening_balance_range" CHECK (abs("opening_balance") < 1000000000000);

-- Names are unique per user ignoring case, archived accounts included, so restoring one never makes a
-- duplicate. An expression index, which Prisma can't express, so it lives only here (and in a comment in
-- schema.prisma).
CREATE UNIQUE INDEX "accounts_user_id_name_key" ON "accounts"("user_id", lower("name"));
