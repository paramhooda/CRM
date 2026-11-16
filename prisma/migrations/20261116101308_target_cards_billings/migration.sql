-- CreateEnum
CREATE TYPE "TargetLineKind" AS ENUM ('BU', 'TEAM', 'OTHER');

-- CreateEnum
CREATE TYPE "BillingSource" AS ENUM ('ZOHO', 'MANUAL');

-- CreateTable
CREATE TABLE "target_cards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "variable_pool" DECIMAL(16,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "target_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "target_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "card_id" UUID NOT NULL,
    "kind" "TargetLineKind" NOT NULL,
    "business_unit_id" UUID,
    "label" TEXT,
    "gm_target" DECIMAL(16,2) NOT NULL,
    "weight_pct" DECIMAL(6,2),
    "manual_actual" DECIMAL(16,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "target_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "business_unit_id" UUID NOT NULL,
    "invoice_date" DATE NOT NULL,
    "invoice_number" TEXT,
    "customer_name" TEXT,
    "amount" DECIMAL(16,2) NOT NULL,
    "gm_amount" DECIMAL(16,2),
    "source" "BillingSource" NOT NULL,
    "external_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "billings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "target_cards_user_id_fiscal_year_key" ON "target_cards"("user_id", "fiscal_year");

-- CreateIndex
CREATE INDEX "target_lines_card_id_idx" ON "target_lines"("card_id");

-- CreateIndex
CREATE INDEX "billings_user_id_invoice_date_idx" ON "billings"("user_id", "invoice_date");

-- CreateIndex
CREATE UNIQUE INDEX "billings_source_external_id_key" ON "billings"("source", "external_id");

-- AddForeignKey
ALTER TABLE "target_cards" ADD CONSTRAINT "target_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target_lines" ADD CONSTRAINT "target_lines_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "target_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target_lines" ADD CONSTRAINT "target_lines_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billings" ADD CONSTRAINT "billings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billings" ADD CONSTRAINT "billings_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
