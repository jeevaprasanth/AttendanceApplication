-- AttendFlow DPR v2 additive migration
-- Adds project_status per daily progress report and CurrentProjectId per user.
-- Preserves all historical attendance rows, user_projects assignments, and permanent users.ProjectId.

ALTER TABLE daily_progress_reports
  ADD COLUMN project_status VARCHAR(30) NULL DEFAULT 'In Progress';

ALTER TABLE users
  ADD COLUMN CurrentProjectId INT NULL DEFAULT NULL;
