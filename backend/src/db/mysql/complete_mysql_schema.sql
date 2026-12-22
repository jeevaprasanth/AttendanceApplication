-- ============================================================================
-- ENTERPRISE ATTENDANCE MANAGEMENT SYSTEM
-- Complete MySQL 8.0+ Database Schema & Seed Script (MySQL Workbench Ready)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS CpscAttendanceDB
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE CpscAttendanceDB;

-- ----------------------------------------------------------------------------
-- 1. roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  Id          INT AUTO_INCREMENT NOT NULL,
  RoleName    VARCHAR(30)        NOT NULL,
  Description VARCHAR(255)       NULL,
  CreatedAt   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_roles PRIMARY KEY (Id),
  CONSTRAINT UQ_roles_RoleName UNIQUE (RoleName),
  CONSTRAINT CK_roles_RoleName CHECK (RoleName IN ('ADMIN', 'USER'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. departments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
  Id             INT AUTO_INCREMENT NOT NULL,
  DepartmentCode VARCHAR(20)        NOT NULL,
  DepartmentName VARCHAR(100)       NOT NULL,
  Description    VARCHAR(255)       NULL,
  IsDeleted      TINYINT(1)         NOT NULL DEFAULT 0,
  DeletedAt      DATETIME           NULL,
  CreatedAt      DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt      DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_departments PRIMARY KEY (Id),
  CONSTRAINT UQ_departments_Code UNIQUE (DepartmentCode),
  CONSTRAINT UQ_departments_Name UNIQUE (DepartmentName),
  INDEX IX_departments_DepartmentCode (DepartmentCode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. projects
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  Id          INT AUTO_INCREMENT NOT NULL,
  ProjectCode VARCHAR(40)        NOT NULL,
  ProjectName VARCHAR(150)       NOT NULL,
  Description VARCHAR(1000)      NULL,
  StartDate   DATE               NOT NULL,
  EndDate     DATE               NULL,
  Status      VARCHAR(30)        NOT NULL DEFAULT 'Active',
  IsDeleted   TINYINT(1)         NOT NULL DEFAULT 0,
  DeletedAt   DATETIME           NULL,
  CreatedAt   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_projects PRIMARY KEY (Id),
  CONSTRAINT UQ_projects_ProjectCode UNIQUE (ProjectCode),
  CONSTRAINT CK_projects_Status CHECK (Status IN ('Active', 'On Hold', 'Completed', 'Planned')),
  CONSTRAINT CK_projects_Dates CHECK (EndDate IS NULL OR EndDate >= StartDate),
  INDEX IX_projects_ProjectCode (ProjectCode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3b. contractors
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contractors (
  Id             INT AUTO_INCREMENT NOT NULL,
  ContractorName VARCHAR(160)       NOT NULL,
  IsDeleted      TINYINT(1)         NOT NULL DEFAULT 0,
  CreatedAt      DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt      DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_contractors PRIMARY KEY (Id),
  CONSTRAINT UQ_contractors_Name UNIQUE (ContractorName)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. users (references roles, departments, projects)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  Id                 INT AUTO_INCREMENT NOT NULL,
  EmployeeName       VARCHAR(120)       NOT NULL,
  PSNumber           VARCHAR(40)        NOT NULL,
  Username           VARCHAR(80)        NOT NULL,
  PasswordHash       VARCHAR(255)       NOT NULL,
  MustChangePassword TINYINT(1)         NOT NULL DEFAULT 0,
  Email              VARCHAR(160)       NULL,
  MobileNumber       VARCHAR(30)        NULL,
  Designation        VARCHAR(120)       NOT NULL,
  DepartmentId       INT                NOT NULL,
  ProjectId          INT                NULL,
  RoleId             INT                NOT NULL,
  ReportingManager            VARCHAR(120)       NULL,
  ReportingManagerDesignation VARCHAR(120)       NULL,
  ContractorName              VARCHAR(160)       NULL,
  JoiningDate                 DATE               NULL,
  Status                      VARCHAR(20)        NOT NULL DEFAULT 'Active',
  CasualLeaveBalance          INT                NOT NULL DEFAULT 10,
  SickLeaveBalance            INT                NOT NULL DEFAULT 10,
  EarnedLeaveBalance          INT                NOT NULL DEFAULT 15,
  MonthlyLeaveEntitlement     DECIMAL(4,1)       NOT NULL DEFAULT 2.0,
  CarryForwardLeave           TINYINT(1)         NOT NULL DEFAULT 0,
  -- Microsoft Entra ID (Azure AD) compatibility fields
  AuthProvider       VARCHAR(30)        NOT NULL DEFAULT 'LOCAL',
  ExternalSsoId      VARCHAR(160)       NULL,
  IsDeleted          TINYINT(1)         NOT NULL DEFAULT 0,
  DeletedAt          DATETIME           NULL,
  CreatedAt          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt          DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_users PRIMARY KEY (Id),
  CONSTRAINT UQ_users_PSNumber UNIQUE (PSNumber),
  CONSTRAINT UQ_users_Username UNIQUE (Username),
  CONSTRAINT UQ_users_Email UNIQUE (Email),
  CONSTRAINT UQ_users_ExternalSsoId UNIQUE (ExternalSsoId),
  CONSTRAINT CK_users_Status CHECK (Status IN ('Active', 'Inactive')),
  CONSTRAINT CK_users_AuthProvider CHECK (AuthProvider IN ('LOCAL', 'ENTRA_ID')),
  CONSTRAINT CK_users_LeaveBalances CHECK (CasualLeaveBalance >= 0 AND SickLeaveBalance >= 0 AND EarnedLeaveBalance >= 0),
  CONSTRAINT FK_users_roles FOREIGN KEY (RoleId) REFERENCES roles(Id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT FK_users_departments FOREIGN KEY (DepartmentId) REFERENCES departments(Id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT FK_users_projects FOREIGN KEY (ProjectId) REFERENCES projects(Id) ON DELETE SET NULL ON UPDATE RESTRICT,
  INDEX IX_users_Username (Username),
  INDEX IX_users_Email (Email),
  INDEX IX_users_PSNumber (PSNumber),
  INDEX IX_users_DepartmentId (DepartmentId),
  INDEX IX_users_ProjectId (ProjectId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4b. user_projects (many-to-many project allocations per user)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_projects (
  UserId    INT      NOT NULL,
  ProjectId INT      NOT NULL,
  CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_user_projects PRIMARY KEY (UserId, ProjectId),
  CONSTRAINT FK_user_projects_User FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT FK_user_projects_Project FOREIGN KEY (ProjectId) REFERENCES projects(Id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. attendance (references users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance (
  Id                INT AUTO_INCREMENT NOT NULL,
  UserId            INT                NOT NULL,
  ProjectId         INT                NULL,
  AttendanceDate    DATE               NOT NULL,
  PunchInTime       TIME               NULL,
  PunchOutTime      TIME               NULL,
  TotalWorkingHours DECIMAL(5,2)       NOT NULL DEFAULT 0.00,
  AttendanceStatus  VARCHAR(30)        NOT NULL DEFAULT 'On Time',
  IsLate            TINYINT(1)         NOT NULL DEFAULT 0,
  LateReason        VARCHAR(500)       NULL,
  IsEarlyLogout     TINYINT(1)         NOT NULL DEFAULT 0,
  EarlyExitReason   VARCHAR(500)       NULL,
  Remarks           VARCHAR(500)       NULL,
  CreatedAt         DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_attendance PRIMARY KEY (Id),
  CONSTRAINT UQ_attendance_UserDate UNIQUE (UserId, AttendanceDate),
  CONSTRAINT CK_attendance_Status CHECK (AttendanceStatus IN ('On Time', 'Present', 'Late', 'Absent', 'On Leave', 'Early Exit', 'Early Logout', 'Half Day')),
  CONSTRAINT CK_attendance_Hours CHECK (TotalWorkingHours >= 0 AND TotalWorkingHours <= 24),
  CONSTRAINT CK_attendance_PunchTimes CHECK (PunchOutTime IS NULL OR PunchInTime IS NOT NULL),
  CONSTRAINT FK_attendance_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  INDEX IX_attendance_UserId (UserId),
  INDEX IX_attendance_AttendanceDate (AttendanceDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. leave_requests (references users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leave_requests (
  Id            INT AUTO_INCREMENT NOT NULL,
  UserId        INT                NOT NULL,
  LeaveType     VARCHAR(40)        NOT NULL,
  StartDate     DATE               NOT NULL,
  EndDate       DATE               NOT NULL,
  TotalDays     INT                NOT NULL,
  Reason        VARCHAR(1000)      NOT NULL,
  Status        VARCHAR(20)        NOT NULL DEFAULT 'Pending',
  ApprovedBy    INT                NULL,
  ApprovedDate  DATETIME           NULL,
  ReviewComment VARCHAR(500)       NULL,
  CreatedAt     DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_leave_requests PRIMARY KEY (Id),
  CONSTRAINT CK_leave_Type CHECK (LeaveType IN ('Casual Leave', 'Sick Leave', 'Earned Leave', 'Unpaid Leave')),
  CONSTRAINT CK_leave_Status CHECK (Status IN ('Pending', 'Approved', 'Rejected')),
  CONSTRAINT CK_leave_Dates CHECK (EndDate >= StartDate),
  CONSTRAINT CK_leave_TotalDays CHECK (TotalDays > 0),
  CONSTRAINT FK_leave_requests_User FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT FK_leave_requests_ApprovedBy FOREIGN KEY (ApprovedBy) REFERENCES users(Id) ON DELETE SET NULL ON UPDATE RESTRICT,
  INDEX IX_leave_requests_UserId_Status (UserId, Status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. holidays
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS holidays (
  Id          INT AUTO_INCREMENT NOT NULL,
  HolidayName VARCHAR(150)       NOT NULL,
  HolidayDate DATE               NOT NULL,
  Description VARCHAR(500)       NULL,
  HolidayType VARCHAR(30)        NOT NULL DEFAULT 'COMPANY',
  IsDeleted   TINYINT(1)         NOT NULL DEFAULT 0,
  DeletedAt   DATETIME           NULL,
  CreatedAt   DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_holidays PRIMARY KEY (Id),
  CONSTRAINT UQ_holidays_Date_Name UNIQUE (HolidayDate, HolidayName),
  INDEX IX_holidays_HolidayDate (HolidayDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. user_sessions (references users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_sessions (
  Id        INT AUTO_INCREMENT NOT NULL,
  UserId    INT                NOT NULL,
  TokenJti  VARCHAR(80)        NOT NULL,
  ExpiresAt DATETIME           NOT NULL,
  Revoked   TINYINT(1)         NOT NULL DEFAULT 0,
  CreatedAt DATETIME           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_user_sessions PRIMARY KEY (Id),
  CONSTRAINT UQ_user_sessions_TokenJti UNIQUE (TokenJti),
  CONSTRAINT FK_user_sessions_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
  INDEX IX_user_sessions_UserId (UserId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- SECTION 2: SEED DATA (Required Login & Authorization Records Only)
-- Default Admin: PSNumber = 450590 | Password = jeeva@1824SS
-- ----------------------------------------------------------------------------

START TRANSACTION;

INSERT IGNORE INTO roles (RoleName, Description)
VALUES
  ('ADMIN', 'System Administrator with full access'),
  ('USER', 'Standard employee self-service role');

-- Required FK parent record for users.DepartmentId (NOT NULL constraint)
INSERT IGNORE INTO departments (DepartmentCode, DepartmentName, Description)
VALUES
  ('ADM', 'Administration', 'System Administration');

SET @CurrentYear = YEAR(UTC_TIMESTAMP());
SET @YearStart   = CAST(CONCAT(@CurrentYear, '-01-01') AS DATE);
SET @AdminRoleId = (SELECT Id FROM roles WHERE RoleName = 'ADMIN' LIMIT 1);
SET @AdmDeptId   = (SELECT Id FROM departments WHERE DepartmentCode = 'ADM' LIMIT 1);

INSERT INTO users (
  EmployeeName, PSNumber, Username, PasswordHash, MustChangePassword,
  Email, MobileNumber, Designation, DepartmentId, ProjectId, RoleId,
  ReportingManager, JoiningDate, Status,
  CasualLeaveBalance, SickLeaveBalance, EarnedLeaveBalance, AuthProvider
)
SELECT
  'Jeeva Prasanth',
  '450590',
  'jeevaprasanth',
  '$2a$10$ghUrvzYmUKPZ9jzUhwp4XeqDXuK5Av1TXhqfNtdDgfE5lDAdXhRmW',
  1,
  'jeevaprasanth@cpsc-enterprise.com',
  NULL,
  'System Administrator',
  @AdmDeptId,
  NULL,
  @AdminRoleId,
  NULL,
  @YearStart,
  'Active',
  0,
  0,
  0,
  'LOCAL'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM users
  WHERE PSNumber = '450590'
     OR Email = 'jeevaprasanth@cpsc-enterprise.com'
);

COMMIT;
