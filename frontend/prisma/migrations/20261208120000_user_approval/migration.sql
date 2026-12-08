-- AlterTable
ALTER TABLE `users` ADD COLUMN `approved_at` DATETIME(3) NULL;


-- Everyone who already has an account stays able to sign in.
UPDATE `users` SET `approved_at` = `created_at` WHERE `approved_at` IS NULL;
