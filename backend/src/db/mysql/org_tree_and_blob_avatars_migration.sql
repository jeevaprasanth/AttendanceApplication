-- ============================================================================
-- AttendFlow — Multi-Level Organization Reporting Tree & MySQL BLOB Avatars
-- Safe, additive, MySQL Workbench-compatible migration script.
-- Execution order: Run Step 1 -> Step 2 (both are idempotent).
-- Does NOT drop tables or modify existing user/attendance/leave records.
-- ============================================================================

-- STEP 1: Create relational unlimited-depth reporting tree table
CREATE TABLE IF NOT EXISTS org_reporting_tree_nodes (
  Id INT AUTO_INCREMENT NOT NULL,
  ManagerUserId INT NOT NULL,
  EmployeeUserId INT NOT NULL,
  ParentUserId INT NOT NULL,
  OrderIndex INT NOT NULL DEFAULT 0,
  CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_org_reporting_tree_nodes PRIMARY KEY (Id),
  CONSTRAINT UQ_org_tree_manager_employee UNIQUE (ManagerUserId, EmployeeUserId),
  CONSTRAINT FK_org_tree_manager FOREIGN KEY (ManagerUserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT FK_org_tree_employee FOREIGN KEY (EmployeeUserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT FK_org_tree_parent FOREIGN KEY (ParentUserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  INDEX IX_org_tree_manager_parent (ManagerUserId, ParentUserId, OrderIndex)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- STEP 2: Create MySQL MEDIUMBLOB table for cropped user & admin profile images
CREATE TABLE IF NOT EXISTS user_profile_images (
  UserId INT NOT NULL,
  ImageData MEDIUMBLOB NOT NULL,
  MimeType VARCHAR(32) NOT NULL,
  FileSizeBytes INT NOT NULL,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_user_profile_images PRIMARY KEY (UserId),
  CONSTRAINT FK_user_profile_images_user FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- DROP TABLE IF EXISTS org_reporting_tree_nodes;
-- DROP TABLE IF EXISTS user_profile_images;
