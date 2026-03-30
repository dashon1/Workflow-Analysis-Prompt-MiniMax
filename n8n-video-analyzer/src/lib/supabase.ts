import { createClient, User } from '@supabase/supabase-js';

const supabaseUrl = 'https://docwitgmowzijazcxtku.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvY3dpdGdtb3d6aWphemN4dGt1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU2MTIyNjUsImV4cCI6MjA4MTE4ODI2NX0.Y5dvHPWdGago67O_Q7BwMO59S7UIyxMKHmA2dLcaMFI';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface VideoAnalysis {
  id: string;
  youtube_url: string;
  video_title: string;
  channel_name: string;
  thumbnail_url: string;
  generated_prompt: string;
  workflow_nodes: { name: string; detected: string }[];
  extracted_prompts?: any[];
  created_at: string;
}

export interface CreditInfo {
  hasCredits: boolean;
  balance: number;
  lifetimeCredits: number;
  usedThisMonth: number;
  hasActiveSubscription: boolean;
  isGuest: boolean;
}

// Auth functions
export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`
    }
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getCurrentUser(): Promise<User | null> {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

// Credit functions
export async function checkCredits(): Promise<CreditInfo> {
  const { data, error } = await supabase.functions.invoke('check-credits');
  if (error) throw error;
  return data?.data || { hasCredits: true, balance: 1, lifetimeCredits: 1, usedThisMonth: 0, hasActiveSubscription: false, isGuest: true };
}

export async function useCredit(analysisId: string, videoDuration?: number) {
  const { data, error } = await supabase.functions.invoke('use-credit', {
    body: { analysisId, videoDuration }
  });
  if (error) throw error;
  return data?.data;
}

// Analysis functions
export async function analyzeVideo(youtubeUrl: string, manualTranscript?: string) {
  const { data, error } = await supabase.functions.invoke('analyze-video', {
    body: { youtubeUrl, manualTranscript },
  });
  if (error) throw error;
  return data?.data || data;
}

export async function getAnalysisHistory(): Promise<VideoAnalysis[]> {
  const { data, error } = await supabase
    .from('video_analyses')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) throw error;
  return data || [];
}

export async function deleteAnalysis(id: string) {
  const { error } = await supabase
    .from('video_analyses')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

// Subscription functions
export async function createCheckoutSession(planType: string, customerEmail: string) {
  const { data, error } = await supabase.functions.invoke('create-subscription', {
    body: { planType, customerEmail }
  });
  if (error) throw error;
  return data?.data;
}

export async function getSubscription() {
  const user = await getCurrentUser();
  if (!user) return null;
  
  const { data } = await supabase
    .from('n8n_subscriptions')
    .select('*, n8n_plans!price_id(plan_type, price, monthly_limit)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  
  return data;
}

export async function getCreditTransactions() {
  const { data, error } = await supabase
    .from('credit_transactions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(20);
  
  if (error) throw error;
  return data || [];
}

// Billing portal
export async function openBillingPortal(returnUrl?: string) {
  const { data, error } = await supabase.functions.invoke('billing-portal', {
    body: { returnUrl: returnUrl || window.location.href }
  });
  if (error) throw error;
  if (data?.data?.portalUrl) {
    window.location.href = data.data.portalUrl;
  }
  return data?.data;
}

// Admin functions
export interface AdminStats {
  totalUsers: number;
  totalAnalyses: number;
  activeSubscriptions: number;
  estimatedMRR: number;
  totalCreditsIssued: number;
}

export interface AdminUser {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  credit_balances: { balance: number; lifetime_credits: number }[] | null;
}

export async function adminGetStats(): Promise<AdminStats> {
  const { data, error } = await supabase.functions.invoke('admin-api', {
    body: { action: 'get_stats' }
  });
  if (error) throw error;
  return data?.data;
}

export async function adminGetUsers(page = 1, limit = 20): Promise<{ users: AdminUser[]; total: number }> {
  const { data, error } = await supabase.functions.invoke('admin-api', {
    body: { action: 'get_users', page, limit }
  });
  if (error) throw error;
  return data?.data;
}

export async function adminAdjustCredits(userId: string, amount: number, reason?: string) {
  const { data, error } = await supabase.functions.invoke('admin-api', {
    body: { action: 'adjust_credits', userId, amount, reason }
  });
  if (error) throw error;
  return data?.data;
}

export async function adminGetTransactions(userId?: string, page = 1, limit = 50) {
  const { data, error } = await supabase.functions.invoke('admin-api', {
    body: { action: 'get_transactions', userId, page, limit }
  });
  if (error) throw error;
  return data?.data;
}
