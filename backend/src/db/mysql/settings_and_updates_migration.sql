-- ============================================================================
-- AttendFlow — User Settings, Admin Settings & Application Update Migration
-- Safe, additive, idempotent MySQL schema script (does NOT alter existing data)
-- ============================================================================

-- 1. PER-USER SETTINGS (Appearance, Notifications, Date/Time, Language, etc.)
CREATE TABLE IF NOT EXISTS user_settings (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. COMPANY-WIDE ADMIN SETTINGS (Single row Id = 1)
CREATE TABLE IF NOT EXISTS company_settings (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO company_settings (Id)
SELECT 1
WHERE NOT EXISTS (SELECT 1 FROM company_settings WHERE Id = 1);

-- 3. AUDIT LOGS (Admin changes, policy edits, backups, restores, updates)
CREATE TABLE IF NOT EXISTS audit_logs (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. NOTIFICATION READ-STATE TRACKING
CREATE TABLE IF NOT EXISTS notification_reads (
  UserId INT NOT NULL,
  NotificationKey VARCHAR(120) NOT NULL,
  ReadAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT PK_notification_reads PRIMARY KEY (UserId, NotificationKey),
  CONSTRAINT FK_notification_reads_users FOREIGN KEY (UserId) REFERENCES users(Id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. APPLICATION RELEASES (Metadata only — never store raw installer binaries)
CREATE TABLE IF NOT EXISTS application_releases (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. APPLICATION UPDATE HISTORY (Per-user / device update tracking)
CREATE TABLE IF NOT EXISTS application_update_history (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. APPLICATION UPDATE SETTINGS (Single row Id = 1)
CREATE TABLE IF NOT EXISTS application_update_settings (
  Id INT AUTO_INCREMENT NOT NULL,
  AutoCheckEnabled TINYINT(1) NOT NULL DEFAULT 1,
  NotifyUsersEnabled TINYINT(1) NOT NULL DEFAULT 1,
  ReleaseChannel VARCHAR(20) NOT NULL DEFAULT 'stable',
  UpdateFeedUrl VARCHAR(500) NULL,
  LastCheckedAt DATETIME NULL,
  UpdatedBy INT NULL,
  UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT PK_application_update_settings PRIMARY KEY (Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO application_update_settings (Id, AutoCheckEnabled, NotifyUsersEnabled, ReleaseChannel)
SELECT 1, 1, 1, 'stable'
WHERE NOT EXISTS (SELECT 1 FROM application_update_settings WHERE Id = 1);

-- ============================================================================
-- REFERENCE PARAMETERIZED QUERIES (SELECT / INSERT / UPDATE / UPSERT)
-- ============================================================================

-- [SELECT] Fetch user settings
-- SELECT ThemeMode, NotificationsJson, DateFormat, TimeFormat, Language,
--        CalendarView, WeekStartDay, ReportPdfFormat, ReportExcelFormat,
--        FontSize, ReduceAnimations, UpdatedAt
-- FROM user_settings WHERE UserId = ?;

-- [UPSERT] Save / update user settings
-- INSERT INTO user_settings (
--   UserId, ThemeMode, NotificationsJson, DateFormat, TimeFormat, Language,
--   CalendarView, WeekStartDay, ReportPdfFormat, ReportExcelFormat, FontSize, ReduceAnimations
-- ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
-- ON DUPLICATE KEY UPDATE
--   ThemeMode = VALUES(ThemeMode),
--   NotificationsJson = VALUES(NotificationsJson),
--   DateFormat = VALUES(DateFormat),
--   TimeFormat = VALUES(TimeFormat),
--   Language = VALUES(Language),
--   CalendarView = VALUES(CalendarView),
--   WeekStartDay = VALUES(WeekStartDay),
--   ReportPdfFormat = VALUES(ReportPdfFormat),
--   ReportExcelFormat = VALUES(ReportExcelFormat),
--   FontSize = VALUES(FontSize),
--   ReduceAnimations = VALUES(ReduceAnimations);

-- [UPSERT] Save company-level Admin setting section
-- INSERT INTO company_settings (Id, CompanyJson, UpdatedBy) VALUES (1, ?, ?)
-- ON DUPLICATE KEY UPDATE CompanyJson = VALUES(CompanyJson), UpdatedBy = VALUES(UpdatedBy);

-- [UPSERT] Save Working Day Policy (reuses existing weekly_off_settings table)
-- INSERT INTO weekly_off_settings (Id, WeekdaysJson, SaturdayOrdinalsJson, UpdatedBy) VALUES (1, ?, ?, ?)
-- ON DUPLICATE KEY UPDATE WeekdaysJson = VALUES(WeekdaysJson), SaturdayOrdinalsJson = VALUES(SaturdayOrdinalsJson), UpdatedBy = VALUES(UpdatedBy);

-- [SELECT] Fetch latest compatible published release
-- SELECT * FROM application_releases
-- WHERE IsPublished = 1 AND ReleaseChannel = ? AND Platform = ? AND Architecture = ?
-- ORDER BY ReleaseDate DESC, Id DESC LIMIT 1;

-- [INSERT] Publish approved release metadata
-- INSERT INTO application_releases (
--   VersionNumber, ReleaseNotes, ReleaseChannel, Platform, Architecture,
--   DownloadUrl, InstallerFilename, FileSizeBytes, FileChecksumSha512,
--   IsPublished, IsMandatory, PublishedBy, PublishedAt
-- ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW());

-- [INSERT] Record client update event
-- INSERT INTO application_update_history (
--   UserId, DeviceIdentifier, PreviousVersion, NewVersion, UpdateStatus, ErrorDetails
-- ) VALUES (?, ?, ?, ?, ?, ?);
