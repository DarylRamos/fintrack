-- CreateTable
CREATE TABLE "budgets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "category_type" "transaction_type" NOT NULL,
    "limit_amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "alert_percent" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "budgets_user_id_category_id_key" ON "budgets"("user_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "budgets_id_user_id_key" ON "budgets"("id", "user_id");

-- AddForeignKey
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_user_id_category_type_fkey" FOREIGN KEY ("category_id", "user_id", "category_type") REFERENCES "categories"("id", "user_id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Hand-added (unit 6.1). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "budgets" ENABLE ROW LEVEL SECURITY;

-- A budget is for an expense category only (Question B): the fixed type is part of the key onto categories.
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_type_expense" CHECK ("category_type" = 'expense');
-- A limit is an amount, as a transaction's: above 0 and below 10^12.
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_limit_amount_range" CHECK ("limit_amount" > 0 AND "limit_amount" < 1000000000000);
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');
-- The alert level, a whole percent (Question D).
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_alert_percent_range" CHECK ("alert_percent" BETWEEN 1 AND 100);
