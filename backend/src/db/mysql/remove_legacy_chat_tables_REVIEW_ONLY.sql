-- ============================================================================
-- ATTENDFLOW — REVIEW-ONLY MIGRATION TO DROP LEGACY CHAT / CALL TABLES
-- Database: CpscAttendanceDB (MySQL 8.0)
-- Generated: 2026-12-22
--
-- IMPORTANT:
--   1. This script is NOT executed automatically by the application.
--   2. Verified via INFORMATION_SCHEMA.KEY_COLUMN_USAGE that ZERO non-chat
--      tables reference any of these 12 chat_* tables.
--   3. Backup exported before creating this script:
--      backend/src/db/mysql/legacy_chat_backup_2026-12-22.json
--   4. Review and approve in MySQL Workbench before running manually.
--   5. Shared tables (roles, departments, projects, contractors, users,
--      user_projects, attendance, leave_requests, holidays, user_sessions,
--      weekly_off_settings) are NOT touched.
-- ============================================================================

USE CpscAttendanceDB;

-- Drop child tables first (respecting internal FK dependencies)
DROP TABLE IF EXISTS chat_attachments;
DROP TABLE IF EXISTS chat_message_reactions;
DROP TABLE IF EXISTS chat_message_receipts;
DROP TABLE IF EXISTS chat_call_participants;
DROP TABLE IF EXISTS chat_calls;
DROP TABLE IF EXISTS chat_group_members;
DROP TABLE IF EXISTS chat_groups;
DROP TABLE IF EXISTS chat_conversation_preferences;
DROP TABLE IF EXISTS chat_messages;
DROP TABLE IF EXISTS chat_participants;
DROP TABLE IF EXISTS chat_security_events;
DROP TABLE IF EXISTS chat_conversations;
