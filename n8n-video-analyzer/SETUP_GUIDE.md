# N8N Workflow Video Analyzer - Setup Guide

## 🚀 Manual GitHub Upload Instructions

Since automated upload encountered issues, follow these steps to manually upload to GitHub:

### Step 1: Create GitHub Repository
1. Go to [GitHub.com](https://github.com) and sign in
2. Click the "+" button → "New repository"
3. Repository name: `n8n-workflow-video-analyzer`
4. Description: `AI-powered tool that analyzes n8n workflow videos and generates implementation prompts with complete n8n JSON export. Built with React, Supabase, and Stripe for subscription management.`
5. Make it **Public**
6. **Don't** initialize with README (we already have one)
7. Click "Create repository"

### Step 2: Upload Files
**Option A: Using GitHub Web Interface**
1. In your new repository, click "uploading an existing file"
2. Drag and drop all files from the `n8n-video-analyzer` folder
3. Commit message: "Initial commit - N8N Workflow Video Analyzer"
4. Click "Commit changes"

**Option B: Using Git Commands (Recommended)**
```bash
# Navigate to your project directory
cd n8n-video-analyzer

# Initialize git (if not already done)
git init

# Add all files
git add .

# Commit
git commit -m "Initial commit - N8N Workflow Video Analyzer"

# Add GitHub repository as remote
git remote add origin https://github.com/YOUR_USERNAME/n8n-workflow-video-analyzer.git

# Push to GitHub
git branch -M main
git push -u origin main
```

## 🏗️ Development Setup

### Prerequisites
- Node.js 18+ installed
- pnpm (recommended) or npm
- Git for version control

### Quick Start
```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/n8n-workflow-video-analyzer.git
cd n8n-workflow-video-analyzer

# Install dependencies
pnpm install

# Copy environment variables
cp .env.example .env.local

# Run development server
pnpm dev
```

## 🔧 Configuration

### 1. Supabase Setup
1. Create account at [supabase.com](https://supabase.com)
2. Create new project
3. Go to Settings → API to get:
   - Project URL
   - Anon/Public key
4. Update `.env.local` with these values

### 2. Database Schema
Run these SQL commands in Supabase SQL Editor:

```sql
-- User profiles table
CREATE TABLE user_profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Credit balances table
CREATE TABLE credit_balances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Credit transactions table (immutable ledger)
CREATE TABLE credit_transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  type TEXT NOT NULL, -- 'used', 'granted', 'manual'
  amount INTEGER NOT NULL,
  description TEXT,
  video_id TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Analysis usage table
CREATE TABLE analysis_usage (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  video_url TEXT NOT NULL,
  video_title TEXT,
  credits_used INTEGER NOT NULL,
  status TEXT DEFAULT 'completed',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Video plans table
CREATE TABLE video_plans (
  id SERIAL PRIMARY KEY,
  price_id VARCHAR(255) UNIQUE NOT NULL,
  plan_type VARCHAR(50) NOT NULL,
  price INTEGER NOT NULL,
  monthly_limit INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Subscriptions table
CREATE TABLE video_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id),
  stripe_subscription_id VARCHAR(255) UNIQUE NOT NULL,
  stripe_customer_id VARCHAR(255) NOT NULL,
  price_id VARCHAR(255) NOT NULL REFERENCES video_plans(price_id),
  status VARCHAR(50) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### 3. Edge Functions Deployment
1. Install Supabase CLI: `npm install -g supabase`
2. Login: `supabase login`
3. Link project: `supabase link --project-ref YOUR_PROJECT_REF`
4. Deploy functions:
```bash
supabase functions deploy analyze-video
supabase functions deploy create-subscription
supabase functions deploy stripe-webhook
supabase functions deploy billing-portal
```

### 4. Stripe Setup
1. Create account at [stripe.com](https://stripe.com)
2. Go to Developers → API keys
3. Get Publishable and Secret keys
4. Add to environment variables
5. Set up webhook endpoints:
   - URL: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.updated`

## 🚀 Deployment

### Frontend Deployment
**Option 1: Vercel (Recommended)**
1. Install Vercel CLI: `npm i -g vercel`
2. Run: `vercel`
3. Follow prompts to deploy

**Option 2: Netlify**
1. Build project: `pnpm build`
2. Upload `dist/` folder to Netlify
3. Configure environment variables in Netlify dashboard

### Environment Variables for Production
Set these in your hosting provider:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_STRIPE_PUBLISHABLE_KEY`

## 📊 Testing

### Payment Testing
Use Stripe test cards:
- Success: `4242 4242 4242 4242`
- Decline: `4000 0000 0000 0002`
- 3D Secure: `4000 0025 0000 3155`

### Video Analysis Testing
1. Use any n8n workflow tutorial YouTube URL
2. Or paste transcript manually
3. Verify all 10 sections are generated
4. Test ZIP download functionality

## 🔒 Security Considerations

1. **Environment Variables**: Never commit `.env.local` to Git
2. **API Keys**: Use different keys for development/production
3. **CORS**: Configure proper CORS settings in Supabase
4. **RLS**: Enable Row Level Security on all tables
5. **Webhook Security**: Verify webhook signatures

## 📈 Monitoring

### Supabase
- Monitor edge function logs
- Check database performance
- Track API usage

### Stripe
- Monitor payment events
- Set up alerts for failed payments
- Track subscription metrics

### Application
- Monitor user registration
- Track credit usage patterns
- Monitor error rates

## 🆘 Troubleshooting

### Common Issues
1. **CORS Errors**: Check Supabase CORS settings
2. **Auth Issues**: Verify Supabase auth configuration
3. **Payment Failures**: Check Stripe webhook configuration
4. **Build Errors**: Verify environment variables are set

### Support
- Check Supabase logs in dashboard
- Review Stripe event logs
- Monitor application console for errors

## 📝 Next Steps

1. **Domain Setup**: Configure custom domain
2. **SSL Certificate**: Ensure HTTPS is enabled
3. **Monitoring**: Set up application monitoring
4. **Backup**: Configure database backups
5. **Documentation**: Create user guides

---

**Need help?** Check the main README.md for additional information or create an issue in the repository.

**Created by AI Microtech** - Your automation workflow solution.