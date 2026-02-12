import { useState, useEffect } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { 
  Shield, Users, CreditCard, BarChart3, TrendingUp, TrendingDown, Zap, 
  Search, Download, RefreshCw, ChevronLeft, ChevronRight, Eye, Plus, Minus,
  X, DollarSign, Activity, ArrowUpRight, ArrowDownRight, UserPlus, Trash2,
  Edit2, Key, Crown, Ban, Check, AlertTriangle, User as UserIcon
} from 'lucide-react';

interface DashboardStats {
  overview: {
    totalUsers: number;
    totalAnalyses: number;
    activeSubscriptions: number;
    mrr: string;
    churnRate: string;
    userGrowthRate: string;
  };
  users: {
    total: number;
    newThisMonth: number;
    newLastMonth: number;
    recentSignups: any[];
  };
  subscriptions: {
    active: number;
    canceled: number;
    planDistribution: Record<string, number>;
  };
  credits: {
    totalIssued: number;
    totalAvailable: number;
    totalUsed: number;
    avgPerUser: string;
  };
  analyses: {
    total: number;
    thisMonth: number;
    last7Days: number;
    avgPerUser: string;
  };
  transactions: Record<string, { count: number; amount: number }>;
  recentTransactions: any[];
}

interface AdminUser {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  credit_balances: { balance: number; lifetime_credits: number }[] | null;
  n8n_subscriptions: { status: string; n8n_plans: { plan_type: string } | null }[] | null;
}

interface Plan {
  id: string;
  plan_type: string;
  price: number;
  credits: number;
}

interface Props {
  user: User;
  onBack: () => void;
}

type Tab = 'overview' | 'users' | 'subscriptions' | 'transactions';
type Modal = 'adjust' | 'changePlan' | 'createUser' | 'deleteUser' | 'editUser' | 'resetPassword' | 'userDetails' | null;

export default function AdminDashboard({ user, onBack }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [userDetails, setUserDetails] = useState<any>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [exporting, setExporting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const limit = 15;

  useEffect(() => {
    loadDashboardStats();
    loadPlans();
  }, []);

  useEffect(() => {
    if (activeTab === 'users') loadUsers();
    else if (activeTab === 'subscriptions') loadSubscriptions();
    else if (activeTab === 'transactions') loadTransactions();
  }, [activeTab, page, search]);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const apiCall = async (action: string, params: any = {}) => {
    const { data, error } = await supabase.functions.invoke('admin-api', {
      body: { action, ...params }
    });
    if (error) throw error;
    return data?.data;
  };

  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
  };

  const loadDashboardStats = async () => {
    try {
      setLoading(true);
      const data = await apiCall('get_dashboard_stats');
      setStats(data);
    } catch (e) {
      console.error('Failed to load stats:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadUsers = async () => {
    try {
      const data = await apiCall('get_users', { page, limit, search });
      setUsers(Array.isArray(data?.users) ? data.users : []);
      setTotal(data?.total || 0);
    } catch (e) {
      console.error('Failed to load users:', e);
    }
  };

  const loadPlans = async () => {
    try {
      const data = await apiCall('get_plans');
      setPlans(Array.isArray(data?.plans) ? data.plans : []);
    } catch (e) {
      console.error('Failed to load plans:', e);
    }
  };

  const loadSubscriptions = async () => {
    try {
      const data = await apiCall('get_subscriptions', { page, limit });
      setSubscriptions(Array.isArray(data?.subscriptions) ? data.subscriptions : []);
      setTotal(data?.total || 0);
    } catch (e) {
      console.error('Failed to load subscriptions:', e);
    }
  };

  const loadTransactions = async () => {
    try {
      const data = await apiCall('get_transactions', { page, limit });
      setTransactions(Array.isArray(data?.transactions) ? data.transactions : []);
      setTotal(data?.total || 0);
    } catch (e) {
      console.error('Failed to load transactions:', e);
    }
  };

  const loadUserDetails = async (userId: string) => {
    try {
      setActionLoading(true);
      const data = await apiCall('get_user_details', { targetUserId: userId });
      setUserDetails(data);
    } catch (e) {
      showNotification('error', 'Failed to load user details');
    } finally {
      setActionLoading(false);
    }
  };

  // Admin Actions
  const handleAdjustCredits = async (userId: string, amount: number, reason: string) => {
    try {
      setActionLoading(true);
      await apiCall('adjust_credits', { userId, amount, reason });
      showNotification('success', `Successfully ${amount > 0 ? 'added' : 'removed'} ${Math.abs(amount)} credits`);
      setModal(null);
      loadUsers();
      loadDashboardStats();
    } catch (e) {
      showNotification('error', 'Failed to adjust credits');
    } finally {
      setActionLoading(false);
    }
  };

  const handleChangePlan = async (userId: string, planType: string) => {
    try {
      setActionLoading(true);
      const result = await apiCall('change_user_plan', { targetUserId: userId, planType });
      showNotification('success', `Plan changed to ${planType}. Added ${result.creditsAdded} credits.`);
      setModal(null);
      loadUsers();
      loadDashboardStats();
    } catch (e: any) {
      showNotification('error', e.message || 'Failed to change plan');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelSubscription = async (userId: string) => {
    try {
      setActionLoading(true);
      await apiCall('cancel_subscription', { targetUserId: userId });
      showNotification('success', 'Subscription canceled');
      loadUsers();
      loadSubscriptions();
      loadDashboardStats();
    } catch (e) {
      showNotification('error', 'Failed to cancel subscription');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateUser = async (email: string, password: string, displayName: string, initialCredits: number) => {
    try {
      setActionLoading(true);
      await apiCall('create_user', { email, password, displayName, initialCredits });
      showNotification('success', `User ${email} created successfully`);
      setModal(null);
      loadUsers();
      loadDashboardStats();
    } catch (e: any) {
      showNotification('error', e.message || 'Failed to create user');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      setActionLoading(true);
      await apiCall('delete_user', { targetUserId: userId });
      showNotification('success', 'User deleted successfully');
      setModal(null);
      setSelectedUser(null);
      loadUsers();
      loadDashboardStats();
    } catch (e: any) {
      showNotification('error', e.message || 'Failed to delete user');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateUser = async (userId: string, email: string, displayName: string) => {
    try {
      setActionLoading(true);
      await apiCall('update_user', { targetUserId: userId, email, displayName });
      showNotification('success', 'User updated successfully');
      setModal(null);
      loadUsers();
    } catch (e: any) {
      showNotification('error', e.message || 'Failed to update user');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPassword = async (userId: string, newPassword: string) => {
    try {
      setActionLoading(true);
      await apiCall('reset_user_password', { targetUserId: userId, newPassword });
      showNotification('success', 'Password reset successfully');
      setModal(null);
    } catch (e: any) {
      showNotification('error', e.message || 'Failed to reset password');
    } finally {
      setActionLoading(false);
    }
  };

  const handleExport = async (dataType: string) => {
    try {
      setExporting(true);
      const data = await apiCall('export_data', { dataType });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dataType}-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
    } catch (e) {
      showNotification('error', 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const StatCard = ({ title, value, subtitle, icon: Icon, trend, color = 'primary' }: any) => (
    <div className="bg-white rounded-xl p-5 shadow-card border border-neutral-200">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-neutral-500 mb-1">{title}</p>
          <p className="text-2xl font-bold text-neutral-900">{value}</p>
          {subtitle && <p className="text-xs text-neutral-400 mt-1">{subtitle}</p>}
        </div>
        <div className={`w-10 h-10 rounded-lg bg-${color}-50 flex items-center justify-center`}>
          <Icon className={`w-5 h-5 text-${color}-500`} />
        </div>
      </div>
      {trend !== undefined && (
        <div className={`flex items-center gap-1 mt-3 text-sm ${parseFloat(trend) >= 0 ? 'text-success' : 'text-error'}`}>
          {parseFloat(trend) >= 0 ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
          <span>{Math.abs(parseFloat(trend))}% from last month</span>
        </div>
      )}
    </div>
  );

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
    { id: 'transactions', label: 'Transactions', icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-neutral-50 pt-16">
      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 animate-fade-in-up ${
          notification.type === 'success' ? 'bg-success text-white' : 'bg-error text-white'
        }`}>
          {notification.type === 'success' ? <Check className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          {notification.message}
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-neutral-200">
        <div className="max-w-[1400px] mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button onClick={onBack} className="p-2 hover:bg-neutral-100 rounded-lg">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary-500 rounded-lg flex items-center justify-center">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-neutral-900">Admin Dashboard</h1>
                  <p className="text-sm text-neutral-500">{user.email}</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button 
                onClick={() => { setSelectedUser(null); setModal('createUser'); }}
                className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 flex items-center gap-2 text-sm font-medium"
              >
                <UserPlus className="w-4 h-4" />
                Add User
              </button>
              <button 
                onClick={() => { loadDashboardStats(); if (activeTab !== 'overview') setPage(1); }}
                className="p-2 hover:bg-neutral-100 rounded-lg"
                title="Refresh"
              >
                <RefreshCw className="w-5 h-5 text-neutral-600" />
              </button>
              <button
                onClick={() => handleExport(activeTab === 'overview' ? 'users' : activeTab)}
                disabled={exporting}
                className="px-4 py-2 bg-neutral-100 text-neutral-700 rounded-lg hover:bg-neutral-200 flex items-center gap-2 text-sm"
              >
                <Download className="w-4 h-4" />
                Export
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id); setPage(1); }}
                className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors
                  ${activeTab === tab.id 
                    ? 'bg-primary-50 text-primary-600' 
                    : 'text-neutral-600 hover:bg-neutral-100'}`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-[1400px] mx-auto px-4 py-6">
        {loading && !stats ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="w-8 h-8 text-primary-500 animate-spin" />
          </div>
        ) : (
          <>
            {/* Overview Tab */}
            {activeTab === 'overview' && stats && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard title="Total Users" value={stats.overview.totalUsers} icon={Users} trend={stats.overview.userGrowthRate} />
                  <StatCard title="Active Subscriptions" value={stats.overview.activeSubscriptions} icon={CreditCard} color="success" />
                  <StatCard title="Monthly Revenue" value={`$${stats.overview.mrr}`} icon={DollarSign} color="warning" />
                  <StatCard title="Total Analyses" value={stats.overview.totalAnalyses} icon={Activity} color="primary" />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard title="New Users (This Month)" value={stats.users.newThisMonth} subtitle={`${stats.users.newLastMonth} last month`} icon={TrendingUp} />
                  <StatCard title="Credits Issued" value={stats.credits.totalIssued} subtitle={`${stats.credits.avgPerUser} avg/user`} icon={Zap} />
                  <StatCard title="Credits Used" value={stats.credits.totalUsed} subtitle={`${stats.credits.totalAvailable} available`} icon={Activity} />
                  <StatCard title="Churn Rate" value={`${stats.overview.churnRate}%`} icon={TrendingDown} color="error" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white rounded-xl p-6 shadow-card border border-neutral-200">
                    <h3 className="font-semibold text-neutral-900 mb-4">Plan Distribution</h3>
                    <div className="space-y-3">
                      {Object.entries(stats.subscriptions.planDistribution).map(([plan, count]) => (
                        <div key={plan} className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`w-3 h-3 rounded-full ${
                              plan === 'pro' ? 'bg-primary-500' : 
                              plan === 'starter' ? 'bg-success' : 'bg-neutral-400'
                            }`} />
                            <span className="text-sm capitalize">{plan}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-32 h-2 bg-neutral-100 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full ${
                                  plan === 'pro' ? 'bg-primary-500' : 
                                  plan === 'starter' ? 'bg-success' : 'bg-neutral-400'
                                }`}
                                style={{ width: `${stats.overview.activeSubscriptions > 0 ? (count / stats.overview.activeSubscriptions) * 100 : 0}%` }}
                              />
                            </div>
                            <span className="text-sm font-medium w-8">{count}</span>
                          </div>
                        </div>
                      ))}
                      {stats.overview.activeSubscriptions === 0 && (
                        <p className="text-sm text-neutral-500 text-center py-4">No active subscriptions yet</p>
                      )}
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-6 shadow-card border border-neutral-200">
                    <h3 className="font-semibold text-neutral-900 mb-4">Recent Transactions</h3>
                    <div className="space-y-3 max-h-64 overflow-y-auto">
                      {(stats.recentTransactions || []).map((t: any, i: number) => (
                        <div key={i} className="flex items-center justify-between py-2 border-b border-neutral-100 last:border-0">
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                              t.amount > 0 ? 'bg-success/10' : 'bg-error/10'
                            }`}>
                              {t.amount > 0 ? <Plus className="w-4 h-4 text-success" /> : <Minus className="w-4 h-4 text-error" />}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-neutral-900">{t.type}</p>
                              <p className="text-xs text-neutral-500">{new Date(t.created_at).toLocaleDateString()}</p>
                            </div>
                          </div>
                          <span className={`font-medium ${t.amount > 0 ? 'text-success' : 'text-error'}`}>
                            {t.amount > 0 ? '+' : ''}{t.amount}
                          </span>
                        </div>
                      ))}
                      {stats.recentTransactions.length === 0 && (
                        <p className="text-sm text-neutral-500 text-center py-4">No transactions yet</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl p-6 shadow-card border border-neutral-200">
                  <h3 className="font-semibold text-neutral-900 mb-4">Recent Signups</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-neutral-200">
                          <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Email</th>
                          <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Name</th>
                          <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(stats.users?.recentSignups || []).map((u: any) => (
                          <tr key={u.id} className="border-b border-neutral-100 hover:bg-neutral-50">
                            <td className="py-3 px-4 text-sm">{u.email}</td>
                            <td className="py-3 px-4 text-sm text-neutral-600">{u.display_name || '-'}</td>
                            <td className="py-3 px-4 text-sm text-neutral-500">{new Date(u.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Users Tab */}
            {activeTab === 'users' && (
              <div className="space-y-4">
                <div className="flex gap-4">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                      placeholder="Search by email or name..."
                      className="w-full pl-10 pr-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-card border border-neutral-200 overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-neutral-50">
                      <tr>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">User</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Plan</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Credits</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Lifetime</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Joined</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {(users || []).map((u) => (
                        <tr key={u.id} className="hover:bg-neutral-50">
                          <td className="py-3 px-4">
                            <div>
                              <p className="text-sm font-medium text-neutral-900">{u.email}</p>
                              <p className="text-xs text-neutral-500">{u.display_name || '-'}</p>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                              u.n8n_subscriptions?.[0]?.status === 'active' 
                                ? 'bg-success/10 text-success' 
                                : 'bg-neutral-100 text-neutral-600'
                            }`}>
                              {u.n8n_subscriptions?.[0]?.n8n_plans?.plan_type || 'Free'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-primary-600">{u.credit_balances?.[0]?.balance || 0}</span>
                          </td>
                          <td className="py-3 px-4 text-sm text-neutral-500">
                            {u.credit_balances?.[0]?.lifetime_credits || 0}
                          </td>
                          <td className="py-3 px-4 text-sm text-neutral-500">
                            {new Date(u.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-1">
                              <button
                                onClick={() => { setSelectedUser(u); loadUserDetails(u.id); setModal('userDetails'); }}
                                className="p-1.5 hover:bg-neutral-100 rounded text-neutral-600"
                                title="View Details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setSelectedUser(u); setModal('adjust'); }}
                                className="p-1.5 hover:bg-primary-50 rounded text-primary-600"
                                title="Adjust Credits"
                              >
                                <Zap className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setSelectedUser(u); setModal('changePlan'); }}
                                className="p-1.5 hover:bg-success/10 rounded text-success"
                                title="Change Plan"
                              >
                                <Crown className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setSelectedUser(u); setModal('editUser'); }}
                                className="p-1.5 hover:bg-neutral-100 rounded text-neutral-600"
                                title="Edit User"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setSelectedUser(u); setModal('resetPassword'); }}
                                className="p-1.5 hover:bg-warning/10 rounded text-warning-600"
                                title="Reset Password"
                              >
                                <Key className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setSelectedUser(u); setModal('deleteUser'); }}
                                className="p-1.5 hover:bg-error/10 rounded text-error"
                                title="Delete User"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {users.length === 0 && (
                    <div className="p-8 text-center text-neutral-500">No users found</div>
                  )}
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {Math.min((page - 1) * limit + 1, total)} to {Math.min(page * limit, total)} of {total}
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setPage(p => p + 1)}
                      disabled={page * limit >= total}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Subscriptions Tab */}
            {activeTab === 'subscriptions' && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl shadow-card border border-neutral-200 overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-neutral-50">
                      <tr>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Subscription ID</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Plan</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Status</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Price</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Created</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {(subscriptions || []).map((s) => (
                        <tr key={s.id} className="hover:bg-neutral-50">
                          <td className="py-3 px-4 text-sm font-mono text-neutral-600">
                            {s.stripe_subscription_id?.slice(0, 20)}...
                          </td>
                          <td className="py-3 px-4">
                            <span className="capitalize">{s.n8n_plans?.plan_type || '-'}</span>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                              s.status === 'active' ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                            }`}>
                              {s.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-sm">
                            ${((s.n8n_plans?.price || 0) / 100).toFixed(2)}/mo
                          </td>
                          <td className="py-3 px-4 text-sm text-neutral-500">
                            {new Date(s.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            {s.status === 'active' && (
                              <button
                                onClick={() => handleCancelSubscription(s.user_id)}
                                className="px-3 py-1 bg-error/10 text-error text-xs font-medium rounded hover:bg-error/20"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {subscriptions.length === 0 && (
                    <div className="p-8 text-center text-neutral-500">No subscriptions found</div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {Math.min((page - 1) * limit + 1, total)} to {Math.min(page * limit, total)} of {total}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button onClick={() => setPage(p => p + 1)} disabled={page * limit >= total}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50">
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Transactions Tab */}
            {activeTab === 'transactions' && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl shadow-card border border-neutral-200 overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-neutral-50">
                      <tr>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Type</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Amount</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Description</th>
                        <th className="text-left text-xs font-medium text-neutral-500 uppercase py-3 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {(transactions || []).map((t) => (
                        <tr key={t.id} className="hover:bg-neutral-50">
                          <td className="py-3 px-4">
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                              t.type === 'subscription' ? 'bg-primary-50 text-primary-600' :
                              t.type === 'bonus' ? 'bg-success/10 text-success' :
                              t.type === 'usage' ? 'bg-warning/10 text-warning-600' :
                              'bg-neutral-100 text-neutral-600'
                            }`}>
                              {t.type}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`font-medium ${t.amount > 0 ? 'text-success' : 'text-error'}`}>
                              {t.amount > 0 ? '+' : ''}{t.amount}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-sm text-neutral-600 max-w-md truncate">
                            {t.description || '-'}
                          </td>
                          <td className="py-3 px-4 text-sm text-neutral-500">
                            {new Date(t.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {transactions.length === 0 && (
                    <div className="p-8 text-center text-neutral-500">No transactions found</div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {Math.min((page - 1) * limit + 1, total)} to {Math.min(page * limit, total)} of {total}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button onClick={() => setPage(p => p + 1)} disabled={page * limit >= total}
                      className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 disabled:opacity-50">
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ========== MODALS ========== */}

      {/* Adjust Credits Modal */}
      {modal === 'adjust' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Adjust Credits</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-2">User: {selectedUser.email}</p>
            <p className="text-sm text-neutral-500 mb-4">
              Current Balance: <span className="font-medium text-primary-600">{selectedUser.credit_balances?.[0]?.balance || 0}</span>
            </p>
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const amount = parseInt((form.elements.namedItem('amount') as HTMLInputElement).value);
              const reason = (form.elements.namedItem('reason') as HTMLInputElement).value;
              handleAdjustCredits(selectedUser.id, amount, reason);
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Amount (+ to add, - to remove)</label>
                  <input name="amount" type="number" defaultValue="5" className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Reason</label>
                  <input name="reason" type="text" placeholder="e.g., Support compensation" className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setModal(null)} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
                <button type="submit" disabled={actionLoading} className="flex-1 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 disabled:opacity-50">
                  {actionLoading ? 'Applying...' : 'Apply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Plan Modal */}
      {modal === 'changePlan' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Change Plan</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-2">User: {selectedUser.email}</p>
            <p className="text-sm text-neutral-500 mb-4">
              Current Plan: <span className="font-medium">{selectedUser.n8n_subscriptions?.[0]?.n8n_plans?.plan_type || 'Free'}</span>
            </p>
            <div className="space-y-2">
              {plans.filter(p => p.plan_type !== 'topup').map(plan => (
                <button
                  key={plan.id}
                  onClick={() => handleChangePlan(selectedUser.id, plan.plan_type)}
                  disabled={actionLoading}
                  className="w-full p-4 border border-neutral-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 text-left transition-all disabled:opacity-50"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-neutral-900 capitalize">{plan.plan_type}</p>
                      <p className="text-sm text-neutral-500">{plan.credits} credits/month</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-neutral-900">${(plan.price / 100).toFixed(0)}/mo</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
            <button onClick={() => setModal(null)} className="w-full mt-4 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {modal === 'createUser' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Create New User</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const email = (form.elements.namedItem('email') as HTMLInputElement).value;
              const password = (form.elements.namedItem('password') as HTMLInputElement).value;
              const displayName = (form.elements.namedItem('displayName') as HTMLInputElement).value;
              const initialCredits = parseInt((form.elements.namedItem('initialCredits') as HTMLInputElement).value);
              handleCreateUser(email, password, displayName, initialCredits);
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Email *</label>
                  <input name="email" type="email" required className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Password *</label>
                  <input name="password" type="password" required minLength={6} className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Display Name</label>
                  <input name="displayName" type="text" className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Initial Credits</label>
                  <input name="initialCredits" type="number" defaultValue="1" min="0" className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setModal(null)} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
                <button type="submit" disabled={actionLoading} className="flex-1 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 disabled:opacity-50">
                  {actionLoading ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Modal */}
      {modal === 'deleteUser' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full bg-error/10 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-error" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-neutral-900">Delete User</h3>
                <p className="text-sm text-neutral-500">This action cannot be undone</p>
              </div>
            </div>
            <div className="bg-error/5 border border-error/20 rounded-lg p-4 mb-4">
              <p className="text-sm text-error">You are about to permanently delete:</p>
              <p className="font-medium text-neutral-900 mt-1">{selectedUser.email}</p>
              <p className="text-xs text-neutral-500 mt-2">All user data, subscriptions, credits, and analyses will be permanently removed.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setModal(null)} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
              <button onClick={() => handleDeleteUser(selectedUser.id)} disabled={actionLoading} className="flex-1 py-2 bg-error text-white font-medium rounded-lg hover:bg-error/90 disabled:opacity-50">
                {actionLoading ? 'Deleting...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {modal === 'editUser' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Edit User</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const email = (form.elements.namedItem('email') as HTMLInputElement).value;
              const displayName = (form.elements.namedItem('displayName') as HTMLInputElement).value;
              handleUpdateUser(selectedUser.id, email, displayName);
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Email</label>
                  <input name="email" type="email" defaultValue={selectedUser.email} className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Display Name</label>
                  <input name="displayName" type="text" defaultValue={selectedUser.display_name || ''} className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setModal(null)} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
                <button type="submit" disabled={actionLoading} className="flex-1 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 disabled:opacity-50">
                  {actionLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {modal === 'resetPassword' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Reset Password</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-4">User: {selectedUser.email}</p>
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const newPassword = (form.elements.namedItem('newPassword') as HTMLInputElement).value;
              handleResetPassword(selectedUser.id, newPassword);
            }}>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">New Password</label>
                <input name="newPassword" type="password" required minLength={6} placeholder="Minimum 6 characters" className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none" />
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setModal(null)} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">Cancel</button>
                <button type="submit" disabled={actionLoading} className="flex-1 py-2 bg-warning text-white font-medium rounded-lg hover:bg-warning/90 disabled:opacity-50">
                  {actionLoading ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Details Modal */}
      {modal === 'userDetails' && selectedUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 w-full max-w-2xl animate-fade-in-up my-8">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center">
                  <UserIcon className="w-6 h-6 text-primary-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-neutral-900">{selectedUser.email}</h3>
                  <p className="text-sm text-neutral-500">{selectedUser.display_name || 'No display name'}</p>
                </div>
              </div>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            {actionLoading ? (
              <div className="flex items-center justify-center py-12">
                <RefreshCw className="w-8 h-8 text-primary-500 animate-spin" />
              </div>
            ) : userDetails && (
              <div className="space-y-6">
                {/* Stats Grid */}
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-primary-50 rounded-lg p-4 text-center">
                    <p className="text-2xl font-bold text-primary-600">{userDetails.credits?.balance || 0}</p>
                    <p className="text-xs text-primary-700">Current Balance</p>
                  </div>
                  <div className="bg-neutral-50 rounded-lg p-4 text-center">
                    <p className="text-2xl font-bold text-neutral-600">{userDetails.credits?.lifetime_credits || 0}</p>
                    <p className="text-xs text-neutral-500">Lifetime Credits</p>
                  </div>
                  <div className="bg-neutral-50 rounded-lg p-4 text-center">
                    <p className="text-2xl font-bold text-neutral-600">{userDetails.analyses?.length || 0}</p>
                    <p className="text-xs text-neutral-500">Analyses</p>
                  </div>
                </div>

                {/* Subscription */}
                <div className="border border-neutral-200 rounded-lg p-4">
                  <h4 className="font-medium text-neutral-900 mb-2">Subscription</h4>
                  {userDetails.subscription ? (
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="px-2 py-1 bg-success/10 text-success text-sm font-medium rounded-full capitalize">
                          {userDetails.subscription.n8n_plans?.plan_type}
                        </span>
                        <span className="text-sm text-neutral-500 ml-2">Active</span>
                      </div>
                      <button onClick={() => handleCancelSubscription(selectedUser.id)} className="px-3 py-1 bg-error/10 text-error text-xs font-medium rounded hover:bg-error/20">
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-500">No active subscription</p>
                  )}
                </div>

                {/* Recent Transactions */}
                <div className="border border-neutral-200 rounded-lg p-4">
                  <h4 className="font-medium text-neutral-900 mb-2">Recent Transactions</h4>
                  <div className="max-h-40 overflow-y-auto space-y-2">
                    {userDetails.transactions?.slice(0, 10).map((t: any) => (
                      <div key={t.id} className="flex items-center justify-between text-sm py-1 border-b border-neutral-100 last:border-0">
                        <div className="flex items-center gap-2">
                          <span className={`px-1.5 py-0.5 text-xs rounded ${
                            t.type === 'bonus' ? 'bg-success/10 text-success' :
                            t.type === 'usage' ? 'bg-warning/10 text-warning-600' :
                            'bg-neutral-100 text-neutral-600'
                          }`}>{t.type}</span>
                          <span className="text-neutral-600 truncate max-w-[200px]">{t.description || '-'}</span>
                        </div>
                        <span className={t.amount > 0 ? 'text-success' : 'text-error'}>
                          {t.amount > 0 ? '+' : ''}{t.amount}
                        </span>
                      </div>
                    ))}
                    {!userDetails.transactions?.length && (
                      <p className="text-sm text-neutral-500">No transactions</p>
                    )}
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex gap-2 pt-2">
                  <button onClick={() => setModal('adjust')} className="flex-1 py-2 bg-primary-50 text-primary-600 font-medium rounded-lg hover:bg-primary-100 flex items-center justify-center gap-2">
                    <Zap className="w-4 h-4" /> Adjust Credits
                  </button>
                  <button onClick={() => setModal('changePlan')} className="flex-1 py-2 bg-success/10 text-success font-medium rounded-lg hover:bg-success/20 flex items-center justify-center gap-2">
                    <Crown className="w-4 h-4" /> Change Plan
                  </button>
                  <button onClick={() => setModal('editUser')} className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200 flex items-center justify-center gap-2">
                    <Edit2 className="w-4 h-4" /> Edit
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
