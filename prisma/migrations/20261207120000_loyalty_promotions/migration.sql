-- Additive: does not modify prices, stock, existing totals or customer records.
CREATE TABLE `OrderPromotion` (
 `id` INTEGER NOT NULL AUTO_INCREMENT,
 `orderId` INTEGER NOT NULL,
 `active` BOOLEAN NOT NULL DEFAULT true,
 `variantIds` JSON NOT NULL,
 `amount` DECIMAL(12,2) NOT NULL,
 `qualifyingPurchases` INTEGER NOT NULL,
 `periodStart` DATETIME(3) NOT NULL,
 `authorizedById` INTEGER NOT NULL,
 `reason` VARCHAR(180) NOT NULL,
 `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `updatedAt` DATETIME(3) NOT NULL,
 UNIQUE INDEX `OrderPromotion_orderId_key` (`orderId`),
 PRIMARY KEY (`id`),
 CONSTRAINT `OrderPromotion_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
