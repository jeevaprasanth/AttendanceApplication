-- ============================================================================
-- AttendFlow — Paid Leave, LOP - Loss of Pay & Multi-Type Allocations
-- Safe, additive, backward-compatible MySQL Workbench-compatible script.
-- Preserves all historical leave records and balances.
-- ============================================================================

-- STEP 1: Create multi-type leave allocations table
CREATE TABLE IF NOT EXISTS leave_type_allocations (
  Id INT AUTO_INCREMENT NOT NULL,
  LeaveRequestId INT NOT NULL,
  LeaveType VARCHAR(40) NOT NULL,
  AllocatedDays DECIMAL(4,1) NOT NULL,
  CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_leave_type_allocations PRIMARY KEY (Id),
  CONSTRAINT FK_lta_leave_request FOREIGN KEY (LeaveRequestId) REFERENCES leave_requests(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  INDEX IX_lta_request (LeaveRequestId),
  INDEX IX_lta_type (LeaveType)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- STEP 2: Widen CK_leave_Type to allow Paid Leave, Optional Leave, and LOP - Loss of Pay
ALTER TABLE leave_requests DROP CHECK CK_leave_Type;
ALTER TABLE leave_requests
  ADD CONSTRAINT CK_leave_Type
  CHECK (LeaveType IN ('Casual Leave', 'Sick Leave', 'Earned Leave', 'Optional Leave', 'Paid Leave', 'LOP - Loss of Pay', 'Unpaid Leave'));

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- DROP TABLE IF EXISTS leave_type_allocations;
