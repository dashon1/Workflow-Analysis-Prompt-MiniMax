Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Unauthorized');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify user authentication
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': authHeader, 'apikey': serviceKey }
    });
    if (!userRes.ok) throw new Error('Invalid authentication');

    const user = await userRes.json();
    const userId = user.id;

    // Check admin role in admin_roles table (proper RBAC)
    const adminCheckRes = await fetch(
      `${supabaseUrl}/rest/v1/admin_roles?user_id=eq.${userId}&select=role`,
      { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }
    );
    
    const adminRoles = await adminCheckRes.json();
    const isAdmin = Array.isArray(adminRoles) && adminRoles.length > 0;

    if (!isAdmin) {
      return new Response(JSON.stringify({ 
        error: { 
          code: 'FORBIDDEN',
          message: 'Admin access required. Contact system administrator for access.' 
        } 
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { action, ...params } = await req.json();

    switch (action) {
      case 'get_dashboard_stats': {
        const [usersRes, analysesRes, creditsRes, subsRes, transRes, recentUsersRes] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/user_profiles?select=id,created_at`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }),
          fetch(`${supabaseUrl}/rest/v1/video_analyses?select=id,created_at`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }),
          fetch(`${supabaseUrl}/rest/v1/credit_balances?select=user_id,balance,lifetime_credits`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }),
          fetch(`${supabaseUrl}/rest/v1/n8n_subscriptions?select=*,n8n_plans(plan_type,price)`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }),
          fetch(`${supabaseUrl}/rest/v1/credit_transactions?select=*&order=created_at.desc&limit=100`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }),
          fetch(`${supabaseUrl}/rest/v1/user_profiles?select=*&order=created_at.desc&limit=7`, { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } })
        ]);

        const users = await usersRes.json();
        const analyses = await analysesRes.json();
        const credits = await creditsRes.json();
        const subscriptions = await subsRes.json();
        const transactions = await transRes.json();
        const recentUsers = await recentUsersRes.json();

        const now = new Date();
        const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        const activeSubscriptions = subscriptions.filter((s: any) => s.status === 'active');
        const canceledSubscriptions = subscriptions.filter((s: any) => s.status === 'canceled');
        
        const mrr = activeSubscriptions.reduce((sum: number, s: any) => {
          const price = s.n8n_plans?.price || 0;
          return sum + price / 100;
        }, 0);

        const planDistribution: Record<string, number> = {};
        activeSubscriptions.forEach((s: any) => {
          const planType = s.n8n_plans?.plan_type || 'unknown';
          planDistribution[planType] = (planDistribution[planType] || 0) + 1;
        });

        const totalCreditsIssued = credits.reduce((s: number, c: any) => s + (c.lifetime_credits || 0), 0);
        const totalCreditsAvailable = credits.reduce((s: number, c: any) => s + (c.balance || 0), 0);
        const totalCreditsUsed = totalCreditsIssued - totalCreditsAvailable;

        const newUsersThisMonth = users.filter((u: any) => new Date(u.created_at) >= thisMonth).length;
        const newUsersLastMonth = users.filter((u: any) => {
          const d = new Date(u.created_at);
          return d >= lastMonth && d < thisMonth;
        }).length;

        const analysesThisMonth = analyses.filter((a: any) => new Date(a.created_at) >= thisMonth).length;
        const analysesLast7Days = analyses.filter((a: any) => new Date(a.created_at) >= last7Days).length;

        const transactionsByType: Record<string, { count: number; amount: number }> = {};
        transactions.forEach((t: any) => {
          if (!transactionsByType[t.type]) transactionsByType[t.type] = { count: 0, amount: 0 };
          transactionsByType[t.type].count++;
          transactionsByType[t.type].amount += t.amount || 0;
        });

        const userGrowthRate = newUsersLastMonth > 0 
          ? ((newUsersThisMonth - newUsersLastMonth) / newUsersLastMonth * 100).toFixed(1) 
          : newUsersThisMonth > 0 ? '100' : '0';

        const churnRate = subscriptions.length > 0 
          ? (canceledSubscriptions.length / subscriptions.length * 100).toFixed(1) 
          : '0';

        return new Response(JSON.stringify({
          data: {
            overview: {
              totalUsers: users.length,
              totalAnalyses: analyses.length,
              activeSubscriptions: activeSubscriptions.length,
              mrr: mrr.toFixed(2),
              churnRate,
              userGrowthRate
            },
            users: {
              total: users.length,
              newThisMonth: newUsersThisMonth,
              newLastMonth: newUsersLastMonth,
              recentSignups: recentUsers.slice(0, 5)
            },
            subscriptions: {
              active: activeSubscriptions.length,
              canceled: canceledSubscriptions.length,
              planDistribution
            },
            credits: {
              totalIssued: totalCreditsIssued,
              totalAvailable: totalCreditsAvailable,
              totalUsed: totalCreditsUsed,
              avgPerUser: users.length > 0 ? (totalCreditsIssued / users.length).toFixed(1) : 0
            },
            analyses: {
              total: analyses.length,
              thisMonth: analysesThisMonth,
              last7Days: analysesLast7Days,
              avgPerUser: users.length > 0 ? (analyses.length / users.length).toFixed(1) : 0
            },
            transactions: transactionsByType,
            recentTransactions: transactions.slice(0, 10)
          }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'get_users': {
        const { page = 1, limit = 20, search = '' } = params;
        const offset = (page - 1) * limit;
        
        let url = `${supabaseUrl}/rest/v1/user_profiles?select=*,credit_balances(balance,lifetime_credits),n8n_subscriptions(status,n8n_plans(plan_type))&order=created_at.desc&limit=${limit}&offset=${offset}`;
        if (search) {
          url += `&or=(email.ilike.*${search}*,display_name.ilike.*${search}*)`;
        }
        
        const res = await fetch(url, { 
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' } 
        });
        
        const users = await res.json();
        const total = parseInt(res.headers.get('content-range')?.split('/')[1] || '0');

        return new Response(JSON.stringify({
          data: { users, total, page, limit }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'adjust_credits': {
        const { userId: targetUserId, amount, reason } = params;
        if (!targetUserId || amount === undefined) throw new Error('userId and amount required');

        const balanceRes = await fetch(
          `${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${targetUserId}&select=balance,lifetime_credits`,
          { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }
        );
        const balances = await balanceRes.json();
        const currentBalance = balances[0]?.balance || 0;
        const currentLifetime = balances[0]?.lifetime_credits || 0;

        const newBalance = Math.max(0, currentBalance + amount);
        const newLifetime = amount > 0 ? currentLifetime + amount : currentLifetime;

        await fetch(`${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${targetUserId}`, {
          method: 'PATCH',
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ balance: newBalance, lifetime_credits: newLifetime, updated_at: new Date().toISOString() })
        });

        // Log admin action with admin user ID
        await fetch(`${supabaseUrl}/rest/v1/credit_transactions`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: targetUserId,
            amount,
            type: amount > 0 ? 'bonus' : 'adjustment',
            description: `Admin (${user.email}): ${reason || `${amount > 0 ? '+' : ''}${amount} credits`}`
          })
        });

        return new Response(JSON.stringify({
          data: { success: true, newBalance, adjustment: amount }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'get_subscriptions': {
        const { status, page = 1, limit = 20 } = params;
        const offset = (page - 1) * limit;
        
        let url = `${supabaseUrl}/rest/v1/n8n_subscriptions?select=*,n8n_plans(*)&order=created_at.desc&limit=${limit}&offset=${offset}`;
        if (status) url += `&status=eq.${status}`;
        
        const res = await fetch(url, { 
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' } 
        });
        const subscriptions = await res.json();
        const total = parseInt(res.headers.get('content-range')?.split('/')[1] || '0');

        return new Response(JSON.stringify({
          data: { subscriptions, total, page, limit }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'get_transactions': {
        const { userId: filterUserId, type, page = 1, limit = 50 } = params;
        const offset = (page - 1) * limit;
        
        let url = `${supabaseUrl}/rest/v1/credit_transactions?select=*&order=created_at.desc&limit=${limit}&offset=${offset}`;
        if (filterUserId) url += `&user_id=eq.${filterUserId}`;
        if (type) url += `&type=eq.${type}`;
        
        const res = await fetch(url, {
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' }
        });
        const transactions = await res.json();
        const total = parseInt(res.headers.get('content-range')?.split('/')[1] || '0');

        return new Response(JSON.stringify({
          data: { transactions, total, page, limit }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'export_data': {
        const { dataType } = params;
        let data: any[] = [];
        
        switch (dataType) {
          case 'users':
            const usersRes = await fetch(`${supabaseUrl}/rest/v1/user_profiles?select=*,credit_balances(balance,lifetime_credits)`, {
              headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
            });
            data = await usersRes.json();
            break;
          case 'transactions':
            const transRes = await fetch(`${supabaseUrl}/rest/v1/credit_transactions?select=*&order=created_at.desc&limit=1000`, {
              headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
            });
            data = await transRes.json();
            break;
          case 'subscriptions':
            const subsRes = await fetch(`${supabaseUrl}/rest/v1/n8n_subscriptions?select=*,n8n_plans(plan_type,price)`, {
              headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
            });
            data = await subsRes.json();
            break;
        }

        return new Response(JSON.stringify({ data }), { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
      }

      // Admin management actions
      case 'add_admin': {
        const { targetUserId } = params;
        if (!targetUserId) throw new Error('targetUserId required');

        await fetch(`${supabaseUrl}/rest/v1/admin_roles`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: targetUserId,
            role: 'admin',
            created_by: userId
          })
        });

        return new Response(JSON.stringify({
          data: { success: true, message: 'Admin role granted' }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'remove_admin': {
        const { targetUserId } = params;
        if (!targetUserId) throw new Error('targetUserId required');
        if (targetUserId === userId) throw new Error('Cannot remove your own admin role');

        await fetch(`${supabaseUrl}/rest/v1/admin_roles?user_id=eq.${targetUserId}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
        });

        return new Response(JSON.stringify({
          data: { success: true, message: 'Admin role removed' }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'list_admins': {
        const adminsRes = await fetch(
          `${supabaseUrl}/rest/v1/admin_roles?select=*,user_profiles:user_id(email,display_name)`,
          { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }
        );
        const admins = await adminsRes.json();

        return new Response(JSON.stringify({
          data: { admins }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }

  } catch (error: any) {
    console.error('Admin API error:', error);
    return new Response(JSON.stringify({ error: { message: error.message } }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
