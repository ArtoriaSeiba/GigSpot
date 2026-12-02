ALTER TABLE `User`
  ADD COLUMN `passwordChangedAt` DATETIME(3) NULL,
  ADD COLUMN `passwordResetRequestedAt` DATETIME(3) NULL;

-- Expire sessions issued for older credential/Google links whose password was
-- set before the app had a way to verify the credential owner's email.
UPDATE `User` AS u
SET u.`passwordChangedAt` = CURRENT_TIMESTAMP(3)
WHERE u.`password` IS NOT NULL AND u.`emailVerified` IS NULL
  AND EXISTS (SELECT 1 FROM `Account` AS a WHERE a.`userId` = u.`id` AND a.`provider` = 'google');
