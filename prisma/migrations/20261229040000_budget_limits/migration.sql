-- AlterTable
ALTER TABLE "budgets" ALTER COLUMN "limit_amount" DROP NOT NULL,
ALTER COLUMN "currency" DROP NOT NULL,
ALTER COLUMN "alert_percent" DROP NOT NULL;

-- CreateTable
CREATE TABLE "budget_limits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "from_month" DATE NOT NULL,
    "until_month" DATE,
    "limit_amount" DECIMAL(19,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "alert_percent" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_limits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "budget_limits_user_id_idx" ON "budget_limits"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_limits_budget_id_from_month_key" ON "budget_limits"("budget_id", "from_month");

-- AddForeignKey
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_budget_id_user_id_fkey" FOREIGN KEY ("budget_id", "user_id") REFERENCES "budgets"("id", "user_id") ON DELETE CASCADE ON UPDATE RESTRICT;


-- Hand-added (unit 6.5). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "budget_limits" ENABLE ROW LEVEL SECURITY;

-- Months are held as their first day; a limit never ends before it begins.
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_from_month_first_day" CHECK (EXTRACT(DAY FROM "from_month") = 1);
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_until_month_valid" CHECK (EXTRACT(DAY FROM "until_month") = 1 AND "until_month" >= "from_month");
-- As the budgets table's own checks (unit 6.1).
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_limit_amount_range" CHECK ("limit_amount" > 0 AND "limit_amount" < 1000000000000);
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_alert_percent_range" CHECK ("alert_percent" BETWEEN 1 AND 100);

-- Every budget there is: its limit from the month it was added (in the app's time zone), carrying on.
INSERT INTO "budget_limits" ("user_id", "budget_id", "from_month", "limit_amount", "currency", "alert_percent", "updated_at")
SELECT "user_id", "id", date_trunc('month', "created_at" AT TIME ZONE 'Asia/Singapore')::date, "limit_amount", "currency", "alert_percent", now()
FROM "budgets";
