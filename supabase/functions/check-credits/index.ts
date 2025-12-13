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
      return new Response(JSON.stringify({ data: { hasCredits: true, balance: 1, isGuest: true } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Get user from token
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': authHeader, 'apikey': serviceKey }
    });
    
    if (!userRes.ok) {
      return new Response(JSON.stringify({ data: { hasCredits: true, balance: 1, isGuest: true } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const user = await userRes.json();

    // Get credit balance
    const balanceRes = await fetch(
      `${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${user.id}&select=balance,lifetime_credits`,
      {
        headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
      }
    );

    const balances = await balanceRes.json();
    const balance = balances[0]?.balance || 0;
    const lifetimeCredits = balances[0]?.lifetime_credits || 0;

    // Get subscription status
    const subRes = await fetch(
      `${supabaseUrl}/rest/v1/subscriptions?user_id=eq.${user.id}&status=eq.active&select=*`,
      {
        headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
      }
    );
    const subs = await subRes.json();
    const hasActiveSubscription = Array.isArray(subs) && subs.length > 0;

    // Get usage this month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const usageRes = await fetch(
      `${supabaseUrl}/rest/v1/analysis_usage?user_id=eq.${user.id}&created_at=gte.${startOfMonth.toISOString()}&select=credits_used`,
      {
        headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
      }
    );
    const usageData = await usageRes.json();
    const usedThisMonth = Array.isArray(usageData) ? usageData.reduce((sum: number, u: any) => sum + (u.credits_used || 0), 0) : 0;

    return new Response(JSON.stringify({
      data: {
        hasCredits: balance > 0,
        balance,
        lifetimeCredits,
        usedThisMonth,
        hasActiveSubscription,
        isGuest: false
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Check credits error:', error);
    return new Response(JSON.stringify({ error: { message: error.message } }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
