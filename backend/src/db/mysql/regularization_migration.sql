-- ============================================================================
-- AttendFlow — Missed Punch Regularization Migration
-- Safe, additive, idempotent MySQL Workbench-compatible script.
-- Stores MP regularization metadata separately from ordinary punch records.
-- ============================================================================

CREATE TABLE IF NOT EXISTS attendance_regularizations (
  Id INT AUTO_INCREMENT NOT NULL,
  UserId INT NOT NULL,
  ManagerUserId INT NOT NULL,
  AttendanceDate DATE NOT NULL,
  RegularizationType VARCHAR(40) NOT NULL DEFAULT 'Missed Punch',
  OriginalPunchIn TIME NULL,
  OriginalPunchOut TIME NULL,
  RequestedPunchIn TIME NULL,
  RequestedPunchOut TIME NULL,
  TotalWorkingHours DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  Remarks VARCHAR(1000) NOT NULL,
  Status VARCHAR(20) NOT NULL DEFAULT 'Pending',
  ManagerRemarks VARCHAR(500) NULL,
  ReviewedBy INT NULL,
  ReviewedAt DATETIME NULL,
  CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_attendance_regularizations PRIMARY KEY (Id),
  CONSTRAINT FK_reg_user FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT FK_reg_manager FOREIGN KEY (ManagerUserId) REFERENCES users(Id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  INDEX IX_reg_user_date (UserId, AttendanceDate),
  INDEX IX_reg_manager_status (ManagerUserId, Status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- DROP TABLE IF EXISTS attendance_regularizations;
