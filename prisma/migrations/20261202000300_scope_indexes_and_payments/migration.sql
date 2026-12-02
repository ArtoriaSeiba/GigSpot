CREATE INDEX `Gig_bandId_date_idx` ON `Gig`(`bandId`, `date`);
CREATE INDEX `Song_bandId_title_idx` ON `Song`(`bandId`, `title`);
CREATE INDEX `SetlistSong_setlistId_order_idx` ON `SetlistSong`(`setlistId`, `order`);
ALTER TABLE `FinanceTransaction` ADD COLUMN `gigPaymentId` VARCHAR(191) NULL;
CREATE UNIQUE INDEX `FinanceTransaction_gigPaymentId_key` ON `FinanceTransaction`(`gigPaymentId`);
