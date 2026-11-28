-- Add services array and freeze state columns to projects
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS services text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_frozen boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS frozen_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS frozen_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_projects_is_frozen ON projects(is_frozen);
