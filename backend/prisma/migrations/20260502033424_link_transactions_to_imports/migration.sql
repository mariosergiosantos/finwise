-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "imported_file_id" UUID;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_imported_file_id_fkey" FOREIGN KEY ("imported_file_id") REFERENCES "imported_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
