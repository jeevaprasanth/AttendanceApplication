-- ============================================================================
-- AttendFlow — Daily Progress Report (DPR) Attendance System (Additive, Safe)
-- Preserves ALL historical Punch In / Punch Out records in attendance table.
-- ============================================================================

CREATE TABLE IF NOT EXISTS dpr_settings (
  id TINYINT PRIMARY KEY DEFAULT 1,
  cutoff_time TIME NOT NULL DEFAULT '21:00:00',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO dpr_settings (id, cutoff_time, timezone)
VALUES (1, '21:00:00', 'Asia/Kolkata');

CREATE TABLE IF NOT EXISTS daily_progress_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  report_date DATE NOT NULL,
  project_id INT NULL,
  work_description TEXT NOT NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attendance_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dpr_user_date (user_id, report_date),
  INDEX ix_dpr_date (report_date),
  INDEX ix_dpr_user (user_id),
  INDEX ix_dpr_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_progress_report_tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  dpr_id INT NOT NULL,
  task_id INT NOT NULL,
  UNIQUE KEY uq_dpr_task (dpr_id, task_id),
  INDEX ix_dprt_task (task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
