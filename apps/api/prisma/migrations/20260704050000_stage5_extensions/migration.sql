-- AlterEnum
ALTER TABLE `audit_logs` MODIFY `action` ENUM(
    'VOID_ORDER_ITEM',
    'MANUAL_DISCOUNT',
    'REOPEN_SESSION',
    'PRIORITY_OVERRIDE',
    'MENU_ITEM_AVAILABILITY_CHANGED',
    'TABLE_TRANSFER',
    'TABLE_UNMERGE',
    'EMPLOYEE_CREATED',
    'EMPLOYEE_UPDATED',
    'EMPLOYEE_STATUS_CHANGED',
    'RESERVATION_CREATED',
    'RESERVATION_STATUS_CHANGED',
    'MEMBERSHIP_TIER_CHANGED',
    'INVENTORY_MOVEMENT_CREATED',
    'PRINT_JOB_CREATED',
    'MENU_TIME_WINDOW_UPDATED'
) NOT NULL;

-- AlterTable
ALTER TABLE `customers` ADD COLUMN `membership_tier` ENUM('STANDARD', 'SILVER', 'GOLD', 'PLATINUM') NOT NULL DEFAULT 'STANDARD';

-- CreateTable
CREATE TABLE `menu_availability_windows` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `menu_item_id` INTEGER NOT NULL,
    `day_of_week` INTEGER NULL,
    `start_time` VARCHAR(191) NOT NULL,
    `end_time` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `menu_availability_windows_menu_item_id_day_of_week_is_active_idx`(`menu_item_id`, `day_of_week`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_movements` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ingredient_id` INTEGER NOT NULL,
    `type` ENUM('IMPORT', 'EXPORT', 'ADJUSTMENT', 'WASTE') NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `unit_cost` DECIMAL(12, 2) NULL,
    `reference` VARCHAR(191) NULL,
    `reason` VARCHAR(191) NULL,
    `actor_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_movements_ingredient_id_created_at_idx`(`ingredient_id`, `created_at`),
    INDEX `inventory_movements_type_created_at_idx`(`type`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reservations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `status` ENUM('REQUESTED', 'CONFIRMED', 'SEATED', 'CANCELLED', 'NO_SHOW') NOT NULL DEFAULT 'REQUESTED',
    `customer_id` INTEGER NOT NULL,
    `table_id` INTEGER NULL,
    `table_session_id` INTEGER NULL,
    `party_size` INTEGER NOT NULL,
    `requested_at` DATETIME(3) NOT NULL,
    `seated_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `no_show_at` DATETIME(3) NULL,
    `deposit_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `deposit_paid` BOOLEAN NOT NULL DEFAULT false,
    `notes` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reservations_code_key`(`code`),
    UNIQUE INDEX `reservations_table_session_id_key`(`table_session_id`),
    INDEX `reservations_status_requested_at_idx`(`status`, `requested_at`),
    INDEX `reservations_customer_id_requested_at_idx`(`customer_id`, `requested_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `print_jobs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `type` ENUM('KITCHEN_TICKET', 'INVOICE', 'RESERVATION') NOT NULL,
    `status` ENUM('QUEUED', 'PRINTED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'QUEUED',
    `target` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `error` VARCHAR(191) NULL,
    `printed_at` DATETIME(3) NULL,
    `created_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `print_jobs_code_key`(`code`),
    INDEX `print_jobs_status_created_at_idx`(`status`, `created_at`),
    INDEX `print_jobs_type_created_at_idx`(`type`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `menu_availability_windows` ADD CONSTRAINT `menu_availability_windows_menu_item_id_fkey` FOREIGN KEY (`menu_item_id`) REFERENCES `menu_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_ingredient_id_fkey` FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_table_id_fkey` FOREIGN KEY (`table_id`) REFERENCES `tables`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_table_session_id_fkey` FOREIGN KEY (`table_session_id`) REFERENCES `table_sessions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `print_jobs` ADD CONSTRAINT `print_jobs_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
