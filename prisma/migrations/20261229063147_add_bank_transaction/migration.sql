-- CreateEnum
CREATE TYPE "debit_credit_flag" AS ENUM ('DEBIT', 'CREDIT');

-- CreateTable
CREATE TABLE "bank_transaction" (
    "id" BIGSERIAL NOT NULL,
    "account_id" BIGINT NOT NULL,
    "post_date" DATE NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'CNY',
    "amount" DECIMAL(14,2) NOT NULL,
    "debit_credit" "debit_credit_flag" NOT NULL,
    "balance" DECIMAL(14,2),
    "txn_type" VARCHAR(50),
    "counterparty_name" VARCHAR(200),
    "counterparty_account" VARCHAR(100),
    "summary" VARCHAR(500),
    "message" VARCHAR(500),
    "channel" VARCHAR(100),
    "expense_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" BIGINT,
    "updated_by" BIGINT,

    CONSTRAINT "bank_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bank_transaction_account_id_post_date_idx" ON "bank_transaction"("account_id", "post_date" DESC);

-- CreateIndex
CREATE INDEX "bank_transaction_expense_id_idx" ON "bank_transaction"("expense_id");

-- CreateIndex
CREATE INDEX "bank_transaction_debit_credit_idx" ON "bank_transaction"("debit_credit");

-- AddForeignKey
ALTER TABLE "bank_transaction" ADD CONSTRAINT "bank_transaction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transaction" ADD CONSTRAINT "bank_transaction_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expense_expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
