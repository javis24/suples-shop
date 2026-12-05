-- Additive migration. Existing products, orders and inventory are preserved.
CREATE TABLE `ReviewInvitation` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `orderId` INTEGER NOT NULL,
  `tokenHash` VARCHAR(64) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `revokedAt` DATETIME(3) NULL,
  `issuedById` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ReviewInvitation_orderId_key` (`orderId`),
  UNIQUE INDEX `ReviewInvitation_tokenHash_key` (`tokenHash`),
  INDEX `ReviewInvitation_expiresAt_idx` (`expiresAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `ReviewInvitation_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ProductReview` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `invitationId` INTEGER NOT NULL,
  `productId` INTEGER NOT NULL,
  `rating` TINYINT UNSIGNED NOT NULL,
  `displayName` VARCHAR(60) NOT NULL,
  `comment` TEXT NOT NULL,
  `status` ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  `moderationNote` VARCHAR(500) NULL,
  `moderatedById` INTEGER NULL,
  `moderatedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `ProductReview_invitationId_productId_key` (`invitationId`,`productId`),
  INDEX `ProductReview_productId_status_createdAt_idx` (`productId`,`status`,`createdAt`),
  INDEX `ProductReview_status_createdAt_idx` (`status`,`createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `ProductReview_invitationId_fkey` FOREIGN KEY (`invitationId`) REFERENCES `ReviewInvitation` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ProductReview_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
