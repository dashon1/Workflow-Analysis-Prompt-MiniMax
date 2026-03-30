CREATE TABLE video_analyses (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    youtube_url TEXT NOT NULL,
    video_title TEXT,
    channel_name TEXT,
    thumbnail_url TEXT,
    generated_prompt TEXT NOT NULL,
    workflow_nodes JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);