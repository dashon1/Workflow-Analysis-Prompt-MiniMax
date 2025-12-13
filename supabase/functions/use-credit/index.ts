Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { analysisId, videoDuration } = await req.json();
    const authHeader = req.headers.get('Authorization');
    
    if (!authHeader) {
      // Guest user - allow one free analysis
      return new Response(JSON.stringify({ data: { success: true, creditsUsed: 0, isGuest: true } }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Get user
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': authHeader, 'apikey': serviceKey }
    });
    
    if (!userRes.ok) {
      throw new Error('Invalid authentication');
    }

    const user = await userRes.json();

    // Calculate credits based on video duration
    let creditsToUse = 1;
    if (videoDuration) {
      if (videoDuration > 20) creditsToUse = 3;
      else if (videoDuration > 10) creditsToUse = 2;
    }

    // Check current balance
    const balanceRes = await fetch(
      `${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${user.id}&select=balance`,
      {
        headers: { 'Authorization': `Bearer ${serviceKey}`, 'apikey': serviceKey }
      }
    );
    const balances = await balanceRes.json();
    const currentBalance = balances[0]?.balance || 0;

    if (currentBalance < creditsToUse) {
      return new Response(JSON.stringify({
        error: { code: 'INSUFFICIENT_CREDITS', message: `Not enough credits. Need ${creditsToUse}, have ${currentBalance}` }
      }), {
        status: 402,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Deduct credits
    const updateRes = await fetch(
      `${supabaseUrl}/rest/v1/credit_balances?user_id=eq.${user.id}`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${serviceKey}`,
          'apikey': serviceKey,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({ balance: currentBalance - creditsToUse, updated_at: new Date().toISOString() })
      }
    );

    if (!updateRes.ok) {
      throw new Error('Failed to update balance');
    }

    // Record transaction
    await fetch(`${supabaseUrl}/rest/v1/credit_transactions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${serviceKey}`,
        'apikey': serviceKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        user_id: user.id,
        amount: -creditsToUse,
        type: 'usage',
        description: `Video analysis${videoDuration ? ` (${videoDuration} min)` : ''}`,
        reference_id: analysisId
      })
    });

    // Record usage
    await fetch(`${supabaseUrl}/rest/v1/analysis_usage`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${serviceKey}`,
        'apikey': serviceKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        user_id: user.id,
        video_analysis_id: analysisId,
        credits_used: creditsToUse,
        video_duration_minutes: videoDuration || null
      })
    });

    return new Response(JSON.stringify({
      data: {
        success: true,
        creditsUsed: creditsToUse,
        newBalance: currentBalance - creditsToUse
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Use credit error:', error);
    return new Response(JSON.stringify({ error: { message: error.message } }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
