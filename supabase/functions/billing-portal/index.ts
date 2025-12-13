Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Max-Age': '86400'
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const stripeSecretKey = Deno.env.get('STRIPE_SECRET_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');

    if (!stripeSecretKey || !serviceRoleKey || !supabaseUrl) {
      throw new Error('Missing environment configuration');
    }

    // Get user from auth token
    const token = req.headers.get('authorization')?.replace('Bearer ', '');
    if (!token) {
      throw new Error('Authentication required');
    }

    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { 'Authorization': `Bearer ${token}`, 'apikey': serviceRoleKey }
    });

    if (!userRes.ok) {
      throw new Error('Invalid authentication');
    }

    const userData = await userRes.json();
    const userId = userData.id;
    const userEmail = userData.email;

    // Find Stripe customer by user_id metadata
    let customerId = null;
    const customerRes = await fetch(
      `https://api.stripe.com/v1/customers/search?query=metadata['user_id']:'${userId}'&limit=1`,
      { headers: { 'Authorization': `Bearer ${stripeSecretKey}` } }
    );

    const customerData = await customerRes.json();
    if (customerData.data?.length) {
      customerId = customerData.data[0].id;
    }

    if (!customerId) {
      throw new Error('No billing account found. Please make a purchase first.');
    }

    // Get return URL from request or use referer
    const origin = req.headers.get('origin') || req.headers.get('referer') || '';
    const body = await req.json().catch(() => ({}));
    const returnUrl = body.returnUrl || `${origin.replace(/\/$/, '')}/dashboard`;

    // Create Stripe billing portal session
    const portalParams = new URLSearchParams({
      customer: customerId,
      return_url: returnUrl
    });

    const portalRes = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: portalParams.toString()
    });

    const portalSession = await portalRes.json();

    if (portalSession.error) {
      throw new Error(portalSession.error.message);
    }

    return new Response(JSON.stringify({
      data: {
        portalUrl: portalSession.url
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('Billing portal error:', error);
    return new Response(JSON.stringify({ 
      error: { 
        code: 'PORTAL_ERROR',
        message: error.message 
      } 
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
