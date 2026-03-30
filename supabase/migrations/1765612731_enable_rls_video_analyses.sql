-- Migration: enable_rls_video_analyses
-- Created at: 1765612731

ALTER TABLE video_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all operations for video_analyses" ON video_analyses FOR ALL USING (true) WITH CHECK (true);;