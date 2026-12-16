-- CreateTable
CREATE TABLE `ProviderProduct` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `country` VARCHAR(191) NOT NULL,
    `countryCode` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `allowance` VARCHAR(191) NOT NULL,
    `days` INTEGER NOT NULL,
    `validityDays` INTEGER NOT NULL,
    `costUsd` DECIMAL(12, 2) NOT NULL,
    `rule` TEXT NOT NULL,
    `activeType` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ProviderProduct_code_key`(`code`),
    INDEX `ProviderProduct_countryCode_type_idx`(`countryCode`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Listing` (
    `id` VARCHAR(191) NOT NULL,
    `groupKey` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL,
    `country` VARCHAR(191) NOT NULL,
    `countryCode` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Listing_groupKey_key`(`groupKey`),
    INDEX `Listing_channel_countryCode_idx`(`channel`, `countryCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Variation` (
    `id` VARCHAR(191) NOT NULL,
    `listingId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL,
    `overridePrice` DECIMAL(12, 2) NULL,
    `priceMyr` DECIMAL(12, 2) NOT NULL,
    `syncStatus` VARCHAR(191) NOT NULL DEFAULT 'SYNCED',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Variation_listingId_idx`(`listingId`),
    UNIQUE INDEX `Variation_channel_productId_key`(`channel`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Settings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'global',
    `fxRate` DECIMAL(10, 4) NOT NULL DEFAULT 4.00,
    `markup` DECIMAL(10, 4) NOT NULL DEFAULT 1.50,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Order` (
    `id` VARCHAR(191) NOT NULL,
    `externalId` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(191) NOT NULL,
    `customerName` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PROCESSING',
    `grossMyr` DECIMAL(12, 2) NOT NULL,
    `feesMyr` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `financeSource` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Order_email_idx`(`email`),
    INDEX `Order_channel_createdAt_idx`(`channel`, `createdAt`),
    UNIQUE INDEX `Order_channel_externalId_key`(`channel`, `externalId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EsimUnit` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `variationId` VARCHAR(191) NULL,
    `productId` VARCHAR(191) NOT NULL,
    `ordinal` INTEGER NOT NULL,
    `productName` VARCHAR(191) NOT NULL,
    `country` VARCHAR(191) NOT NULL,
    `allowance` VARCHAR(191) NOT NULL,
    `days` INTEGER NOT NULL,
    `priceMyr` DECIMAL(12, 2) NOT NULL,
    `costUsd` DECIMAL(12, 2) NOT NULL,
    `fxRate` DECIMAL(10, 4) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'QUEUED',
    `activation` VARCHAR(191) NOT NULL DEFAULT 'NOT_ACTIVE',
    `providerOrderNo` VARCHAR(191) NULL,
    `iccid` VARCHAR(191) NULL,
    `qrCode` TEXT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `deliveryStatus` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `EsimUnit_providerOrderNo_key`(`providerOrderNo`),
    UNIQUE INDEX `EsimUnit_idempotencyKey_key`(`idempotencyKey`),
    INDEX `EsimUnit_status_idx`(`status`),
    INDEX `EsimUnit_productId_idx`(`productId`),
    UNIQUE INDEX `EsimUnit_orderId_ordinal_key`(`orderId`, `ordinal`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Refund` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `reason` TEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `buyerRefundMyr` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `providerCreditUsd` DECIMAL(12, 2) NULL,
    `providerCreditMyr` DECIMAL(12, 2) NULL,
    `activationAtRequest` VARCHAR(191) NOT NULL,
    `fxRate` DECIMAL(10, 4) NOT NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Refund_unitId_key`(`unitId`),
    INDEX `Refund_status_idx`(`status`),
    INDEX `Refund_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WebhookEvent` (
    `id` VARCHAR(191) NOT NULL,
    `eventKey` VARCHAR(191) NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `orderId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WebhookEvent_eventKey_key`(`eventKey`),
    INDEX `WebhookEvent_source_createdAt_idx`(`source`, `createdAt`),
    INDEX `WebhookEvent_reference_idx`(`reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Variation` ADD CONSTRAINT `Variation_listingId_fkey` FOREIGN KEY (`listingId`) REFERENCES `Listing`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Variation` ADD CONSTRAINT `Variation_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `ProviderProduct`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EsimUnit` ADD CONSTRAINT `EsimUnit_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EsimUnit` ADD CONSTRAINT `EsimUnit_variationId_fkey` FOREIGN KEY (`variationId`) REFERENCES `Variation`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EsimUnit` ADD CONSTRAINT `EsimUnit_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `ProviderProduct`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Refund` ADD CONSTRAINT `Refund_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Refund` ADD CONSTRAINT `Refund_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `EsimUnit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WebhookEvent` ADD CONSTRAINT `WebhookEvent_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

