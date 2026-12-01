-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "transfer_id" UUID;

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "from_account_id" UUID,
    "from_amount" DECIMAL(19,4) NOT NULL,
    "from_currency" CHAR(3) NOT NULL,
    "to_account_id" UUID,
    "to_amount" DECIMAL(19,4) NOT NULL,
    "to_currency" CHAR(3) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "note" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transfers_user_id_occurred_on_created_at_idx" ON "transfers"("user_id", "occurred_on" DESC, "created_at" DESC);

-- CreateIndex
CREATE INDEX "transfers_user_id_from_account_id_idx" ON "transfers"("user_id", "from_account_id");

-- CreateIndex
CREATE INDEX "transfers_user_id_to_account_id_idx" ON "transfers"("user_id", "to_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_id_user_id_key" ON "transfers"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_transfer_id_user_id_key" ON "transactions"("transfer_id", "user_id");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_transfer_id_user_id_fkey" FOREIGN KEY ("transfer_id", "user_id") REFERENCES "transfers"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_account_id_user_id_from_currency_fkey" FOREIGN KEY ("from_account_id", "user_id", "from_currency") REFERENCES "accounts"("id", "user_id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_account_id_user_id_to_currency_fkey" FOREIGN KEY ("to_account_id", "user_id", "to_currency") REFERENCES "accounts"("id", "user_id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- Hand-added (unit 2.5). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "transfers" ENABLE ROW LEVEL SECURITY;

-- A transfer moves money between two different accounts. A side whose account was deleted with its
-- history is null, and a comparison with null passes the check.
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_accounts_differ" CHECK ("from_account_id" <> "to_account_id");
-- When both sides are gone, lib/db/transfers.ts deletes the row.
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_has_a_side" CHECK ("from_account_id" IS NOT NULL OR "to_account_id" IS NOT NULL);
-- In one currency, what arrived is what left (Question B); across currencies the two amounts differ.
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_amounts_match" CHECK ("from_currency" <> "to_currency" OR "from_amount" = "to_amount");
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_amount_range" CHECK ("from_amount" > 0 AND "from_amount" < 1000000000000);
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_amount_range" CHECK ("to_amount" > 0 AND "to_amount" < 1000000000000);
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_currency_format" CHECK ("from_currency" ~ '^[A-Z]{3}$');
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_currency_format" CHECK ("to_currency" ~ '^[A-Z]{3}$');
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_note_not_blank" CHECK ("note" IS NULL OR length(btrim("note")) > 0);

-- A transfer's fee is always an expense (Question C).
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_transfer_fee_is_expense" CHECK ("transfer_id" IS NULL OR "type" = 'expense');

-- Names stay unique per user ignoring case among live accounts (archived ones included), so a deleted
-- account's name can be used again (owner's answer F1). A partial expression index, which Prisma can't
-- express, so it lives only here (and in a comment in schema.prisma). Every existing row has
-- deleted_at null and already met the stricter index, so the new one builds on a database with data.
DROP INDEX "accounts_user_id_name_key";
CREATE UNIQUE INDEX "accounts_user_id_name_key" ON "accounts"("user_id", lower("name")) WHERE "deleted_at" IS NULL;
