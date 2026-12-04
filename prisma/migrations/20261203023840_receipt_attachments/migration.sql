-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "transaction_id" UUID,
    "transfer_id" UUID,
    "name" VARCHAR(100) NOT NULL,
    "content_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attachments_user_id_transaction_id_idx" ON "attachments"("user_id", "transaction_id");

-- CreateIndex
CREATE INDEX "attachments_user_id_transfer_id_idx" ON "attachments"("user_id", "transfer_id");

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_transaction_id_user_id_fkey" FOREIGN KEY ("transaction_id", "user_id") REFERENCES "transactions"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_transfer_id_user_id_fkey" FOREIGN KEY ("transfer_id", "user_id") REFERENCES "transfers"("id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- Hand-added (unit 2.7). RLS on with no policies (invariant 4): only the `prisma` role, which bypasses
-- RLS, reads this table, and the data layer filters every query by user_id.
ALTER TABLE "attachments" ENABLE ROW LEVEL SECURITY;

-- A receipt belongs to a transaction or a transfer, never both; neither once it is detached and its file
-- is still to be removed.
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_one_parent" CHECK (num_nonnulls("transaction_id", "transfer_id") <= 1);
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_content_type_allowed" CHECK ("content_type" IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));
-- 1 byte to 5 MB (5 * 1024 * 1024), the bucket's own limit.
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_bytes_range" CHECK ("size_bytes" BETWEEN 1 AND 5242880);
