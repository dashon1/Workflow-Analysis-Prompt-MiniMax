import { useState, useEffect } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { 
  Shield, Users, CreditCard, BarChart3, TrendingUp, TrendingDown, Zap, 
  Search, Download, RefreshCw, ChevronLeft, ChevronRight, Eye, Plus, Minus,
  X, DollarSign, Activity, Clock, ArrowUpRight, ArrowDownRight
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

interface Props {
  user: User;
  onBack: () => void;
}

type Tab = 'overview' | 'users' | 'subscriptions' | 'transactions';

export default function AdminDashboard({ user, onBack }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [adjustModal, setAdjustModal] = useState<{ user: AdminUser; show: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);

  const limit = 15;

  useEffect(() => {
    loadDashboardStats();
  }, []);

  useEffect(() => {
    if (activeTab === 'users') loadUsers();
    else if (activeTab === 'subscriptions') loadSubscriptions();
    else if (activeTab === 'transactions') loadTransactions();
  }, [activeTab, page, search]);

  const apiCall = async (action: string, params: any = {}) => {
    const { data, error } = await supabase.functions.invoke('admin-api', {
      body: { action, ...params }
    });
    if (error) throw error;
    return data?.data;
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

  const handleAdjustCredits = async (userId: string, amount: number, reason: string) => {
    try {
      await apiCall('adjust_credits', { userId, amount, reason });
      setAdjustModal(null);
      loadUsers();
      loadDashboardStats();
    } catch (e) {
      alert('Failed to adjust credits');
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
      alert('Export failed');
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
                {/* Main Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard title="Total Users" value={stats.overview.totalUsers} icon={Users} trend={stats.overview.userGrowthRate} />
                  <StatCard title="Active Subscriptions" value={stats.overview.activeSubscriptions} icon={CreditCard} color="success" />
                  <StatCard title="Monthly Revenue" value={`$${stats.overview.mrr}`} icon={DollarSign} color="warning" />
                  <StatCard title="Total Analyses" value={stats.overview.totalAnalyses} icon={Activity} color="primary" />
                </div>

                {/* Secondary Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard title="New Users (This Month)" value={stats.users.newThisMonth} subtitle={`${stats.users.newLastMonth} last month`} icon={TrendingUp} />
                  <StatCard title="Credits Issued" value={stats.credits.totalIssued} subtitle={`${stats.credits.avgPerUser} avg/user`} icon={Zap} />
                  <StatCard title="Credits Used" value={stats.credits.totalUsed} subtitle={`${stats.credits.totalAvailable} available`} icon={Activity} />
                  <StatCard title="Churn Rate" value={`${stats.overview.churnRate}%`} icon={TrendingDown} color="error" />
                </div>

                {/* Charts Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Plan Distribution */}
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
                                style={{ width: `${(count / stats.overview.activeSubscriptions) * 100}%` }}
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

                  {/* Recent Activity */}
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

                {/* Recent Signups */}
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
                {/* Search */}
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

                {/* Users Table */}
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
                            <div className="flex gap-2">
                              <button
                                onClick={() => setAdjustModal({ user: u, show: true })}
                                className="px-3 py-1 bg-primary-50 text-primary-600 text-xs font-medium rounded hover:bg-primary-100"
                              >
                                Adjust
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total}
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {subscriptions.length === 0 && (
                    <div className="p-8 text-center text-neutral-500">No subscriptions found</div>
                  )}
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total}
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
                          <td className="py-3 px-4 text-sm text-neutral-600">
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

                {/* Pagination */}
                <div className="flex items-center justify-between">
                  <p className="text-sm text-neutral-500">
                    Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total}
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

      {/* Credit Adjustment Modal */}
      {adjustModal?.show && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-neutral-900">Adjust Credits</h3>
              <button onClick={() => setAdjustModal(null)} className="p-2 hover:bg-neutral-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-4">User: {adjustModal.user.email}</p>
            <p className="text-sm text-neutral-500 mb-4">
              Current Balance: <span className="font-medium text-primary-600">{adjustModal.user.credit_balances?.[0]?.balance || 0}</span>
            </p>
            <form onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const amount = parseInt((form.elements.namedItem('amount') as HTMLInputElement).value);
              const reason = (form.elements.namedItem('reason') as HTMLInputElement).value;
              handleAdjustCredits(adjustModal.user.id, amount, reason);
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Amount (+ to add, - to remove)</label>
                  <input
                    name="amount"
                    type="number"
                    defaultValue="5"
                    className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Reason</label>
                  <input
                    name="reason"
                    type="text"
                    placeholder="e.g., Support compensation"
                    className="w-full px-4 py-2 border border-neutral-200 rounded-lg focus:border-primary-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setAdjustModal(null)}
                  className="flex-1 py-2 bg-neutral-100 text-neutral-700 font-medium rounded-lg hover:bg-neutral-200">
                  Cancel
                </button>
                <button type="submit"
                  className="flex-1 py-2 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600">
                  Apply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
