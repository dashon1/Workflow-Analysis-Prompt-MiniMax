Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { youtubeUrl } = await req.json();

    if (!youtubeUrl) {
      throw new Error('YouTube URL is required');
    }

    // Extract video ID
    const videoId = extractVideoId(youtubeUrl);
    if (!videoId) {
      throw new Error('Invalid YouTube URL');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing Supabase configuration');
    }

    // Fetch video info from YouTube oEmbed API
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const oembedRes = await fetch(oembedUrl);
    
    let videoTitle = 'Unknown Title';
    let channelName = 'Unknown Channel';
    let thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;

    if (oembedRes.ok) {
      const oembedData = await oembedRes.json();
      videoTitle = oembedData.title || videoTitle;
      channelName = oembedData.author_name || channelName;
      thumbnailUrl = oembedData.thumbnail_url || thumbnailUrl;
    }

    // Fetch transcript using YouTube transcript API
    let transcript = '';
    try {
      transcript = await fetchTranscript(videoId);
    } catch (e) {
      console.error('Transcript fetch failed:', e);
      transcript = '';
    }

    // Analyze the video content and generate n8n workflow prompt
    const analysisResult = analyzeN8nWorkflow(videoTitle, transcript);

    // Save to database
    const insertRes = await fetch(`${supabaseUrl}/rest/v1/video_analyses`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${serviceRoleKey}`,
        'apikey': serviceRoleKey,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({
        youtube_url: youtubeUrl,
        video_title: videoTitle,
        channel_name: channelName,
        thumbnail_url: thumbnailUrl,
        generated_prompt: analysisResult.prompt,
        workflow_nodes: analysisResult.nodes
      })
    });

    if (!insertRes.ok) {
      const errText = await insertRes.text();
      throw new Error(`Database insert failed: ${errText}`);
    }

    const savedData = await insertRes.json();

    return new Response(JSON.stringify({
      data: {
        id: savedData[0].id,
        videoTitle,
        channelName,
        thumbnailUrl,
        generatedPrompt: analysisResult.prompt,
        workflowNodes: analysisResult.nodes,
        createdAt: savedData[0].created_at
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Analysis error:', error);
    return new Response(JSON.stringify({
      error: { code: 'ANALYSIS_FAILED', message: error.message }
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\s?]+)/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function fetchTranscript(videoId: string): Promise<string> {
  // Fetch YouTube page to get transcript data
  const pageUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const pageRes = await fetch(pageUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });
  
  if (!pageRes.ok) return '';
  
  const html = await pageRes.text();
  
  // Extract captions URL from page data
  const captionMatch = html.match(/"captionTracks":\s*\[(.*?)\]/);
  if (!captionMatch) return '';
  
  const captionUrlMatch = captionMatch[1].match(/"baseUrl":\s*"([^"]+)"/);
  if (!captionUrlMatch) return '';
  
  const captionUrl = captionUrlMatch[1].replace(/\\u0026/g, '&');
  
  // Fetch caption data
  const captionRes = await fetch(captionUrl);
  if (!captionRes.ok) return '';
  
  const captionXml = await captionRes.text();
  
  // Parse transcript from XML using regex (no DOMParser in Deno)
  const textMatches = captionXml.matchAll(/<text[^>]*>(.*?)<\/text>/gs);
  const texts: string[] = [];
  for (const match of textMatches) {
    let text = match[1];
    // Decode HTML entities
    text = text.replace(/&amp;/g, '&')
               .replace(/&lt;/g, '<')
               .replace(/&gt;/g, '>')
               .replace(/&quot;/g, '"')
               .replace(/&#39;/g, "'")
               .replace(/\n/g, ' ');
    texts.push(text);
  }
  
  return texts.join(' ');
}

function analyzeN8nWorkflow(title: string, transcript: string): { prompt: string; nodes: object[] } {
  const content = `${title} ${transcript}`.toLowerCase();
  
  // Detect n8n nodes and patterns
  const detectedNodes: object[] = [];
  const nodePatterns: { [key: string]: string[] } = {
    'Webhook': ['webhook', 'trigger', 'http trigger', 'incoming webhook'],
    'HTTP Request': ['http request', 'api call', 'fetch', 'rest api', 'get request', 'post request'],
    'Set': ['set node', 'set values', 'map data', 'transform'],
    'IF': ['if node', 'condition', 'conditional', 'branch', 'switch'],
    'Function': ['function node', 'code node', 'javascript', 'custom code'],
    'Merge': ['merge', 'combine', 'join data'],
    'Split In Batches': ['batch', 'split', 'loop', 'iterate'],
    'Google Sheets': ['google sheets', 'spreadsheet', 'gsheet'],
    'Slack': ['slack', 'slack message', 'slack notification'],
    'OpenAI': ['openai', 'gpt', 'chatgpt', 'ai', 'llm', 'language model'],
    'Email': ['email', 'smtp', 'send email', 'gmail'],
    'Airtable': ['airtable', 'airtable base'],
    'Notion': ['notion', 'notion database'],
    'Discord': ['discord', 'discord bot'],
    'Telegram': ['telegram', 'telegram bot'],
    'Schedule': ['schedule', 'cron', 'interval', 'timer'],
    'Database': ['database', 'postgres', 'mysql', 'mongodb', 'sql'],
  };

  for (const [nodeName, keywords] of Object.entries(nodePatterns)) {
    for (const keyword of keywords) {
      if (content.includes(keyword)) {
        detectedNodes.push({ name: nodeName, detected: keyword });
        break;
      }
    }
  }

  // Generate comprehensive implementation prompt
  const nodesList = detectedNodes.map((n: any) => n.name).join(', ');
  
  let prompt = `# n8n Workflow Implementation Guide

## Overview
Based on the video "${title}", here is a detailed implementation guide for recreating this n8n workflow.

## Detected Components
${detectedNodes.length > 0 ? detectedNodes.map((n: any) => `- **${n.name}** (detected from: "${n.detected}")`).join('\n') : '- No specific n8n nodes detected. Manual configuration required.'}

## Step-by-Step Implementation

### 1. Initial Setup
- Open n8n (self-hosted or n8n.cloud)
- Create a new workflow
- Name it appropriately based on the workflow purpose

### 2. Workflow Structure
${generateWorkflowSteps(detectedNodes)}

### 3. Node Configuration Details
${generateNodeConfigs(detectedNodes)}

### 4. Testing Recommendations
- Test each node individually before connecting
- Use test data that matches your expected input format
- Check execution logs for any errors
- Verify data transformations at each step

### 5. Best Practices
- Add error handling nodes for production use
- Use environment variables for sensitive credentials
- Document your workflow with sticky notes
- Set up proper retry logic for external API calls

## Raw Transcript Reference
${transcript ? transcript.substring(0, 2000) + (transcript.length > 2000 ? '...' : '') : 'No transcript available. Please review the video manually for detailed instructions.'}
`;

  return { prompt, nodes: detectedNodes };
}

function generateWorkflowSteps(nodes: object[]): string {
  if (nodes.length === 0) {
    return `1. **Start Trigger**: Add your desired trigger node (Webhook, Schedule, or Manual)
2. **Data Processing**: Add nodes for your specific use case
3. **Output**: Configure your output destination`;
  }

  let steps = '';
  let stepNum = 1;
  
  // Check for triggers first
  const triggers = nodes.filter((n: any) => ['Webhook', 'Schedule'].includes(n.name));
  if (triggers.length > 0) {
    steps += `${stepNum}. **Trigger**: Start with ${triggers.map((t: any) => t.name).join(' or ')} node\n`;
    stepNum++;
  } else {
    steps += `${stepNum}. **Trigger**: Add a trigger node (Webhook recommended for API-driven workflows)\n`;
    stepNum++;
  }

  // Processing nodes
  const processingNodes = nodes.filter((n: any) => ['Set', 'Function', 'IF', 'Merge', 'Split In Batches'].includes(n.name));
  if (processingNodes.length > 0) {
    steps += `${stepNum}. **Data Processing**: Use ${processingNodes.map((p: any) => p.name).join(', ')} for data transformation\n`;
    stepNum++;
  }

  // Integration nodes
  const integrations = nodes.filter((n: any) => !['Webhook', 'Schedule', 'Set', 'Function', 'IF', 'Merge', 'Split In Batches'].includes(n.name));
  for (const integration of integrations) {
    steps += `${stepNum}. **${(integration as any).name}**: Configure ${(integration as any).name} integration\n`;
    stepNum++;
  }

  return steps;
}

function generateNodeConfigs(nodes: object[]): string {
  if (nodes.length === 0) {
    return 'Configure nodes based on your specific requirements. Refer to n8n documentation for detailed node setup.';
  }

  const configs: { [key: string]: string } = {
    'Webhook': `**Webhook Node**:
- HTTP Method: POST (or GET based on your needs)
- Path: /your-webhook-path
- Authentication: Configure if needed`,
    'HTTP Request': `**HTTP Request Node**:
- Method: Set based on API requirements
- URL: Your target API endpoint
- Authentication: Add API key or OAuth as needed
- Headers: Set Content-Type and other required headers`,
    'Set': `**Set Node**:
- Mode: Manual Mapping or JSON
- Map your input fields to output fields
- Use expressions for dynamic values`,
    'IF': `**IF Node**:
- Add conditions to route data
- Configure true/false branches
- Use expressions like {{ $json.field }} for comparisons`,
    'Function': `**Function Node**:
- Write JavaScript code for custom logic
- Access input data via items
- Return modified items array`,
    'OpenAI': `**OpenAI Node**:
- Resource: Chat or Text
- Model: gpt-4 or gpt-3.5-turbo
- Configure your prompt template
- Set temperature and max tokens`,
    'Google Sheets': `**Google Sheets Node**:
- Connect your Google account
- Select spreadsheet and sheet
- Choose operation (Read/Append/Update)`,
    'Slack': `**Slack Node**:
- Connect Slack workspace
- Select channel
- Configure message format`,
    'Schedule': `**Schedule Trigger**:
- Set interval (minutes, hours, days)
- Configure cron expression for complex schedules`,
  };

  return nodes.map((n: any) => configs[n.name] || `**${n.name}**: Configure according to n8n documentation`).join('\n\n');
}
