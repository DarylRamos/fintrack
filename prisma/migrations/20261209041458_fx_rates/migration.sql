-- CreateTable
CREATE TABLE "fx_rates" (
    "base" CHAR(3) NOT NULL,
    "quote" CHAR(3) NOT NULL,
    "rate_date" DATE NOT NULL,
    "rate" DECIMAL(28,10) NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("base","quote","rate_date")
);

-- Hand-added (unit 3.2). Invariant 4: RLS on, with no policies. Shared reference data with no owner;
-- only the daily sync writes to it, through the prisma role.
ALTER TABLE "fx_rates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_rate_positive" CHECK ("rate" > 0);

-- Format guards only: which codes are offered is the app's list (lib/money/currencies.ts).
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_base_format" CHECK ("base" ~ '^[A-Z]{3}$');
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_quote_format" CHECK ("quote" ~ '^[A-Z]{3}$');
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_quote_differs" CHECK ("quote" <> "base");

ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_source_not_blank" CHECK (length(btrim("source")) > 0);
