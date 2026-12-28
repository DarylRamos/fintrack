-- CreateEnum
CREATE TYPE "notification_kind" AS ENUM ('budget_nearing', 'budget_over', 'significant_transaction');

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "kind" "notification_kind" NOT NULL,
    "budget_id" UUID,
    "transaction_id" UUID,
    "subject" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "limit_amount" DECIMAL(19,4),
    "budget_month" DATE,
    "transaction_type" "transaction_type",
    "read_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_id_idx" ON "notifications"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "notifications_user_id_budget_id_idx" ON "notifications"("user_id", "budget_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_transaction_id_idx" ON "notifications"("user_id", "transaction_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_budget_id_user_id_fkey" FOREIGN KEY ("budget_id", "user_id") REFERENCES "budgets"("id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_transaction_id_user_id_fkey" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- Hand-added (unit 6.2). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;

-- A budget alert is about a budget, with its limit and month; a significant transaction is about a transaction,
-- with its type. Never a mix.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind_fields" CHECK (
    CASE
        WHEN "kind" IN ('budget_nearing', 'budget_over') THEN
            "budget_id" IS NOT NULL AND "limit_amount" IS NOT NULL AND "budget_month" IS NOT NULL
            AND "transaction_id" IS NULL AND "transaction_type" IS NULL
        ELSE
            "transaction_id" IS NOT NULL AND "transaction_type" IS NOT NULL
            AND "budget_id" IS NULL AND "limit_amount" IS NULL AND "budget_month" IS NULL
    END
);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_not_blank" CHECK (btrim("subject") <> '');
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_amount_positive" CHECK ("amount" > 0);
-- As a budget's limit: above 0 and below 10^12.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_limit_amount_range" CHECK ("limit_amount" > 0 AND "limit_amount" < 1000000000000);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_budget_month_first_day" CHECK (EXTRACT(DAY FROM "budget_month") = 1);

-- The bell's unread count, read on every page load. Prisma can't express a partial index.
CREATE INDEX "notifications_unread_idx" ON "notifications"("user_id") WHERE "read_at" IS NULL AND "deleted_at" IS NULL;
