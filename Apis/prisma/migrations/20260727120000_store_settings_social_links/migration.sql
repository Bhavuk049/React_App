-- AlterTable: admin-editable social media reference links shown to customers
ALTER TABLE "store_settings" ADD COLUMN "facebookUrl" TEXT;
ALTER TABLE "store_settings" ADD COLUMN "instagramUrl" TEXT;
ALTER TABLE "store_settings" ADD COLUMN "youtubeUrl" TEXT;
