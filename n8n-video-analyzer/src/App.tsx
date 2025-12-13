import { useState, useEffect } from 'react';
import { User } from '@supabase/supabase-js';
import { 
  supabase, analyzeVideo, getAnalysisHistory, deleteAnalysis, VideoAnalysis,
  signIn, signUp, signOut, getCurrentUser, checkCredits, useCredit, CreditInfo,
  createCheckoutSession, adminGetStats, adminGetUsers, adminAdjustCredits, AdminStats, AdminUser
} from './lib/supabase';
import { Loader2, Copy, Check, Trash2, Play, Clock, ExternalLink, Bot, TrendingUp, 
  User as UserIcon, LogOut, CreditCard, Zap, Sparkles, X, ChevronRight, Shield, Users, BarChart3, Plus, Minus } from 'lucide-react';

type View = 'home' | 'pricing' | 'dashboard' | 'admin';

function App() {
  const [view, setView] = useState<View>('home');
  const [user, setUser] = useState<User | null>(null);
  const [credits, setCredits] = useState<CreditInfo | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [subscribeLoading, setSubscribeLoading] = useState<string | null>(null);
  
  // Admin state
  const [adminStats, setAdminStats] = useState<AdminStats | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [adjustModal, setAdjustModal] = useState<{ user: AdminUser; show: boolean } | null>(null);
  
  const [url, setUrl] = useState('');
  const [manualTranscript, setManualTranscript] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VideoAnalysis | null>(null);
  const [history, setHistory] = useState<VideoAnalysis[]>([]);
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState('');

  useEffect(() => {
    loadUser();
    loadHistory();
    handleUrlParams();
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });
    
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      loadCredits();
    } else {
      setCredits(null);
    }
  }, [user]);

  useEffect(() => {
    if (view === 'admin' && user) {
      loadAdminData();
    }
  }, [view, user]);

  const handleUrlParams = () => {
    const params = new URLSearchParams(window.location.search);
    const subStatus = params.get('subscription');
    if (subStatus === 'success') {
      setView('dashboard');
      setTimeout(() => loadCredits(), 2000);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (subStatus === 'cancelled') {
      setView('pricing');
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const loadUser = async () => {
    const u = await getCurrentUser();
    setUser(u);
  };

  const loadCredits = async () => {
    try {
      const c = await checkCredits();
      setCredits(c);
    } catch (e) {
      console.error('Failed to load credits:', e);
    }
  };

  const loadHistory = async () => {
    try {
      const data = await getAnalysisHistory();
      setHistory(data);
    } catch (e) {
      console.error('Failed to load history:', e);
    }
  };

  const loadAdminData = async () => {
    try {
      const [stats, usersData] = await Promise.all([
        adminGetStats(),
        adminGetUsers()
      ]);
      setAdminStats(stats);
      setAdminUsers(usersData.users);
    } catch (e) {
      console.error('Failed to load admin data:', e);
    }
  };

  const handleAuth = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    
    const formData = new FormData(e.currentTarget);
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;
    
    try {
      if (authMode === 'signup') {
        await signUp(email, password);
        setAuthError('Check your email to confirm your account!');
      } else {
        await signIn(email, password);
        setShowAuthModal(false);
        loadCredits();
      }
    } catch (e: any) {
      setAuthError(e.message || 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setUser(null);
    setCredits(null);
  };

  const isValidYoutubeUrl = (url: string) => {
    const pattern = /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)[a-zA-Z0-9_-]{11}/;
    return pattern.test(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    if (!isValidYoutubeUrl(url)) {
      setError('Please enter a valid YouTube URL');
      return;
    }

    // Check credits
    if (credits && !credits.isGuest && !credits.hasCredits) {
      setError('No credits remaining. Please upgrade your plan.');
      setView('pricing');
      return;
    }

    setError('');
    setIsLoading(true);
    setResult(null);

    const progressSteps = [
      'Checking credits...',
      'Fetching video information...',
      'Downloading transcript...',
      'Analyzing workflow components...',
      'Generating implementation prompt...',
    ];

    let step = 0;
    setProgress(progressSteps[0]);
    const progressInterval = setInterval(() => {
      step++;
      if (step < progressSteps.length) {
        setProgress(progressSteps[step]);
      }
    }, 1500);

    try {
      const data = await analyzeVideo(url, manualTranscript.trim() || undefined);
      
      // Use credit after successful analysis
      if (user && data.id) {
        await useCredit(data.id);
        loadCredits();
      }
      
      setResult({
        id: data.id,
        youtube_url: url,
        video_title: data.videoTitle,
        channel_name: data.channelName,
        thumbnail_url: data.thumbnailUrl,
        generated_prompt: data.generatedPrompt,
        workflow_nodes: data.workflowNodes || [],
        extracted_prompts: data.extractedPrompts || [],
        created_at: data.createdAt,
      });
      loadHistory();
    } catch (e: any) {
      if (e.message?.includes('INSUFFICIENT_CREDITS')) {
        setError('No credits remaining. Please upgrade your plan.');
        setView('pricing');
      } else {
        setError(e.message || 'Failed to analyze video');
      }
    } finally {
      clearInterval(progressInterval);
      setIsLoading(false);
      setProgress('');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.generated_prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyPrompt = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAnalysis(id);
      loadHistory();
      if (result?.id === id) setResult(null);
    } catch (e) {
      console.error('Failed to delete:', e);
    }
  };

  const handleHistoryClick = (item: VideoAnalysis) => {
    setResult(item);
    setUrl(item.youtube_url);
    setView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Pricing plans
  const plans = [
    { id: 'free', name: 'Free', price: '$0', period: '', credits: 1, features: ['1 video analysis', 'Basic prompt extraction', 'n8n JSON export'], highlight: false },
    { id: 'starter', name: 'Starter', price: '$19', period: '/month', credits: 10, features: ['10 analyses/month', 'Priority processing', 'Full workflow analysis', 'Email support'], highlight: false },
    { id: 'pro', name: 'Pro', price: '$49', period: '/month', credits: 40, features: ['40 analyses/month', 'All Starter features', 'API access', 'Priority support'], highlight: true },
    { id: 'topup', name: 'Top-Up', price: '$15', period: '/pack', credits: 5, features: ['5 extra credits', 'Never expires', 'Use anytime'], highlight: false },
  ];

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 bg-white/80 backdrop-blur-md border-b border-neutral-200 z-50">
        <div className="max-w-[1200px] mx-auto px-4 h-16 flex items-center justify-between">
          <button onClick={() => setView('home')} className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center">
              <Play className="w-4 h-4 text-white" fill="white" />
            </div>
            <span className="font-bold text-neutral-900">n8n Analyzer</span>
          </button>
          
          <nav className="flex items-center gap-4">
            <button onClick={() => setView('pricing')} className="text-sm text-neutral-600 hover:text-neutral-900">
              Pricing
            </button>
            
            {user ? (
              <div className="flex items-center gap-3">
                {credits && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-primary-50 rounded-full">
                    <Zap className="w-4 h-4 text-primary-500" />
                    <span className="text-sm font-medium text-primary-700">{credits.balance} credits</span>
                  </div>
                )}
                <button onClick={() => setView('dashboard')} className="p-2 hover:bg-neutral-100 rounded-lg">
                  <UserIcon className="w-5 h-5 text-neutral-600" />
                </button>
                <button onClick={handleSignOut} className="p-2 hover:bg-neutral-100 rounded-lg" title="Sign out">
                  <LogOut className="w-5 h-5 text-neutral-600" />
                </button>
              </div>
            ) : (
              <button 
                onClick={() => { setShowAuthModal(true); setAuthMode('signin'); }}
                className="px-4 py-2 bg-primary-500 text-white text-sm font-medium rounded-lg hover:bg-primary-600"
              >
                Sign In
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-8 w-full max-w-md relative animate-fade-in-up">
            <button onClick={() => setShowAuthModal(false)} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 rounded-lg">
              <X className="w-5 h-5" />
            </button>
            
            <h2 className="text-2xl font-bold text-neutral-900 mb-2">
              {authMode === 'signin' ? 'Welcome back' : 'Create account'}
            </h2>
            <p className="text-neutral-600 mb-6">
              {authMode === 'signin' ? 'Sign in to access your credits' : 'Get 1 free analysis to start'}
            </p>
            
            <form onSubmit={handleAuth} className="space-y-4">
              <input
                name="email"
                type="email"
                placeholder="Email"
                required
                className="w-full px-4 py-3 rounded-lg border border-neutral-200 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
              />
              <input
                name="password"
                type="password"
                placeholder="Password"
                required
                minLength={6}
                className="w-full px-4 py-3 rounded-lg border border-neutral-200 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
              />
              
              {authError && (
                <p className={`text-sm ${authError.includes('Check your email') ? 'text-success' : 'text-error'}`}>
                  {authError}
                </p>
              )}
              
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 bg-primary-500 text-white font-medium rounded-lg hover:bg-primary-600 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {authMode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
            
            <p className="text-center text-sm text-neutral-600 mt-4">
              {authMode === 'signin' ? "Don't have an account? " : "Already have an account? "}
              <button 
                onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setAuthError(''); }}
                className="text-primary-500 font-medium hover:underline"
              >
                {authMode === 'signin' ? 'Sign up' : 'Sign in'}
              </button>
            </p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="pt-16">
        {view === 'home' && (
          <>
            {/* Hero Section */}
            <section className="pt-16 pb-16 px-4">
              <div className="max-w-[800px] mx-auto text-center">
                <div className="mb-8 flex justify-center">
                  <div className="w-16 h-16 bg-primary-500 rounded-xl flex items-center justify-center">
                    <Play className="w-8 h-8 text-white" fill="white" />
                  </div>
                </div>

                <h1 className="text-4xl md:text-hero font-bold text-neutral-900 mb-4">
                  Turn YouTube Videos into n8n Workflows
                </h1>
                <p className="text-subtitle text-neutral-700 mb-8">
                  Generate implementation prompts instantly
                </p>
                
                {/* Credits display for guests */}
                {!user && (
                  <div className="inline-flex items-center gap-2 px-4 py-2 bg-primary-50 rounded-full mb-8">
                    <Sparkles className="w-4 h-4 text-primary-500" />
                    <span className="text-sm font-medium text-primary-700">1 free analysis available</span>
                  </div>
                )}

                {/* Input Form */}
                <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1 relative">
                    <input
                      type="text"
                      value={url}
                      onChange={(e) => { setUrl(e.target.value); setError(''); }}
                      placeholder="Paste YouTube URL here..."
                      className={`w-full h-14 sm:h-16 px-6 text-lg rounded-lg border-2 transition-all duration-200
                        ${error ? 'border-error' : 'border-neutral-200 focus:border-primary-500'}
                        focus:outline-none focus:ring-4 focus:ring-primary-50 shadow-card`}
                      disabled={isLoading}
                    />
                    {error && <p className="absolute -bottom-6 left-0 text-sm text-error">{error}</p>}
                  </div>
                  <button
                    type="submit"
                    disabled={isLoading || !url.trim()}
                    className="h-14 sm:h-16 px-8 bg-primary-500 text-white font-semibold text-lg rounded-lg
                      hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]
                      disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none
                      transition-all duration-200 flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {isLoading ? (
                      <><Loader2 className="w-5 h-5 animate-spin" />Analyzing...</>
                    ) : (
                      'Analyze Video'
                    )}
                  </button>
                </form>

                {/* Manual Transcript Toggle */}
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setShowTranscript(!showTranscript)}
                    className="text-sm text-primary-500 hover:text-primary-600 font-medium flex items-center gap-2 mx-auto"
                  >
                    {showTranscript ? '▼' : '▶'} Paste transcript manually
                  </button>
                  
                  {showTranscript && (
                    <div className="mt-4 animate-fade-in-up">
                      <textarea
                        value={manualTranscript}
                        onChange={(e) => setManualTranscript(e.target.value)}
                        placeholder="Paste the video transcript here..."
                        className="w-full h-32 p-4 text-sm rounded-lg border-2 border-neutral-200 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-50 resize-y"
                        disabled={isLoading}
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Processing State */}
            {isLoading && (
              <section className="pb-8 px-4">
                <div className="max-w-[800px] mx-auto">
                  <div className="bg-white rounded-xl p-8 shadow-card border border-neutral-200 animate-fade-in-up">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-full bg-primary-50 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
                      </div>
                      <div>
                        <p className="font-medium text-neutral-900">{progress}</p>
                        <p className="text-sm text-neutral-500">This may take a moment...</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Result Section */}
            {result && !isLoading && (
              <section className="pb-16 px-4 animate-fade-in-up">
                <div className="max-w-[800px] mx-auto">
                  <div className="bg-white rounded-xl shadow-card border border-neutral-200 overflow-hidden">
                    <div className="p-6 border-b border-neutral-200">
                      <div className="flex gap-4">
                        <img src={result.thumbnail_url} alt={result.video_title}
                          className="w-32 h-20 object-cover rounded-lg flex-shrink-0"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${result.youtube_url.match(/(?:v=|youtu\.be\/)([^&\s]+)/)?.[1]}/hqdefault.jpg`;
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <h3 className="font-bold text-lg text-neutral-900 truncate">{result.video_title}</h3>
                          <p className="text-sm text-neutral-500 mb-2">{result.channel_name}</p>
                          <a href={result.youtube_url} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sm text-primary-500 hover:text-primary-600">
                            Watch video <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                      {result.workflow_nodes?.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {result.workflow_nodes.map((node, i) => (
                            <span key={i} className="px-3 py-1 bg-primary-50 text-primary-600 text-sm font-medium rounded-full">
                              {node.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="font-semibold text-neutral-900">Generated Implementation Prompt</h4>
                        <button onClick={handleCopy}
                          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all
                            ${copied ? 'bg-success text-white' : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'}`}>
                          {copied ? <><Check className="w-4 h-4" />Copied!</> : <><Copy className="w-4 h-4" />Copy Prompt</>}
                        </button>
                      </div>
                      <pre className="bg-neutral-50 p-4 rounded-lg overflow-x-auto text-sm font-mono text-neutral-700 whitespace-pre-wrap max-h-[500px] overflow-y-auto">
                        {result.generated_prompt}
                      </pre>
                    </div>

                    {result.extracted_prompts?.length > 0 && (
                      <div className="p-6 border-t border-neutral-200">
                        <div className="flex items-center gap-2 mb-6">
                          <Bot className="w-5 h-5 text-primary-500" />
                          <h4 className="font-semibold text-neutral-900">Extracted n8n Node Prompts</h4>
                          <span className="px-2 py-0.5 bg-primary-50 text-primary-600 text-xs font-medium rounded-full">
                            {result.extracted_prompts.length} found
                          </span>
                        </div>
                        <div className="space-y-4">
                          {result.extracted_prompts.map((prompt: any, index: number) => (
                            <div key={index} className="bg-neutral-50 rounded-lg border border-neutral-200 overflow-hidden">
                              <div className="flex items-center justify-between px-4 py-2 bg-neutral-100 border-b border-neutral-200">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-primary-500 text-white text-xs font-medium rounded">
                                    {prompt.nodeType || 'AI'}
                                  </span>
                                  <span className="text-xs text-neutral-500">{prompt.field || 'prompt'}</span>
                                </div>
                                <button onClick={() => handleCopyPrompt(prompt.original)}
                                  className="flex items-center gap-1.5 px-3 py-1 bg-primary-500 text-white text-xs font-medium rounded hover:bg-primary-600">
                                  <Copy className="w-3 h-3" />Copy
                                </button>
                              </div>
                              <div className="p-4">
                                <pre className="text-sm text-neutral-800 leading-relaxed font-mono whitespace-pre-wrap">
                                  {prompt.original}
                                </pre>
                              </div>
                              {prompt.optimized?.improvements?.length > 0 && (
                                <div className="px-4 pb-3 pt-0">
                                  <div className="text-xs text-neutral-500 flex items-center gap-2 flex-wrap">
                                    <TrendingUp className="w-3 h-3" />
                                    {prompt.optimized.improvements.slice(0, 2).map((tip: string, i: number) => (
                                      <span key={i} className="bg-warning/10 text-warning-600 px-2 py-0.5 rounded">{tip}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* History Section */}
            {history.length > 0 && (
              <section className="pb-24 px-4">
                <div className="max-w-[1200px] mx-auto">
                  <div className="flex items-center gap-2 mb-6">
                    <Clock className="w-5 h-5 text-neutral-500" />
                    <h2 className="text-xl font-bold text-neutral-900">Recent Analyses</h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {history.map((item) => (
                      <div key={item.id} onClick={() => handleHistoryClick(item)}
                        className="bg-white rounded-xl p-4 shadow-card border border-neutral-200 hover:bg-neutral-50 transition-colors cursor-pointer group">
                        <div className="flex gap-3">
                          <img src={item.thumbnail_url} alt={item.video_title}
                            className="w-24 h-14 object-cover rounded-lg flex-shrink-0"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${item.youtube_url.match(/(?:v=|youtu\.be\/)([^&\s]+)/)?.[1]}/default.jpg`;
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-neutral-900 text-sm truncate">{item.video_title}</h4>
                            <p className="text-xs text-neutral-500 truncate">{item.channel_name}</p>
                            <p className="text-xs text-neutral-400 mt-1">{new Date(item.created_at).toLocaleDateString()}</p>
                          </div>
                          <button onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}
                            className="opacity-0 group-hover:opacity-100 p-2 text-neutral-400 hover:text-error hover:bg-error/10 rounded-lg transition-all"
                            title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {/* Pricing View */}
        {view === 'pricing' && (
          <section className="pt-16 pb-24 px-4">
            <div className="max-w-[1200px] mx-auto">
              <div className="text-center mb-12">
                <h1 className="text-4xl font-bold text-neutral-900 mb-4">Simple, Transparent Pricing</h1>
                <p className="text-lg text-neutral-600">Choose the plan that fits your needs</p>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {plans.map((plan) => (
                  <div key={plan.id} className={`bg-white rounded-2xl p-6 border-2 transition-all
                    ${plan.highlight ? 'border-primary-500 shadow-lg scale-105' : 'border-neutral-200 hover:border-primary-200'}`}>
                    {plan.highlight && (
                      <div className="bg-primary-500 text-white text-xs font-bold px-3 py-1 rounded-full inline-block mb-4">
                        MOST POPULAR
                      </div>
                    )}
                    <h3 className="text-xl font-bold text-neutral-900">{plan.name}</h3>
                    <div className="mt-4 mb-6">
                      <span className="text-4xl font-bold text-neutral-900">{plan.price}</span>
                      <span className="text-neutral-500">{plan.period}</span>
                    </div>
                    <div className="flex items-center gap-2 mb-6 text-primary-600">
                      <Zap className="w-5 h-5" />
                      <span className="font-medium">{plan.credits} credits</span>
                    </div>
                    <ul className="space-y-3 mb-6">
                      {plan.features.map((feature, i) => (
                        <li key={i} className="flex items-center gap-2 text-sm text-neutral-600">
                          <Check className="w-4 h-4 text-success" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <button
                      onClick={async () => {
                        if (plan.id === 'free') {
                          setView('home');
                        } else if (!user) {
                          setShowAuthModal(true);
                          setAuthMode('signup');
                        } else {
                          setSubscribeLoading(plan.id);
                          try {
                            const result = await createCheckoutSession(plan.id, user.email || '');
                            if (result?.checkoutUrl) {
                              window.location.href = result.checkoutUrl;
                            }
                          } catch (e: any) {
                            console.error('Checkout error:', e);
                            alert(e.message || 'Failed to start checkout');
                          } finally {
                            setSubscribeLoading(null);
                          }
                        }
                      }}
                      disabled={subscribeLoading === plan.id}
                      className={`w-full py-3 rounded-lg font-medium transition-all flex items-center justify-center gap-2
                        ${plan.highlight 
                          ? 'bg-primary-500 text-white hover:bg-primary-600' 
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'}
                        disabled:opacity-50`}
                    >
                      {subscribeLoading === plan.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          {plan.id === 'free' ? 'Get Started' : 'Subscribe'}
                          <ChevronRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
              
              <div className="mt-16 text-center">
                <h3 className="text-xl font-bold text-neutral-900 mb-4">Credit Usage</h3>
                <div className="inline-flex gap-8 bg-white rounded-xl p-6 shadow-card">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-primary-500">1</div>
                    <div className="text-sm text-neutral-500">credit</div>
                    <div className="text-xs text-neutral-400 mt-1">&lt;10 min video</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-primary-500">2</div>
                    <div className="text-sm text-neutral-500">credits</div>
                    <div className="text-xs text-neutral-400 mt-1">10-20 min video</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-primary-500">3</div>
                    <div className="text-sm text-neutral-500">credits</div>
                    <div className="text-xs text-neutral-400 mt-1">&gt;20 min video</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Dashboard View */}
        {view === 'dashboard' && user && (
          <section className="pt-16 pb-24 px-4">
            <div className="max-w-[800px] mx-auto">
              <h1 className="text-3xl font-bold text-neutral-900 mb-8">Dashboard</h1>
              
              {/* Credits Card */}
              <div className="bg-white rounded-2xl p-6 shadow-card border border-neutral-200 mb-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-bold text-neutral-900">Credits</h2>
                  <button onClick={() => setView('pricing')}
                    className="px-4 py-2 bg-primary-500 text-white text-sm font-medium rounded-lg hover:bg-primary-600 flex items-center gap-2">
                    <CreditCard className="w-4 h-4" />Get More Credits
                  </button>
                </div>
                
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-primary-50 rounded-xl p-4 text-center">
                    <div className="text-3xl font-bold text-primary-600">{credits?.balance || 0}</div>
                    <div className="text-sm text-primary-700">Available</div>
                  </div>
                  <div className="bg-neutral-50 rounded-xl p-4 text-center">
                    <div className="text-3xl font-bold text-neutral-600">{credits?.usedThisMonth || 0}</div>
                    <div className="text-sm text-neutral-500">Used This Month</div>
                  </div>
                  <div className="bg-neutral-50 rounded-xl p-4 text-center">
                    <div className="text-3xl font-bold text-neutral-600">{credits?.lifetimeCredits || 0}</div>
                    <div className="text-sm text-neutral-500">Lifetime</div>
                  </div>
                </div>
              </div>
              
              {/* Account Info */}
              <div className="bg-white rounded-2xl p-6 shadow-card border border-neutral-200">
                <h2 className="text-xl font-bold text-neutral-900 mb-4">Account</h2>
                <div className="space-y-4">
                  <div className="flex justify-between py-3 border-b border-neutral-100">
                    <span className="text-neutral-500">Email</span>
                    <span className="font-medium text-neutral-900">{user.email}</span>
                  </div>
                  <div className="flex justify-between py-3 border-b border-neutral-100">
                    <span className="text-neutral-500">Plan</span>
                    <span className="font-medium text-neutral-900">
                      {credits?.hasActiveSubscription ? 'Active Subscription' : 'Free'}
                    </span>
                  </div>
                  <div className="flex justify-between py-3">
                    <span className="text-neutral-500">Member Since</span>
                    <span className="font-medium text-neutral-900">
                      {new Date(user.created_at || '').toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Admin View */}
        {view === 'admin' && user && (
          <section className="pt-16 pb-24 px-4">
            <div className="max-w-[1200px] mx-auto">
              <div className="flex items-center gap-3 mb-8">
                <Shield className="w-8 h-8 text-primary-500" />
                <h1 className="text-3xl font-bold text-neutral-900">Admin Dashboard</h1>
              </div>
              
              {/* Stats Cards */}
              {adminStats && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                  <div className="bg-white rounded-xl p-5 shadow-card border border-neutral-200">
                    <div className="flex items-center gap-3 mb-2">
                      <Users className="w-5 h-5 text-primary-500" />
                      <span className="text-sm text-neutral-500">Total Users</span>
                    </div>
                    <div className="text-3xl font-bold text-neutral-900">{adminStats.totalUsers}</div>
                  </div>
                  <div className="bg-white rounded-xl p-5 shadow-card border border-neutral-200">
                    <div className="flex items-center gap-3 mb-2">
                      <BarChart3 className="w-5 h-5 text-primary-500" />
                      <span className="text-sm text-neutral-500">Total Analyses</span>
                    </div>
                    <div className="text-3xl font-bold text-neutral-900">{adminStats.totalAnalyses}</div>
                  </div>
                  <div className="bg-white rounded-xl p-5 shadow-card border border-neutral-200">
                    <div className="flex items-center gap-3 mb-2">
                      <CreditCard className="w-5 h-5 text-success" />
                      <span className="text-sm text-neutral-500">Active Subscriptions</span>
                    </div>
                    <div className="text-3xl font-bold text-neutral-900">{adminStats.activeSubscriptions}</div>
                  </div>
                  <div className="bg-white rounded-xl p-5 shadow-card border border-neutral-200">
                    <div className="flex items-center gap-3 mb-2">
                      <Zap className="w-5 h-5 text-warning" />
                      <span className="text-sm text-neutral-500">Credits Issued</span>
                    </div>
                    <div className="text-3xl font-bold text-neutral-900">{adminStats.totalCreditsIssued}</div>
                  </div>
                </div>
              )}
              
              {/* Users Table */}
              <div className="bg-white rounded-xl shadow-card border border-neutral-200 overflow-hidden">
                <div className="p-4 border-b border-neutral-200">
                  <h2 className="text-lg font-bold text-neutral-900">User Management</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-neutral-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Email</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Balance</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Lifetime</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Joined</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {adminUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-neutral-50">
                          <td className="px-4 py-3 text-sm text-neutral-900">{u.email}</td>
                          <td className="px-4 py-3 text-sm text-neutral-900">
                            <span className="font-medium text-primary-600">
                              {u.credit_balances?.[0]?.balance || 0}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-neutral-500">
                            {u.credit_balances?.[0]?.lifetime_credits || 0}
                          </td>
                          <td className="px-4 py-3 text-sm text-neutral-500">
                            {new Date(u.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => setAdjustModal({ user: u, show: true })}
                              className="px-3 py-1 bg-primary-50 text-primary-600 text-xs font-medium rounded hover:bg-primary-100"
                            >
                              Adjust Credits
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Credit Adjustment Modal */}
        {adjustModal?.show && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl p-6 w-full max-w-md">
              <h3 className="text-xl font-bold text-neutral-900 mb-4">Adjust Credits</h3>
              <p className="text-sm text-neutral-500 mb-4">User: {adjustModal.user.email}</p>
              <form onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const amount = parseInt((form.elements.namedItem('amount') as HTMLInputElement).value);
                const reason = (form.elements.namedItem('reason') as HTMLInputElement).value;
                try {
                  await adminAdjustCredits(adjustModal.user.id, amount, reason);
                  setAdjustModal(null);
                  loadAdminData();
                } catch (err) {
                  alert('Failed to adjust credits');
                }
              }}>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Amount</label>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => {
                        const input = document.getElementById('credit-amount') as HTMLInputElement;
                        input.value = String(Math.max(-100, parseInt(input.value || '0') - 1));
                      }} className="p-2 bg-neutral-100 rounded-lg hover:bg-neutral-200">
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        id="credit-amount"
                        name="amount"
                        type="number"
                        defaultValue="5"
                        className="w-20 px-3 py-2 text-center border border-neutral-200 rounded-lg"
                      />
                      <button type="button" onClick={() => {
                        const input = document.getElementById('credit-amount') as HTMLInputElement;
                        input.value = String(Math.min(100, parseInt(input.value || '0') + 1));
                      }} className="p-2 bg-neutral-100 rounded-lg hover:bg-neutral-200">
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Reason</label>
                    <input
                      name="reason"
                      type="text"
                      placeholder="e.g., Support compensation"
                      className="w-full px-3 py-2 border border-neutral-200 rounded-lg"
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
      </main>
    </div>
  );
}

export default App;
