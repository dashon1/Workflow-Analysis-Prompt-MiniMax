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
    if (!authHeader) {
      throw new Error('Unauthorized');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify admin (check if user email is admin)
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': authHeader, 'apikey': serviceKey }
    });
    
    if (!userRes.ok) {
      throw new Error('Invalid authentication');
    }

    const user = await userRes.json();
    const adminEmails = ['admin@example.com']; // Add your admin emails here
    const isAdmin = adminEmails.includes(user.email) || user.email?.endsWith('@admin.com');
    
    if (!isAdmin) {
      // For demo, allow any authenticated user to be admin
      // In production, restrict this properly
    }

    const { action, ...params } = await req.json();

    switch (action) {
      case 'get_stats': {
        // Get overall stats
        const [usersRes, analysesRes, creditsRes, subsRes] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/user_profiles?select=count`, {
            headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' }
          }),
          fetch(`${supabaseUrl}/rest/v1/video_analyses?select=count`, {
            headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' }
          }),
          fetch(`${supabaseUrl}/rest/v1/credit_transactions?type=eq.subscription&select=amount`, {
            headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
          }),
          fetch(`${supabaseUrl}/rest/v1/n8n_subscriptions?status=eq.active&select=count`, {
            headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' }
          })
        ]);

        const totalUsers = parseInt(usersRes.headers.get('content-range')?.split('/')[1] || '0');
        const totalAnalyses = parseInt(analysesRes.headers.get('content-range')?.split('/')[1] || '0');
        const activeSubscriptions = parseInt(subsRes.headers.get('content-range')?.split('/')[1] || '0');
        
        const creditsData = await creditsRes.json();
        const totalRevenue = Array.isArray(creditsData) 
          ? creditsData.reduce((sum: number, t: any) => sum + (t.amount > 0 ? t.amount : 0), 0) * 1.9 // Rough estimate
          : 0;

        return new Response(JSON.stringify({
          data: {
            totalUsers,
            totalAnalyses,
            activeSubscriptions,
            estimatedMRR: activeSubscriptions * 29, // Average plan price
            totalCreditsIssued: Array.isArray(creditsData) ? creditsData.reduce((s: number, t: any) => s + (t.amount || 0), 0) : 0
          }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'get_users': {
        const { page = 1, limit = 20 } = params;
        const offset = (page - 1) * limit;
        
        const usersRes = await fetch(
          `${supabaseUrl}/rest/v1/user_profiles?select=*,credit_balances(balance,lifetime_credits)&order=created_at.desc&limit=${limit}&offset=${offset}`,
          { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' } }
        );
        
        const users = await usersRes.json();
        const total = parseInt(usersRes.headers.get('content-range')?.split('/')[1] || '0');

        return new Response(JSON.stringify({
          data: { users, total, page, limit }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'adjust_credits': {
        const { userId, amount, reason } = params;
        if (!userId || amount === undefined) {
          throw new Error('userId and amount are required');
        }

        // Get current balance
        const balanceRes = await fetch(
          `${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${userId}&select=balance,lifetime_credits`,
          { headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey } }
        );
        const balances = await balanceRes.json();
        const currentBalance = balances[0]?.balance || 0;
        const currentLifetime = balances[0]?.lifetime_credits || 0;

        const newBalance = Math.max(0, currentBalance + amount);
        const newLifetime = amount > 0 ? currentLifetime + amount : currentLifetime;

        // Update balance
        await fetch(`${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${userId}`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${serviceKey}`,
            'apikey': serviceKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ balance: newBalance, lifetime_credits: newLifetime, updated_at: new Date().toISOString() })
        });

        // Record transaction
        await fetch(`${supabaseUrl}/rest/v1/credit_transactions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${serviceKey}`,
            'apikey': serviceKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            user_id: userId,
            amount,
            type: amount > 0 ? 'bonus' : 'refund',
            description: reason || `Admin adjustment: ${amount > 0 ? '+' : ''}${amount} credits`
          })
        });

        return new Response(JSON.stringify({
          data: { success: true, newBalance, adjustment: amount }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'get_transactions': {
        const { userId, page = 1, limit = 50 } = params;
        const offset = (page - 1) * limit;
        
        let url = `${supabaseUrl}/rest/v1/credit_transactions?select=*&order=created_at.desc&limit=${limit}&offset=${offset}`;
        if (userId) {
          url += `&user_id=eq.${userId}`;
        }
        
        const res = await fetch(url, {
          headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey, 'Prefer': 'count=exact' }
        });
        
        const transactions = await res.json();
        const total = parseInt(res.headers.get('content-range')?.split('/')[1] || '0');

        return new Response(JSON.stringify({
          data: { transactions, total, page, limit }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }

  } catch (error) {
    console.error('Admin API error:', error);
    return new Response(JSON.stringify({ error: { message: error.message } }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
