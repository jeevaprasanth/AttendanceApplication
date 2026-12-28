-- ============================================================================
-- AttendFlow — Communication Upgrade (Additive, Safe, Non-Destructive)
-- Reuses ALL 12 existing chat_* tables and preserves ALL existing records.
-- ============================================================================

-- 1. Extend chat_conversation_preferences with Favorite / Hide / Mark Unread / Individual BG
ALTER TABLE chat_conversation_preferences
  ADD COLUMN IF NOT EXISTS is_favorite TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_hidden   TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mark_unread TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bg_value    TEXT NULL;

-- 2. Per-user hidden messages ("Delete for Me")
CREATE TABLE IF NOT EXISTS chat_message_hides (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  message_id INT NOT NULL,
  hidden_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cmh_user_msg (user_id, message_id),
  INDEX ix_cmh_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Global chat background preference per user
CREATE TABLE IF NOT EXISTS chat_user_settings (
  user_id INT PRIMARY KEY,
  global_bg_value TEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Scheduled Messages (sent automatically by backend scheduler)
CREATE TABLE IF NOT EXISTS chat_scheduled_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender_id INT NOT NULL,
  message_text TEXT NOT NULL,
  scheduled_at DATETIME NOT NULL,
  status ENUM('PENDING','SENT','CANCELLED','FAILED') NOT NULL DEFAULT 'PENDING',
  sent_message_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_csm_due (status, scheduled_at),
  INDEX ix_csm_sender (sender_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Scheduled Meetings & Participants
CREATE TABLE IF NOT EXISTS chat_meetings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  meeting_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  meeting_type ENUM('AUDIO','VIDEO') NOT NULL DEFAULT 'AUDIO',
  organizer_id INT NOT NULL,
  conversation_id INT NULL,
  status ENUM('SCHEDULED','ACTIVE','COMPLETED','CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_cm_date (meeting_date, start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_meeting_participants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  meeting_id INT NOT NULL,
  user_id INT NOT NULL,
  response_status ENUM('INVITED','ACCEPTED','DECLINED') NOT NULL DEFAULT 'INVITED',
  UNIQUE KEY uq_cmp_meeting_user (meeting_id, user_id),
  INDEX ix_cmp_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
