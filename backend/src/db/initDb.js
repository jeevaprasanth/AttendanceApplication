import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { initPool, mysqlConfig } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_FILE = path.join(__dirname, 'mysql', 'complete_mysql_schema.sql');

export async function initializeDatabase() {
  // Bootstrap database & tables using complete_mysql_schema.sql (fails if MySQL is unreachable)
  const bootstrapConn = await mysql.createConnection({
  ...mysqlConfig,
  multipleStatements: true,
  dateStrings: true,
});

  try {
    const schemaSql = fs.readFileSync(SCHEMA_FILE, 'utf8');
    await bootstrapConn.query(schemaSql);

    // Safe additive schema migrations for existing MySQL deployments
    const [attCols] = await bootstrapConn.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'attendance'`,
      [mysqlConfig.database]
    );
    const attColNames = new Set(attCols.map((c) => c.COLUMN_NAME));
    if (!attColNames.has('ProjectId')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.attendance ADD COLUMN ProjectId INT NULL AFTER UserId`
      );
    }
    if (!attColNames.has('LateReason')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.attendance ADD COLUMN LateReason VARCHAR(500) NULL AFTER IsLate`
      );
    }
    if (!attColNames.has('EarlyExitReason')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.attendance ADD COLUMN EarlyExitReason VARCHAR(500) NULL AFTER IsEarlyLogout`
      );
    }

    const [userCols] = await bootstrapConn.query(
      `SELECT COLUMN_NAME, IS_NULLABLE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
      [mysqlConfig.database]
    );
    const userColNames = new Set(userCols.map((c) => c.COLUMN_NAME));
    const userNullableMap = new Map(userCols.map((c) => [c.COLUMN_NAME, c.IS_NULLABLE]));
    if (userNullableMap.get('Email') === 'NO') {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users MODIFY COLUMN Email VARCHAR(160) NULL`
      );
    }
    if (userNullableMap.get('JoiningDate') === 'NO') {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users MODIFY COLUMN JoiningDate DATE NULL`
      );
    }
    if (!userColNames.has('ReportingManagerDesignation')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN ReportingManagerDesignation VARCHAR(120) NULL AFTER ReportingManager`
      );
    }
    if (!userColNames.has('ContractorName')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN ContractorName VARCHAR(160) NULL AFTER ReportingManagerDesignation`
      );
    }
    if (!userColNames.has('MonthlyLeaveEntitlement')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN MonthlyLeaveEntitlement DECIMAL(4,1) NOT NULL DEFAULT 2.0 AFTER EarnedLeaveBalance`
      );
    }
    if (!userColNames.has('EmploymentType')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN EmploymentType VARCHAR(60) NULL AFTER JoiningDate`
      );
    }
    if (!userColNames.has('WorkLocation')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN WorkLocation VARCHAR(120) NULL AFTER EmploymentType`
      );
    }
    if (!userColNames.has('MenstrualLeaveBalance')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN MenstrualLeaveBalance DECIMAL(4,1) NOT NULL DEFAULT 0.0 AFTER MonthlyLeaveEntitlement`
      );
    }
    if (!userColNames.has('OptionalLeaveBalance')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN OptionalLeaveBalance DECIMAL(4,1) NOT NULL DEFAULT 0.0 AFTER MenstrualLeaveBalance`
      );
    }
    if (!userColNames.has('CarryForwardLeave')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN CarryForwardLeave TINYINT(1) NOT NULL DEFAULT 0 AFTER MonthlyLeaveEntitlement`
      );
    }
    if (!userColNames.has('ProfileImageUrl')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN ProfileImageUrl VARCHAR(500) NULL AFTER CarryForwardLeave`
      );
    }
    if (!userColNames.has('ReportingManagerId')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN ReportingManagerId INT NULL AFTER ReportingManager`
      );
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD INDEX IX_users_ReportingManagerId (ReportingManagerId)`
      );
    }

    // Safe one-time backfill for ReportingManagerId when ReportingManager text uniquely matches an active user
    await bootstrapConn.query(
      `UPDATE \`${mysqlConfig.database}\`.users u
       INNER JOIN \`${mysqlConfig.database}\`.users m
         ON LOWER(TRIM(u.ReportingManager)) = LOWER(TRIM(m.EmployeeName))
        AND m.IsDeleted = 0
        AND m.Id <> u.Id
       SET u.ReportingManagerId = m.Id
       WHERE u.IsDeleted = 0
         AND u.ReportingManagerId IS NULL
         AND u.ReportingManager IS NOT NULL
         AND TRIM(u.ReportingManager) <> ''`
    );

    const [holidayCols] = await bootstrapConn.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'holidays'`,
      [mysqlConfig.database]
    );
    const holidayColNames = new Set(holidayCols.map((c) => c.COLUMN_NAME));
    if (!holidayColNames.has('HolidayType')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.holidays ADD COLUMN HolidayType VARCHAR(30) NOT NULL DEFAULT 'COMPANY' AFTER Description`
      );
    }

    // Backfill user_projects from users.ProjectId and sync existing ContractorName entries
    await bootstrapConn.query(
      `INSERT IGNORE INTO \`${mysqlConfig.database}\`.user_projects (UserId, ProjectId)
       SELECT u.Id, u.ProjectId
       FROM \`${mysqlConfig.database}\`.users u
       INNER JOIN \`${mysqlConfig.database}\`.projects p ON u.ProjectId = p.Id AND p.IsDeleted = 0
       WHERE u.IsDeleted = 0 AND u.ProjectId IS NOT NULL`
    );
    await bootstrapConn.query(
      `INSERT IGNORE INTO \`${mysqlConfig.database}\`.contractors (ContractorName)
       SELECT DISTINCT TRIM(ContractorName)
       FROM \`${mysqlConfig.database}\`.users
       WHERE ContractorName IS NOT NULL AND TRIM(ContractorName) <> ''`
    );

    const [checks] = await bootstrapConn.query(
      `SELECT CHECK_CLAUSE
       FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_NAME = 'CK_attendance_Status'`,
      [mysqlConfig.database]
    );
    if (checks.length > 0 && !String(checks[0].CHECK_CLAUSE || '').includes('On Time')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.attendance DROP CHECK CK_attendance_Status`
      );
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.attendance
         ADD CONSTRAINT CK_attendance_Status
         CHECK (AttendanceStatus IN ('On Time', 'Present', 'Late', 'Absent', 'On Leave', 'Early Exit', 'Early Logout', 'Half Day'))`
      );
    }

    // Safe additive search indexes for Global Smart Search performance
    const desiredIndexes = [
      { table: 'users', name: 'IX_users_EmployeeName_Status', cols: 'EmployeeName, Status' },
      { table: 'projects', name: 'IX_projects_ProjectName', cols: 'ProjectName' },
      { table: 'holidays', name: 'IX_holidays_HolidayName', cols: 'HolidayName' },
      { table: 'attendance', name: 'IX_attendance_Status', cols: 'AttendanceStatus' },
    ];
    const [existingIdx] = await bootstrapConn.query(
      `SELECT TABLE_NAME, INDEX_NAME
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = ?`,
      [mysqlConfig.database]
    );
    const idxSet = new Set(existingIdx.map((r) => `${r.TABLE_NAME}.${r.INDEX_NAME}`));
    for (const idx of desiredIndexes) {
      if (!idxSet.has(`${idx.table}.${idx.name}`)) {
        await bootstrapConn.query(
          `ALTER TABLE \`${mysqlConfig.database}\`.\`${idx.table}\` ADD INDEX \`${idx.name}\` (${idx.cols})`
        );
      }
    }

    // Configurable Weekly Off rules table (backward-compatible additive table)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.weekly_off_settings (
        Id INT AUTO_INCREMENT NOT NULL,
        WeekdaysJson VARCHAR(120) NOT NULL DEFAULT '[0]',
        SaturdayOrdinalsJson VARCHAR(120) NOT NULL DEFAULT '[2,4]',
        UpdatedBy INT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_weekly_off_settings PRIMARY KEY (Id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(
      `INSERT INTO \`${mysqlConfig.database}\`.weekly_off_settings (Id, WeekdaysJson, SaturdayOrdinalsJson)
       SELECT 1, '[0]', '[2,4]'
       WHERE NOT EXISTS (SELECT 1 FROM \`${mysqlConfig.database}\`.weekly_off_settings)`
    );

    // Per-user application settings table (additive, preserves existing users)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.user_settings (
        Id INT AUTO_INCREMENT NOT NULL,
        UserId INT NOT NULL,
        ThemeMode VARCHAR(20) NOT NULL DEFAULT 'system',
        NotificationsJson TEXT NULL,
        DateFormat VARCHAR(30) NOT NULL DEFAULT 'DD-MM-YYYY',
        TimeFormat VARCHAR(10) NOT NULL DEFAULT '12h',
        Language VARCHAR(10) NOT NULL DEFAULT 'en',
        CalendarView VARCHAR(20) NOT NULL DEFAULT 'month',
        WeekStartDay VARCHAR(12) NOT NULL DEFAULT 'sunday',
        ReportPdfFormat VARCHAR(20) NOT NULL DEFAULT 'A4-landscape',
        ReportExcelFormat VARCHAR(20) NOT NULL DEFAULT 'xlsx',
        FontSize VARCHAR(12) NOT NULL DEFAULT 'medium',
        ReduceAnimations TINYINT(1) NOT NULL DEFAULT 0,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_user_settings PRIMARY KEY (Id),
        CONSTRAINT UQ_user_settings_UserId UNIQUE (UserId),
        CONSTRAINT FK_user_settings_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Company-wide Admin settings table (single configuration row, additive)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.company_settings (
        Id INT AUTO_INCREMENT NOT NULL,
        CompanyJson MEDIUMTEXT NULL,
        AttendancePolicyJson TEXT NULL,
        LeavePolicyJson TEXT NULL,
        HolidayPolicyJson TEXT NULL,
        ReportSettingsJson TEXT NULL,
        NotificationSettingsJson TEXT NULL,
        SecuritySettingsJson TEXT NULL,
        UpdatedBy INT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_company_settings PRIMARY KEY (Id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(
      `INSERT INTO \`${mysqlConfig.database}\`.company_settings (Id)
       SELECT 1
       WHERE NOT EXISTS (SELECT 1 FROM \`${mysqlConfig.database}\`.company_settings WHERE Id = 1)`
    );

    // Audit logs table for admin policy changes, backup/restore, and attendance corrections
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.audit_logs (
        Id INT AUTO_INCREMENT NOT NULL,
        ActorUserId INT NULL,
        ActorName VARCHAR(160) NULL,
        Category VARCHAR(40) NOT NULL,
        ActionType VARCHAR(60) NOT NULL,
        TargetType VARCHAR(60) NULL,
        TargetId VARCHAR(60) NULL,
        Summary VARCHAR(500) NOT NULL,
        DetailsJson TEXT NULL,
        CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT PK_audit_logs PRIMARY KEY (Id),
        INDEX IX_audit_logs_Category_CreatedAt (Category, CreatedAt)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Per-user notification read-state tracking (preserves read/unread state in Settings inbox)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.notification_reads (
        UserId INT NOT NULL,
        NotificationKey VARCHAR(120) NOT NULL,
        ReadAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT PK_notification_reads PRIMARY KEY (UserId, NotificationKey),
        CONSTRAINT FK_notification_reads_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Application Update Management tables (metadata only; binaries stay on secure release host)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.application_releases (
        Id INT AUTO_INCREMENT NOT NULL,
        VersionNumber VARCHAR(32) NOT NULL,
        ReleaseNotes TEXT NULL,
        ReleaseDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        ReleaseChannel VARCHAR(20) NOT NULL DEFAULT 'stable',
        Platform VARCHAR(20) NOT NULL DEFAULT 'win32',
        Architecture VARCHAR(20) NOT NULL DEFAULT 'x64',
        DownloadUrl VARCHAR(500) NOT NULL,
        InstallerFilename VARCHAR(200) NULL,
        FileSizeBytes BIGINT NULL,
        FileChecksumSha512 VARCHAR(255) NULL,
        IsPublished TINYINT(1) NOT NULL DEFAULT 0,
        IsMandatory TINYINT(1) NOT NULL DEFAULT 0,
        PublishedBy INT NULL,
        PublishedAt DATETIME NULL,
        CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_application_releases PRIMARY KEY (Id),
        CONSTRAINT UQ_application_releases_Target UNIQUE (VersionNumber, ReleaseChannel, Platform, Architecture),
        INDEX IX_application_releases_Lookup (IsPublished, ReleaseChannel, Platform, Architecture, ReleaseDate)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.application_update_history (
        Id INT AUTO_INCREMENT NOT NULL,
        UserId INT NULL,
        DeviceIdentifier VARCHAR(120) NULL,
        PreviousVersion VARCHAR(32) NULL,
        NewVersion VARCHAR(32) NULL,
        UpdateStatus VARCHAR(32) NOT NULL,
        ErrorDetails TEXT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT PK_application_update_history PRIMARY KEY (Id),
        CONSTRAINT FK_app_update_history_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE SET NULL ON UPDATE RESTRICT,
        INDEX IX_app_update_history_User_Date (UserId, UpdatedAt),
        INDEX IX_app_update_history_Status (UpdateStatus)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.application_update_settings (
        Id INT AUTO_INCREMENT NOT NULL,
        AutoCheckEnabled TINYINT(1) NOT NULL DEFAULT 1,
        NotifyUsersEnabled TINYINT(1) NOT NULL DEFAULT 1,
        ReleaseChannel VARCHAR(20) NOT NULL DEFAULT 'stable',
        UpdateFeedUrl VARCHAR(500) NULL,
        LastCheckedAt DATETIME NULL,
        UpdatedBy INT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_application_update_settings PRIMARY KEY (Id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await bootstrapConn.query(
      `INSERT INTO \`${mysqlConfig.database}\`.application_update_settings
         (Id, AutoCheckEnabled, NotifyUsersEnabled, ReleaseChannel)
       SELECT 1, 1, 1, 'stable'
       WHERE NOT EXISTS (SELECT 1 FROM \`${mysqlConfig.database}\`.application_update_settings WHERE Id = 1)`
    );

    // Private per-manager Organization Reporting Tree configurations (legacy JSON container kept intact)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.org_reporting_trees (
        ManagerUserId INT NOT NULL,
        NodesJson MEDIUMTEXT NOT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_org_reporting_trees PRIMARY KEY (ManagerUserId),
        CONSTRAINT FK_org_reporting_trees_manager FOREIGN KEY (ManagerUserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Relational unlimited-depth Organization Reporting Tree nodes
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.org_reporting_tree_nodes (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // MySQL MEDIUMBLOB storage for optimized cropped profile images
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.user_profile_images (
        UserId INT NOT NULL,
        ImageData MEDIUMBLOB NOT NULL,
        MimeType VARCHAR(32) NOT NULL,
        FileSizeBytes INT NOT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT PK_user_profile_images PRIMARY KEY (UserId),
        CONSTRAINT FK_user_profile_images_user FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Safe additive ManagerUserId column on leave_requests for strict manager-based request routing
    const [leaveCols] = await bootstrapConn.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'leave_requests'`,
      [mysqlConfig.database]
    );
    const leaveColNames = new Set(leaveCols.map((c) => c.COLUMN_NAME));
    if (!leaveColNames.has('ManagerUserId')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.leave_requests ADD COLUMN ManagerUserId INT NULL AFTER UserId`
      );
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.leave_requests ADD INDEX IX_leave_requests_ManagerUserId (ManagerUserId)`
      );
    }
    await bootstrapConn.query(
      `UPDATE \`${mysqlConfig.database}\`.leave_requests lr
       INNER JOIN \`${mysqlConfig.database}\`.users u ON u.Id = lr.UserId
       SET lr.ManagerUserId = u.ReportingManagerId
       WHERE lr.ManagerUserId IS NULL AND u.ReportingManagerId IS NOT NULL`
    );

    // Safe additive leave_type_allocations table for multi-type leave requests & LOP tracking
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.leave_type_allocations (
        Id INT AUTO_INCREMENT NOT NULL,
        LeaveRequestId INT NOT NULL,
        LeaveType VARCHAR(40) NOT NULL,
        AllocatedDays DECIMAL(4,1) NOT NULL,
        CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT PK_leave_type_allocations PRIMARY KEY (Id),
        CONSTRAINT FK_lta_leave_request FOREIGN KEY (LeaveRequestId) REFERENCES leave_requests(Id) ON DELETE CASCADE ON UPDATE RESTRICT,
        INDEX IX_lta_request (LeaveRequestId),
        INDEX IX_lta_type (LeaveType)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    // Widen CK_leave_Type safely to support Paid Leave, Optional Leave, and LOP - Loss of Pay
    const [leaveChecks] = await bootstrapConn.query(
      `SELECT CHECK_CLAUSE
       FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_NAME = 'CK_leave_Type'`,
      [mysqlConfig.database]
    );
    if (leaveChecks.length > 0 && !String(leaveChecks[0].CHECK_CLAUSE || '').includes('LOP - Loss of Pay')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.leave_requests DROP CHECK CK_leave_Type`
      );
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.leave_requests
         ADD CONSTRAINT CK_leave_Type
         CHECK (LeaveType IN ('Casual Leave', 'Sick Leave', 'Earned Leave', 'Optional Leave', 'Paid Leave', 'LOP - Loss of Pay', 'Unpaid Leave'))`
      );
    }

    // Missed Punch Regularization requests table (separate from ordinary punch records)
    await bootstrapConn.query(
      `CREATE TABLE IF NOT EXISTS \`${mysqlConfig.database}\`.attendance_regularizations (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
  } finally {
    await bootstrapConn.end();
  }

  await initPool();
  console.log(`[DB] Connected to MySQL Database: ${mysqlConfig.database}`);
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('initDb.js')) {
  initializeDatabase()
    .then(() => {
      console.log('MySQL initialization complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('MySQL initialization error:', err.message);
      process.exit(1);
    });
}
