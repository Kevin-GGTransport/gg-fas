-- AlterTable
ALTER TABLE "card_transaction" DROP COLUMN "cny_amount",
ALTER COLUMN "currency" SET DEFAULT 'USD';

