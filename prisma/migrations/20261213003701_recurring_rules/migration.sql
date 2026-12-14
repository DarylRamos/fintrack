-- CreateEnum
CREATE TYPE "recurring_unit" AS ENUM ('day', 'week', 'month', 'year');

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "recurring_on" DATE,
ADD COLUMN     "recurring_rule_id" UUID;

-- CreateTable
CREATE TABLE "recurring_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID,
    "description" VARCHAR(100) NOT NULL,
    "interval_unit" "recurring_unit" NOT NULL,
    "interval_count" SMALLINT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "occurrence_limit" SMALLINT,
    "posted_count" INTEGER NOT NULL DEFAULT 0,
    "last_posted_on" DATE,
    "next_due_on" DATE,
    "paused_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recurring_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recurring_rules_user_id_next_due_on_idx" ON "recurring_rules"("user_id", "next_due_on");

-- CreateIndex
CREATE INDEX "recurring_rules_user_id_account_id_idx" ON "recurring_rules"("user_id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_rules_id_user_id_key" ON "recurring_rules"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_recurring_rule_id_recurring_on_key" ON "transactions"("recurring_rule_id", "recurring_on");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_rule_id_user_id_fkey" FOREIGN KEY ("recurring_rule_id", "user_id") REFERENCES "recurring_rules"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_account_id_user_id_currency_fkey" FOREIGN KEY ("account_id", "user_id", "currency") REFERENCES "accounts"("id", "user_id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_category_id_user_id_type_fkey" FOREIGN KEY ("category_id", "user_id", "type") REFERENCES "categories"("id", "user_id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;




-- Hand-added (unit 4.1a). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "recurring_rules" ENABLE ROW LEVEL SECURITY;

-- A rule holds a transaction's fields, with a transaction's rules.
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_amount_range" CHECK ("amount" > 0 AND "amount" < 1000000000000);
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_description_not_blank" CHECK (length(btrim("description")) > 0);
-- Every 1 to 99 days, weeks, months or years (Question A).
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_interval_count_range" CHECK ("interval_count" BETWEEN 1 AND 99);
-- An end date is on or after the start; a limit is 1 to 999 entries; never both (Question C).
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_ends_on_after_start" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on");
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_occurrence_limit_range" CHECK ("occurrence_limit" IS NULL OR "occurrence_limit" BETWEEN 1 AND 999);
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_one_end" CHECK ("ends_on" IS NULL OR "occurrence_limit" IS NULL);
-- Entries added so far never pass the limit.
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_posted_count_range" CHECK ("posted_count" >= 0 AND ("occurrence_limit" IS NULL OR "posted_count" <= "occurrence_limit"));
-- The next date is a date of the rule: on or after the start, and not after the end date.
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_next_due_on_in_range" CHECK ("next_due_on" IS NULL OR ("next_due_on" >= "starts_on" AND ("ends_on" IS NULL OR "next_due_on" <= "ends_on")));

-- Unit 4.2's daily read across users: running rules with a next date. A partial index, which Prisma can't
-- express without a preview feature, so it lives only here (and in a comment in schema.prisma).
CREATE INDEX "recurring_rules_due_idx" ON "recurring_rules"("next_due_on") WHERE "next_due_on" IS NOT NULL AND "paused_at" IS NULL;

-- A rule's entry always records the date it was added for (the date stays after the rule is deleted and
-- the link cleared), and a transfer's fee is never a rule's entry.
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_on_present" CHECK ("recurring_rule_id" IS NULL OR "recurring_on" IS NOT NULL);
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_not_fee" CHECK ("recurring_rule_id" IS NULL OR "transfer_id" IS NULL);
