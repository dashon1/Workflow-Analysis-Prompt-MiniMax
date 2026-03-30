CREATE TABLE analysis_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    video_analysis_id UUID REFERENCES video_analyses(id) ON DELETE SET NULL,
    credits_used INTEGER NOT NULL DEFAULT 1,
    video_duration_minutes INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);