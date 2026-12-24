-- ============================================================================
-- AttendFlow — Menstrual Leave, Optional Leave Entitlements & System Default Theme
-- MySQL Workbench-compatible, SAFE, additive, backward-compatible migration.
-- Preserves ALL existing users, leave balances, historical leave requests,
-- and manually saved user theme preferences.
-- ============================================================================

-- STEP 1: Add optional Menstrual Leave & Optional Leave entitlement columns to users
-- (Supports half-day values via DECIMAL(4,1); defaults to 0.0 for all existing/new users)
ALTER TABLE users
  ADD COLUMN MenstrualLeaveBalance DECIMAL(4,1) NOT NULL DEFAULT 0.0 AFTER MonthlyLeaveEntitlement,
  ADD COLUMN OptionalLeaveBalance  DECIMAL(4,1) NOT NULL DEFAULT 0.0 AFTER MenstrualLeaveBalance;

-- STEP 2: Widen CK_leave_Type to allow 'Menstrual Leave' alongside existing types
ALTER TABLE leave_requests DROP CHECK CK_leave_Type;
ALTER TABLE leave_requests
  ADD CONSTRAINT CK_leave_Type
  CHECK (LeaveType IN (
    'Casual Leave',
    'Sick Leave',
    'Earned Leave',
    'Menstrual Leave',
    'Optional Leave',
    'Paid Leave',
    'LOP - Loss of Pay',
    'Unpaid Leave'
  ));

-- STEP 3: Change DEFAULT for user_settings.ThemeMode to 'system' for NEW accounts ONLY
-- (Does NOT overwrite existing rows / manually saved user preferences)
ALTER TABLE user_settings
  MODIFY COLUMN ThemeMode VARCHAR(20) NOT NULL DEFAULT 'system';

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================
-- SHOW COLUMNS FROM users LIKE '%Leave%';
-- SHOW COLUMNS FROM user_settings LIKE 'ThemeMode';
-- SELECT CONSTRAINT_NAME, CHECK_CLAUSE
--   FROM information_schema.CHECK_CONSTRAINTS
--  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'CK_leave_Type';

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- ALTER TABLE user_settings MODIFY COLUMN ThemeMode VARCHAR(20) NOT NULL DEFAULT 'light';
-- ALTER TABLE leave_requests DROP CHECK CK_leave_Type;
-- ALTER TABLE leave_requests
--   ADD CONSTRAINT CK_leave_Type
--   CHECK (LeaveType IN (
--     'Casual Leave', 'Sick Leave', 'Earned Leave',
--     'Optional Leave', 'Paid Leave', 'LOP - Loss of Pay', 'Unpaid Leave'
--   ));
-- ALTER TABLE users
--   DROP COLUMN OptionalLeaveBalance,
--   DROP COLUMN MenstrualLeaveBalance;
