CREATE TABLE `attendance` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`time_in` text,
	`time_out` text,
	`corrected` integer DEFAULT 0 NOT NULL,
	`approved_by` text,
	`note` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cod` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`expected` real DEFAULT 0 NOT NULL,
	`due_at` text,
	`remarks` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cod_order_id_unique` ON `cod` (`order_id`);--> statement-breakpoint
CREATE TABLE `concerns` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text,
	`order_id` text,
	`description` text NOT NULL,
	`status` text DEFAULT 'Open' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`facebook` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`restricted` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`amount` real NOT NULL,
	`kind` text DEFAULT 'expense' NOT NULL,
	`receipt_key` text,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`permissions` text DEFAULT '[]' NOT NULL,
	`salary_type` text DEFAULT 'daily',
	`salary_rate` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_email_unique` ON `members` (`email`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`quantity` integer NOT NULL,
	`price` real NOT NULL,
	`capital` real NOT NULL,
	`freebie` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL,
	`customer_id` text NOT NULL,
	`channel` text DEFAULT 'Direct PM' NOT NULL,
	`payment_mode` text DEFAULT 'GCash' NOT NULL,
	`status` text DEFAULT 'Confirmed' NOT NULL,
	`seller` text DEFAULT '' NOT NULL,
	`shipping_fee` real DEFAULT 0 NOT NULL,
	`discount` real DEFAULT 0 NOT NULL,
	`total` real DEFAULT 0 NOT NULL,
	`capital` real DEFAULT 0 NOT NULL,
	`tracking` text DEFAULT '' NOT NULL,
	`courier` text DEFAULT '' NOT NULL,
	`shipped_at` text,
	`delivered_at` text,
	`stock_restored` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_ref_unique` ON `orders` (`ref`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`amount` real NOT NULL,
	`method` text NOT NULL,
	`status` text DEFAULT 'Pending' NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`proof_key` text,
	`verified_by` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payroll` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`base` real NOT NULL,
	`bonus` real DEFAULT 0 NOT NULL,
	`incentive` real DEFAULT 0 NOT NULL,
	`advance` real DEFAULT 0 NOT NULL,
	`deduction` real DEFAULT 0 NOT NULL,
	`net` real NOT NULL,
	`released_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`category` text DEFAULT 'General' NOT NULL,
	`supplier` text DEFAULT '' NOT NULL,
	`capital` real DEFAULT 0 NOT NULL,
	`price` real DEFAULT 0 NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`incoming` integer DEFAULT 0 NOT NULL,
	`low_at` integer DEFAULT 5 NOT NULL,
	`is_freebie` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_code_unique` ON `products` (`code`);--> statement-breakpoint
CREATE TABLE `remittances` (
	`id` text PRIMARY KEY NOT NULL,
	`cod_id` text NOT NULL,
	`amount` real NOT NULL,
	`deduction` real DEFAULT 0 NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`proof_key` text,
	`date` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `returns` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`amount` real DEFAULT 0 NOT NULL,
	`shipping_cost` real DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'Pending' NOT NULL,
	`inventory_restored` integer DEFAULT 0 NOT NULL,
	`evidence_key` text,
	`note` text DEFAULT '' NOT NULL,
	`approved_by` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_moves` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`kind` text NOT NULL,
	`reference` text,
	`note` text,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER `stock_guard` BEFORE UPDATE OF `stock` ON `products`
WHEN NEW.stock < 0 BEGIN SELECT RAISE(ABORT, 'insufficient stock'); END;
