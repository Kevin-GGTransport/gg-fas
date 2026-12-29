-- CreateTable
CREATE TABLE "card_transaction" (
    "id" BIGSERIAL NOT NULL,
    "account_id" BIGINT NOT NULL,
    "txn_date" DATE,
    "post_date" DATE NOT NULL,
    "card_no" VARCHAR(50),
    "merchant_name" VARCHAR(200),
    "txn_type" VARCHAR(50),
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'CNY',
    "cny_amount" DECIMAL(14,2),
    "summary" VARCHAR(500),
    "expense_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" BIGINT,
    "updated_by" BIGINT,

    CONSTRAINT "card_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "card_transaction_account_id_post_date_idx" ON "card_transaction"("account_id", "post_date" DESC);

-- CreateIndex
CREATE INDEX "card_transaction_expense_id_idx" ON "card_transaction"("expense_id");

-- AddForeignKey
ALTER TABLE "card_transaction" ADD CONSTRAINT "card_transaction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_transaction" ADD CONSTRAINT "card_transaction_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expense_expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
