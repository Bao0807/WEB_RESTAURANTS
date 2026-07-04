-- AlterTable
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
    'EMPLOYEE_STATUS_CHANGED'
) NOT NULL;

-- CreateIndex
CREATE INDEX `employees_is_active_role_id_idx` ON `employees`(`is_active`, `role_id`);

-- CreateIndex
CREATE INDEX `order_items_menu_item_id_status_idx` ON `order_items`(`menu_item_id`, `status`);

-- CreateIndex
CREATE INDEX `payments_status_paid_at_idx` ON `payments`(`status`, `paid_at`);

-- CreateIndex
CREATE INDEX `audit_logs_actor_id_created_at_idx` ON `audit_logs`(`actor_id`, `created_at`);
