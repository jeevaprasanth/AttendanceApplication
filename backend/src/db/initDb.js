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
    if (!userColNames.has('CarryForwardLeave')) {
      await bootstrapConn.query(
        `ALTER TABLE \`${mysqlConfig.database}\`.users ADD COLUMN CarryForwardLeave TINYINT(1) NOT NULL DEFAULT 0 AFTER MonthlyLeaveEntitlement`
      );
    }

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
        ThemeMode VARCHAR(20) NOT NULL DEFAULT 'light',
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
