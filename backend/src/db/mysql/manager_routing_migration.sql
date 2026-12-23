-- ============================================================================
-- AttendFlow — Manager-Based Request & Notification Isolation Migration
-- Safe, additive, backward-compatible MySQL Workbench-compatible SQL.
-- Does NOT drop tables, reset balances, or overwrite historical decisions.
-- ============================================================================

-- STEP 1: Add ManagerUserId column & index to leave_requests (if missing)
ALTER TABLE leave_requests
  ADD COLUMN ManagerUserId INT NULL AFTER UserId,
  ADD INDEX IX_leave_requests_ManagerUserId (ManagerUserId);

-- STEP 2: Backfill legacy leave requests where employee has ReportingManagerId
UPDATE leave_requests lr
INNER JOIN users u ON u.Id = lr.UserId
SET lr.ManagerUserId = u.ReportingManagerId
WHERE lr.ManagerUserId IS NULL
  AND u.ReportingManagerId IS NOT NULL;

-- STEP 3: Identify legacy users without an assigned ReportingManagerId
SELECT Id, EmployeeName, PSNumber, ReportingManager
FROM users
WHERE IsDeleted = 0
  AND RoleId = (SELECT Id FROM roles WHERE Name = 'USER' LIMIT 1)
  AND ReportingManagerId IS NULL;

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- ALTER TABLE leave_requests DROP INDEX IX_leave_requests_ManagerUserId;
-- ALTER TABLE leave_requests DROP COLUMN ManagerUserId;
