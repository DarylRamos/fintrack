-- DropIndex
DROP INDEX "notifications_user_id_budget_id_idx";

-- DropIndex
DROP INDEX "notifications_user_id_transaction_id_idx";

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "budget_alerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "significant_alerts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "significant_amount" DECIMAL(19,4);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_budget_id_kind_budget_month_key" ON "notifications"("user_id", "budget_id", "kind", "budget_month");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_transaction_id_kind_key" ON "notifications"("user_id", "transaction_id", "kind");


-- Hand-added (unit 6.3). The large-transaction amount is as any amount: above 0 and below 10^12.
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_significant_amount_range" CHECK ("significant_amount" > 0 AND "significant_amount" < 1000000000000);
-- Those alerts can only be on with an amount.
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_significant_alerts_need_amount" CHECK (NOT "significant_alerts" OR "significant_amount" IS NOT NULL);
