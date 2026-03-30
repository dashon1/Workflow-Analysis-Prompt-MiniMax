-- Migration: add_admin_roles_table
-- Created at: 1765658554


-- Create admin_roles table for proper RBAC
CREATE TABLE IF NOT EXISTS admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL DEFAULT 'admin',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  UNIQUE(user_id, role)
);

-- Enable RLS
ALTER TABLE admin_roles ENABLE ROW LEVEL SECURITY;

-- Only service role can manage admin_roles (no public access)
CREATE POLICY "Service role only" ON admin_roles
  FOR ALL USING (false);

-- Create index for faster lookups
CREATE INDEX idx_admin_roles_user_id ON admin_roles(user_id);

-- Add comment
COMMENT ON TABLE admin_roles IS 'Stores admin role assignments for RBAC';
;