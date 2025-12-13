import { useState, useEffect } from 'react';
import { analyzeVideo, getAnalysisHistory, deleteAnalysis, VideoAnalysis } from './lib/supabase';
import { Loader2, Copy, Check, Trash2, Play, Clock, ExternalLink, Sparkles, TrendingUp, Bot, Cpu, Zap } from 'lucide-react';

function App() {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VideoAnalysis | null>(null);
  const [history, setHistory] = useState<VideoAnalysis[]>([]);
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState('');

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      const data = await getAnalysisHistory();
      setHistory(data);
    } catch (e) {
      console.error('Failed to load history:', e);
    }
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

    setError('');
    setIsLoading(true);
    setResult(null);

    const progressSteps = [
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
      const data = await analyzeVideo(url);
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
      setError(e.message || 'Failed to analyze video');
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

  const handleCopyPrompt = async (text: string, index: number) => {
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Hero Section */}
      <section className="pt-32 pb-16 px-4">
        <div className="max-w-[800px] mx-auto text-center">
          {/* Logo */}
          <div className="mb-8 flex justify-center">
            <div className="w-16 h-16 bg-primary-500 rounded-xl flex items-center justify-center">
              <Play className="w-8 h-8 text-white" fill="white" />
            </div>
          </div>

          <h1 className="text-4xl md:text-hero font-bold text-neutral-900 mb-4">
            Turn YouTube Videos into n8n Workflows
          </h1>
          <p className="text-subtitle text-neutral-700 mb-12">
            Generate implementation prompts instantly
          </p>

          {/* Input Form */}
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 relative">
              <input
                type="text"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError('');
                }}
                placeholder="Paste YouTube URL here..."
                className={`w-full h-14 sm:h-16 px-6 text-lg rounded-lg border-2 transition-all duration-200
                  ${error ? 'border-error' : 'border-neutral-200 focus:border-primary-500'}
                  focus:outline-none focus:ring-4 focus:ring-primary-50 shadow-card`}
                disabled={isLoading}
              />
              {error && (
                <p className="absolute -bottom-6 left-0 text-sm text-error">{error}</p>
              )}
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
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Analyzing...
                </>
              ) : (
                'Analyze Video'
              )}
            </button>
          </form>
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
              {/* Header with Video Info */}
              <div className="p-6 border-b border-neutral-200">
                <div className="flex gap-4">
                  <img
                    src={result.thumbnail_url}
                    alt={result.video_title}
                    className="w-32 h-20 object-cover rounded-lg flex-shrink-0"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${result.youtube_url.match(/(?:v=|youtu\.be\/)([^&\s]+)/)?.[1]}/hqdefault.jpg`;
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-lg text-neutral-900 truncate">
                      {result.video_title}
                    </h3>
                    <p className="text-sm text-neutral-500 mb-2">{result.channel_name}</p>
                    <a
                      href={result.youtube_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-primary-500 hover:text-primary-600"
                    >
                      Watch video <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Detected Nodes */}
                {result.workflow_nodes && result.workflow_nodes.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {result.workflow_nodes.map((node, i) => (
                      <span
                        key={i}
                        className="px-3 py-1 bg-primary-50 text-primary-600 text-sm font-medium rounded-full"
                      >
                        {node.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Prompt Area */}
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-semibold text-neutral-900">Generated Implementation Prompt</h4>
                  <button
                    onClick={handleCopy}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all
                      ${copied 
                        ? 'bg-success text-white' 
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'}`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copy Prompt
                      </>
                    )}
                  </button>
                </div>
                <pre className="bg-neutral-50 p-4 rounded-lg overflow-x-auto text-sm font-mono text-neutral-700 whitespace-pre-wrap max-h-[500px] overflow-y-auto">
                  {result.generated_prompt}
                </pre>
              </div>

              {/* N8N AI Node Prompts Section */}
              {result.extracted_prompts && result.extracted_prompts.length > 0 && (
                <div className="p-6 border-t border-neutral-200">
                  {/* n8n Node Prompts */}
                  {result.extracted_prompts.some((p: any) => p.nodeType) && (
                    <>
                      <div className="flex items-center gap-2 mb-6">
                        <Bot className="w-5 h-5 text-primary-500" />
                        <h4 className="font-semibold text-neutral-900">n8n AI Node Prompts</h4>
                        <span className="px-2 py-0.5 bg-primary-50 text-primary-600 text-xs font-medium rounded-full">
                          {result.extracted_prompts.filter((p: any) => p.nodeType).length} detected
                        </span>
                      </div>
                      
                      <div className="space-y-6 mb-8">
                        {result.extracted_prompts.filter((p: any) => p.nodeType).map((prompt: any, index: number) => (
                          <div key={index} className="bg-gradient-to-br from-primary-50/50 to-white rounded-xl p-5 border border-primary-100 space-y-4">
                            {/* Node Header */}
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-primary-500 flex items-center justify-center">
                                  {prompt.nodeType === 'OpenAI' && <Cpu className="w-5 h-5 text-white" />}
                                  {prompt.nodeType === 'Claude' && <Bot className="w-5 h-5 text-white" />}
                                  {prompt.nodeType === 'AI Agent' && <Zap className="w-5 h-5 text-white" />}
                                  {!['OpenAI', 'Claude', 'AI Agent'].includes(prompt.nodeType) && <Sparkles className="w-5 h-5 text-white" />}
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-neutral-900">{prompt.nodeType} Node</span>
                                    <span className="px-2 py-0.5 bg-primary-100 text-primary-700 text-xs font-medium rounded">
                                      {prompt.field}
                                    </span>
                                  </div>
                                  {prompt.workflowPurpose && (
                                    <span className="text-xs text-neutral-500">{prompt.workflowPurpose}</span>
                                  )}
                                </div>
                              </div>
                              {prompt.optimized?.quality_score && (
                                <div className="text-right">
                                  <div className={`text-lg font-bold ${prompt.optimized.quality_score >= 70 ? 'text-success' : prompt.optimized.quality_score >= 50 ? 'text-warning' : 'text-error'}`}>
                                    {prompt.optimized.quality_score}
                                  </div>
                                  <div className="text-xs text-neutral-500">Quality</div>
                                </div>
                              )}
                            </div>

                            {/* Detected Parameters */}
                            {prompt.detectedParams && Object.keys(prompt.detectedParams).length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(prompt.detectedParams).map(([key, value]: [string, any]) => (
                                  <span key={key} className="px-2 py-1 bg-neutral-100 text-neutral-600 text-xs rounded-md font-mono">
                                    {key}: {value}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Original Prompt */}
                            <div className="bg-white rounded-lg p-4 border border-neutral-200">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-medium text-neutral-500 uppercase tracking-wider">Original Node Prompt</span>
                                <button
                                  onClick={() => handleCopyPrompt(prompt.original, index)}
                                  className="text-neutral-400 hover:text-primary-500 p-1.5 hover:bg-primary-50 rounded transition-colors"
                                  title="Copy original"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              </div>
                              <p className="text-sm text-neutral-700 leading-relaxed font-mono bg-neutral-50 p-3 rounded">
                                {prompt.original}
                              </p>
                            </div>

                            {/* n8n Optimized Version */}
                            {prompt.optimized?.n8n_optimized && (
                              <div className="bg-success/5 rounded-lg p-4 border border-success/20">
                                <div className="flex items-center justify-between mb-2">
                                  <div className="flex items-center gap-2">
                                    <TrendingUp className="w-4 h-4 text-success" />
                                    <span className="text-xs font-medium text-success uppercase tracking-wider">n8n Ready Prompt</span>
                                  </div>
                                  <button
                                    onClick={() => handleCopyPrompt(prompt.optimized.n8n_optimized, index)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-success text-white text-xs font-medium rounded-md hover:bg-success/90 transition-colors"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy for n8n
                                  </button>
                                </div>
                                <pre className="text-sm text-neutral-800 leading-relaxed font-mono whitespace-pre-wrap bg-white p-3 rounded border border-success/10">
                                  {prompt.optimized.n8n_optimized}
                                </pre>
                              </div>
                            )}

                            {/* Improvements */}
                            {prompt.optimized?.improvements && prompt.optimized.improvements.length > 0 && (
                              <div className="bg-warning/5 rounded-lg p-3 border border-warning/20">
                                <p className="text-xs font-medium text-warning-600 mb-2">Optimization Suggestions:</p>
                                <div className="space-y-1">
                                  {prompt.optimized.improvements.map((improvement: string, i: number) => (
                                    <div key={i} className="flex items-start gap-2">
                                      <span className="text-warning-500 text-xs mt-0.5">→</span>
                                      <span className="text-xs text-neutral-600">{improvement}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Enhanced Versions */}
                            {prompt.optimized?.enhancements && (
                              <details className="group">
                                <summary className="cursor-pointer text-xs font-medium text-primary-600 hover:text-primary-700 list-none flex items-center gap-1">
                                  <svg className="w-3 h-3 transition-transform group-open:rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                  </svg>
                                  View More Versions
                                </summary>
                                <div className="mt-3 grid gap-3 pl-4">
                                  {prompt.optimized.enhancements.structured_version && (
                                    <div className="bg-white rounded-lg p-3 border border-neutral-200">
                                      <div className="flex items-center justify-between mb-2">
                                        <p className="text-xs font-medium text-neutral-600">Structured Version</p>
                                        <button
                                          onClick={() => handleCopyPrompt(prompt.optimized.enhancements.structured_version, index)}
                                          className="text-neutral-400 hover:text-neutral-600 p-1"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      </div>
                                      <pre className="text-xs text-neutral-700 whitespace-pre-wrap font-mono">{prompt.optimized.enhancements.structured_version}</pre>
                                    </div>
                                  )}
                                  {prompt.optimized.enhancements.detailed_version && (
                                    <div className="bg-white rounded-lg p-3 border border-neutral-200">
                                      <div className="flex items-center justify-between mb-2">
                                        <p className="text-xs font-medium text-neutral-600">Detailed Version</p>
                                        <button
                                          onClick={() => handleCopyPrompt(prompt.optimized.enhancements.detailed_version, index)}
                                          className="text-neutral-400 hover:text-neutral-600 p-1"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      </div>
                                      <pre className="text-xs text-neutral-700 whitespace-pre-wrap font-mono">{prompt.optimized.enhancements.detailed_version}</pre>
                                    </div>
                                  )}
                                </div>
                              </details>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {/* General Prompts (non-n8n specific) */}
                  {result.extracted_prompts.some((p: any) => !p.nodeType && p.type) && (
                    <>
                      <div className="flex items-center gap-2 mb-4">
                        <Sparkles className="w-4 h-4 text-neutral-500" />
                        <h5 className="font-medium text-neutral-700 text-sm">Other Extracted Prompts</h5>
                      </div>
                      <div className="space-y-4">
                        {result.extracted_prompts.filter((p: any) => !p.nodeType && p.type).map((prompt: any, index: number) => (
                          <div key={index} className="bg-neutral-50 rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="px-2 py-0.5 bg-neutral-200 text-neutral-600 text-xs font-medium rounded">
                                {prompt.type}
                              </span>
                              <button
                                onClick={() => handleCopyPrompt(prompt.original, index)}
                                className="text-neutral-400 hover:text-neutral-600 p-1"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-sm text-neutral-700">{prompt.original}</p>
                            {prompt.optimized && (
                              <div className="border-t border-neutral-200 pt-3">
                                <div className="flex items-center gap-2 mb-2">
                                  <TrendingUp className="w-3 h-3 text-success" />
                                  <span className="text-xs text-success">Optimized ({prompt.optimized.quality_score}/100)</span>
                                </div>
                                <p className="text-sm text-neutral-800 font-medium">{prompt.optimized.text}</p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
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
                <div
                  key={item.id}
                  className="bg-white rounded-xl p-4 shadow-card border border-neutral-200 
                    hover:bg-neutral-50 transition-colors cursor-pointer group"
                  onClick={() => handleHistoryClick(item)}
                >
                  <div className="flex gap-3">
                    <img
                      src={item.thumbnail_url}
                      alt={item.video_title}
                      className="w-24 h-14 object-cover rounded-lg flex-shrink-0"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${item.youtube_url.match(/(?:v=|youtu\.be\/)([^&\s]+)/)?.[1]}/default.jpg`;
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium text-neutral-900 text-sm truncate">
                        {item.video_title}
                      </h4>
                      <p className="text-xs text-neutral-500 truncate">{item.channel_name}</p>
                      <p className="text-xs text-neutral-400 mt-1">
                        {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(item.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-2 text-neutral-400 
                        hover:text-error hover:bg-error/10 rounded-lg transition-all"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default App;
