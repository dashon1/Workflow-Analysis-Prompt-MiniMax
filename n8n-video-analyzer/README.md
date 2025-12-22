# N8N Workflow Video Analyzer

🚀 **AI-powered tool that analyzes n8n workflow videos and generates implementation prompts with complete n8n JSON export.**

## 🌟 Features

### Core Functionality
- **YouTube Video Analysis** - Paste any n8n tutorial URL and get comprehensive workflow analysis
- **AI Prompt Extraction** - Captures actual AI agent prompts from video transcripts
- **AI Prompt Generation** - Creates intelligent prompts when none are found in videos
- **Manual Transcript Support** - Paste transcripts for reliable extraction
- **Complete Documentation** - 10-section analysis including workflow overview, system design, and implementation guide
- **n8n JSON Export** - Ready-to-import workflow files for direct use in n8n

### Subscription & Payment System
- **Stripe Billing Integration** - Secure payment processing
- **Flexible Credit System** - Smart usage tracking (1-3 credits per video based on length)
- **Multiple Plans**:
  - 💎 **Starter**: $19/month - 10 video analyses
  - 🚀 **Pro**: $49/month - 40 video analyses
  - 🆓 **Free Tier**: 1 analysis for new users
- **Auto Credit Allocation** - Automatic credit management

### Professional Features
- **ZIP Download** - Complete analysis packages with:
  - `n8n_workflow_analysis.md` - Full 10-section report
  - `n8n_workflow.json` - Import-ready workflow
  - `ai_agent_prompts.md` - All extracted/generated prompts
  - `workflow_implementation.txt` - Quick setup guide
- **Admin Dashboard** - Comprehensive business analytics
- **User Management** - Complete subscription and credit tracking

## 🏗️ Technology Stack

- **Frontend**: React + TypeScript + Tailwind CSS
- **Backend**: Supabase (Database + Auth + Edge Functions)
- **Payments**: Stripe Billing + Webhook Processing
- **AI Analysis**: Advanced video transcript processing
- **Deployment**: Vite build system

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- pnpm (recommended) or npm
- Supabase account
- Stripe account

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/YOUR_USERNAME/n8n-workflow-video-analyzer.git
cd n8n-workflow-video-analyzer
```

2. **Install dependencies**
```bash
pnpm install
# or
npm install
```

3. **Set up environment variables**
```bash
cp .env.example .env.local
```

4. **Configure Supabase**
- Create a new Supabase project
- Set up the database schema (see `supabase/migrations/`)
- Configure authentication
- Deploy edge functions

5. **Configure Stripe**
- Set up your Stripe account
- Configure webhook endpoints
- Set up subscription plans

6. **Run the development server**
```bash
pnpm dev
# or
npm run dev
```

## 📁 Project Structure

```
n8n-workflow-video-analyzer/
├── src/
│   ├── components/          # React components
│   ├── hooks/              # Custom React hooks
│   ├── lib/                # Utility functions and Supabase client
│   ├── App.tsx             # Main application component
│   └── main.tsx            # Application entry point
├── public/                 # Static assets
├── supabase/
│   ├── functions/          # Edge functions
│   └── migrations/         # Database migrations
├── dist/                   # Built application
├── package.json            # Dependencies and scripts
└── README.md               # This file
```

## 🔧 Configuration

### Environment Variables
```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_STRIPE_PUBLISHABLE_KEY=your_stripe_publishable_key
```

### Supabase Setup
1. Create tables for user profiles, credit balances, and transaction logs
2. Set up Row Level Security (RLS) policies
3. Deploy edge functions for payment processing and video analysis
4. Configure authentication providers

### Stripe Configuration
1. Set up subscription plans in Stripe Dashboard
2. Configure webhook endpoints for payment events
3. Set up customer portal for subscription management

## 📊 Usage

### For Users
1. **Sign up** for an account
2. **Choose a plan** based on your needs
3. **Paste YouTube URL** of any n8n workflow tutorial
4. **Get complete analysis** with 10 comprehensive sections
5. **Download ZIP** with all files and implementation guides
6. **Import n8n JSON** directly into your n8n instance

### For Administrators
- Access the admin dashboard via the shield icon
- Monitor user activity and subscription metrics
- Manage user credits and subscription status
- Track revenue and system performance

## 💰 Revenue Model

| Plan | Price | Analyses | Cost per Analysis |
|------|-------|----------|------------------|
| **Free** | $0 | 1 | $0 |
| **Starter** | $19/month | 10 | $1.90 |
| **Pro** | $49/month | 40 | $1.22 |

**Value Proposition**: Save $60-400 in manual workflow recreation time per analysis (2-4 hours × $30-100/hour).

## 🔒 Security

- **PCI Compliance** - Stripe handles all payment security
- **Data Protection** - Immutable credit ledger with audit trails
- **API Security** - Proper access controls and authentication
- **User Privacy** - Secure user data handling

## 📈 Business Analytics

The admin dashboard provides comprehensive insights:
- Monthly Recurring Revenue (MRR)
- User growth and retention metrics
- Subscription conversion rates
- Credit usage patterns
- System performance monitoring

## 🚀 Deployment

### Frontend Deployment
```bash
pnpm build
# Deploy dist/ folder to your hosting provider
```

### Backend Deployment
- Deploy edge functions to Supabase
- Set up database with migrations
- Configure environment variables
- Set up monitoring and logging

### Recommended Hosting
- **Frontend**: Vercel, Netlify, or Cloudflare Pages
- **Backend**: Supabase (included)
- **Domain**: Custom domain with SSL

## 📝 License

This project is proprietary software created by AI Microtech.

## 🤝 Support

For support, feature requests, or business inquiries:
- Create an issue in this repository
- Contact AI Microtech team

## 🎯 Roadmap

- [ ] Support for additional workflow platforms (Zapier, Make)
- [ ] Advanced video analysis with computer vision
- [ ] Template marketplace for common workflows
- [ ] API access for developers
- [ ] Team collaboration features

---

**Created by AI Microtech** - Transforming video tutorials into working automation workflows.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/YOUR_USERNAME/n8n-workflow-video-analyzer)