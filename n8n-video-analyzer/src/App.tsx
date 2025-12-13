import { useState, useEffect } from 'react';
import { analyzeVideo, getAnalysisHistory, deleteAnalysis, VideoAnalysis } from './lib/supabase';
import { Loader2, Copy, Check, Trash2, Play, Clock, ExternalLink, Sparkles, TrendingUp } from 'lucide-react';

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

              {/* Extracted Prompts Section */}
              {result.extracted_prompts && result.extracted_prompts.length > 0 && (
                <div className="p-6 border-t border-neutral-200">
                  <div className="flex items-center gap-2 mb-6">
                    <Sparkles className="w-5 h-5 text-primary-500" />
                    <h4 className="font-semibold text-neutral-900">Extracted & Optimized Prompts</h4>
                  </div>
                  
                  <div className="space-y-6">
                    {result.extracted_prompts.map((prompt, index) => (
                      <div key={index} className="bg-neutral-50 rounded-lg p-5 space-y-4">
                        {/* Original Prompt */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-neutral-500 uppercase tracking-wider">Original</span>
                              <span className="px-2 py-0.5 bg-primary-100 text-primary-700 text-xs font-medium rounded">
                                {prompt.type}
                              </span>
                            </div>
                            <button
                              onClick={() => handleCopyPrompt(prompt.original, index)}
                              className="text-neutral-400 hover:text-neutral-600 p-1"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-sm text-neutral-700 leading-relaxed">
                            {prompt.original}
                          </p>
                        </div>

                        {/* Optimized Version */}
                        {prompt.optimized && (
                          <div className="border-t border-neutral-200 pt-4">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 text-success" />
                                <span className="text-xs font-medium text-success uppercase tracking-wider">Optimized</span>
                                <span className="px-2 py-0.5 bg-success/10 text-success text-xs font-medium rounded">
                                  Quality: {prompt.optimized.quality_score}/100
                                </span>
                              </div>
                              <button
                                onClick={() => handleCopyPrompt(prompt.optimized.text, index)}
                                className="text-neutral-400 hover:text-neutral-600 p-1"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-sm text-neutral-900 leading-relaxed font-medium mb-3">
                              {prompt.optimized.text}
                            </p>

                            {/* Improvements */}
                            {prompt.optimized.improvements && prompt.optimized.improvements.length > 0 && (
                              <div className="bg-white rounded p-3 space-y-1.5">
                                <p className="text-xs font-medium text-neutral-600 mb-2">Suggestions:</p>
                                {prompt.optimized.improvements.map((improvement: string, i: number) => (
                                  <div key={i} className="flex items-start gap-2">
                                    <span className="text-primary-500 text-xs mt-0.5">•</span>
                                    <span className="text-xs text-neutral-600">{improvement}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Enhanced Versions */}
                            {prompt.optimized.enhancements && (
                              <div className="mt-3 space-y-2">
                                <details className="group">
                                  <summary className="cursor-pointer text-xs font-medium text-primary-600 hover:text-primary-700 list-none">
                                    <span className="flex items-center gap-1">
                                      View Enhanced Versions
                                      <svg className="w-3 h-3 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                      </svg>
                                    </span>
                                  </summary>
                                  <div className="mt-3 space-y-3 pl-3">
                                    {prompt.optimized.enhancements.clarity_version && (
                                      <div className="border-l-2 border-primary-200 pl-3">
                                        <p className="text-xs font-medium text-neutral-600 mb-1">Clarity Version:</p>
                                        <p className="text-xs text-neutral-700">{prompt.optimized.enhancements.clarity_version}</p>
                                      </div>
                                    )}
                                    {prompt.optimized.enhancements.structured_version && (
                                      <div className="border-l-2 border-primary-200 pl-3">
                                        <p className="text-xs font-medium text-neutral-600 mb-1">Structured Version:</p>
                                        <pre className="text-xs text-neutral-700 whitespace-pre-wrap">{prompt.optimized.enhancements.structured_version}</pre>
                                      </div>
                                    )}
                                    {prompt.optimized.enhancements.detailed_version && (
                                      <div className="border-l-2 border-primary-200 pl-3">
                                        <p className="text-xs font-medium text-neutral-600 mb-1">Detailed Version:</p>
                                        <pre className="text-xs text-neutral-700 whitespace-pre-wrap">{prompt.optimized.enhancements.detailed_version}</pre>
                                      </div>
                                    )}
                                  </div>
                                </details>
                              </div>
                            )}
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
