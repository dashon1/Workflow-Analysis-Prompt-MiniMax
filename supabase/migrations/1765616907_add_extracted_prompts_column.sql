-- Migration: add_extracted_prompts_column
-- Created at: 1765616907

ALTER TABLE video_analyses ADD COLUMN IF NOT EXISTS extracted_prompts JSONB DEFAULT '[]'::jsonb;;