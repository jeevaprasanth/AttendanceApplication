-- ============================================================================
-- AttendFlow — Optional Employment Type & Work Location Fields for My Profile
-- MySQL Workbench-compatible, SAFE, additive, backward-compatible migration.
-- Reuses existing users.JoiningDate column and existing projects/user_projects tables.
-- Preserves ALL existing employee records and relationships.
-- ============================================================================

-- STEP 1: Add optional EmploymentType and WorkLocation columns to users
ALTER TABLE users
  ADD COLUMN EmploymentType VARCHAR(60)  NULL AFTER JoiningDate,
  ADD COLUMN WorkLocation   VARCHAR(120) NULL AFTER EmploymentType;

-- ============================================================================
-- VERIFICATION QUERY
-- ============================================================================
-- SHOW COLUMNS FROM users WHERE Field IN ('JoiningDate', 'EmploymentType', 'WorkLocation');

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (REVIEW ONLY — DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- ALTER TABLE users
--   DROP COLUMN WorkLocation,
--   DROP COLUMN EmploymentType;
