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

    const videoId = extractVideoId(youtubeUrl);
    if (!videoId) {
      throw new Error('Invalid YouTube URL');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing Supabase configuration');
    }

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

    let transcript = '';
    try {
      transcript = await fetchTranscript(videoId);
    } catch (e) {
      console.error('Transcript fetch failed:', e);
      transcript = '';
    }

    const analysisResult = analyzeN8nWorkflow(videoTitle, transcript, youtubeUrl);
    const extractedPrompts = extractAndOptimizePrompts(transcript);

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
        workflow_nodes: analysisResult.nodes,
        extracted_prompts: extractedPrompts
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
        extractedPrompts,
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
  const pageUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const pageRes = await fetch(pageUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });
  
  if (!pageRes.ok) return '';
  
  const html = await pageRes.text();
  
  const captionMatch = html.match(/"captionTracks":\s*\[(.*?)\]/);
  if (!captionMatch) return '';
  
  const captionUrlMatch = captionMatch[1].match(/"baseUrl":\s*"([^"]+)"/);
  if (!captionUrlMatch) return '';
  
  const captionUrl = captionUrlMatch[1].replace(/\\u0026/g, '&');
  
  const captionRes = await fetch(captionUrl);
  if (!captionRes.ok) return '';
  
  const captionXml = await captionRes.text();
  
  const textMatches = captionXml.matchAll(/<text[^>]*>(.*?)<\/text>/gs);
  const texts: string[] = [];
  for (const match of textMatches) {
    let text = match[1];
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

function analyzeN8nWorkflow(title: string, transcript: string, sourceUrl: string): { prompt: string; nodes: object[] } {
  const content = `${title} ${transcript}`.toLowerCase();
  
  const detectedNodes: object[] = [];
  const nodePatterns: { [key: string]: string[] } = {
    'Webhook': ['webhook', 'trigger', 'http trigger', 'incoming webhook'],
    'HTTP Request': ['http request', 'api call', 'fetch', 'rest api', 'get request', 'post request', 'endpoint'],
    'Set': ['set node', 'set values', 'map data', 'transform', 'mapping'],
    'IF': ['if node', 'condition', 'conditional', 'branch', 'switch', 'routing'],
    'Function': ['function node', 'code node', 'javascript', 'custom code', 'script'],
    'Merge': ['merge', 'combine', 'join data'],
    'Split In Batches': ['batch', 'split', 'loop', 'iterate', 'for each'],
    'Google Sheets': ['google sheets', 'spreadsheet', 'gsheet'],
    'Slack': ['slack', 'slack message', 'slack notification'],
    'OpenAI': ['openai', 'gpt', 'chatgpt', 'ai', 'llm', 'language model', 'claude', 'anthropic'],
    'Email': ['email', 'smtp', 'send email', 'gmail', 'sendgrid'],
    'Airtable': ['airtable', 'airtable base'],
    'Notion': ['notion', 'notion database'],
    'Discord': ['discord', 'discord bot'],
    'Telegram': ['telegram', 'telegram bot'],
    'Schedule': ['schedule', 'cron', 'interval', 'timer', 'scheduled'],
    'Database': ['database', 'postgres', 'mysql', 'mongodb', 'sql', 'supabase'],
    'Wait': ['wait', 'delay', 'pause'],
    'Switch': ['switch', 'router', 'routing'],
    'Execute Workflow': ['sub-workflow', 'execute workflow', 'child workflow'],
  };

  for (const [nodeName, keywords] of Object.entries(nodePatterns)) {
    for (const keyword of keywords) {
      if (content.includes(keyword)) {
        detectedNodes.push({ name: nodeName, detected: keyword });
        break;
      }
    }
  }

  // Detect APIs and services
  const apiPatterns = detectAPIs(content);
  const authRequirements = detectAuthRequirements(content);
  const dataTransformations = detectDataTransformations(content);

  const prompt = generateCleanPrompt(title, detectedNodes, apiPatterns, authRequirements, dataTransformations, transcript, sourceUrl);

  return { prompt, nodes: detectedNodes };
}

function detectAPIs(content: string): string[] {
  const apis: string[] = [];
  const apiKeywords: { [key: string]: string } = {
    'REST API': 'rest api|restful|api endpoint',
    'GraphQL': 'graphql|graph ql',
    'Webhook': 'webhook|callback url',
    'OAuth': 'oauth|authorization',
    'OpenAI API': 'openai api|gpt api|chatgpt api',
    'Stripe API': 'stripe|payment api',
    'Twilio': 'twilio|sms api',
    'SendGrid': 'sendgrid|email api',
    'AWS': 'aws|amazon web services|s3|lambda',
    'Google API': 'google api|google cloud',
  };

  for (const [api, pattern] of Object.entries(apiKeywords)) {
    if (new RegExp(pattern).test(content)) {
      apis.push(api);
    }
  }
  return apis;
}

function detectAuthRequirements(content: string): string[] {
  const auth: string[] = [];
  const authKeywords = [
    { name: 'API Key', pattern: /api.?key|apikey/i },
    { name: 'OAuth 2.0', pattern: /oauth|authorization code|access token/i },
    { name: 'Bearer Token', pattern: /bearer|jwt|json web token/i },
    { name: 'Basic Auth', pattern: /basic auth|username.?password/i },
    { name: 'Credentials', pattern: /credentials|secret|client.?id/i },
  ];

  for (const { name, pattern } of authKeywords) {
    if (pattern.test(content)) {
      auth.push(name);
    }
  }
  return auth;
}

function detectDataTransformations(content: string): string[] {
  const transforms: string[] = [];
  const transformKeywords = [
    { name: 'JSON Parsing', pattern: /json|parse|stringify/i },
    { name: 'Data Mapping', pattern: /map|mapping|transform/i },
    { name: 'Filtering', pattern: /filter|where|condition/i },
    { name: 'Aggregation', pattern: /aggregate|sum|count|group/i },
    { name: 'String Manipulation', pattern: /concat|split|replace|substring/i },
    { name: 'Date Formatting', pattern: /date|timestamp|format/i },
  ];

  for (const { name, pattern } of transformKeywords) {
    if (pattern.test(content)) {
      transforms.push(name);
    }
  }
  return transforms;
}

function generateCleanPrompt(
  title: string,
  nodes: object[],
  apis: string[],
  auth: string[],
  transforms: string[],
  transcript: string,
  sourceUrl: string
): string {
  const nodeNames = nodes.map((n: any) => n.name);
  const hasTrigger = nodeNames.some(n => ['Webhook', 'Schedule'].includes(n));
  const hasProcessing = nodeNames.some(n => ['Set', 'Function', 'IF', 'Merge', 'Split In Batches'].includes(n));
  const hasIntegrations = nodeNames.some(n => !['Webhook', 'Schedule', 'Set', 'Function', 'IF', 'Merge', 'Split In Batches', 'Wait'].includes(n));

  return `================================================================================
n8n WORKFLOW IMPLEMENTATION PROMPT
================================================================================
Source: ${sourceUrl}
Title: ${title}
================================================================================

## 1. WORKFLOW PURPOSE AND OVERVIEW

Create an n8n workflow that replicates the automation demonstrated in the video "${title}".

Primary Objective: Automate the process flow as shown in the video tutorial.
${nodes.length > 0 ? `\nDetected Components: ${nodeNames.join(', ')}` : ''}

--------------------------------------------------------------------------------

## 2. SYSTEM AND AGENT WORKFLOW

### System Workflow Overview
\`\`\`
[TRIGGER] --> [INPUT PROCESSING] --> [CORE LOGIC] --> [OUTPUT/ACTION]
     |              |                     |                  |
     v              v                     v                  v
${hasTrigger ? 'Webhook/Schedule' : 'Manual Trigger'}    ${hasProcessing ? 'Data Transform' : 'Pass-through'}      ${hasIntegrations ? 'API Calls' : 'Logic'}       Result/Notify
\`\`\`

### Agent Workflow Steps
1. INITIALIZATION
   - Receive trigger event or scheduled execution
   - Validate incoming data structure
   - Initialize workflow variables

2. DATA ACQUISITION
   - Fetch required data from sources
   - Parse and normalize input formats
   - Handle missing or malformed data

3. PROCESSING PIPELINE
   - Apply business logic transformations
   - Route data based on conditions
   - Execute parallel processing where applicable

4. INTEGRATION EXECUTION
   - Call external APIs/services
   - Handle rate limits and retries
   - Process API responses

5. OUTPUT DELIVERY
   - Format final results
   - Send notifications/updates
   - Log execution status

### Task Delegation Patterns
- Sequential: Trigger -> Process -> Output
- Parallel: Split data -> Process concurrently -> Merge results
- Conditional: Evaluate -> Route to appropriate handler

### Communication Flows
- Inbound: Webhook receives external data
- Processing: Nodes pass data via $json and $node references
- Outbound: HTTP requests, notifications, database writes

--------------------------------------------------------------------------------

## 3. TRIGGER CONFIGURATION

${hasTrigger ? generateTriggerConfig(nodes) : `Trigger Type: Manual or Webhook (recommended)

Configuration:
- Add Webhook node as entry point
- HTTP Method: POST
- Path: /workflow-trigger
- Response Mode: When Last Node Finishes
- Authentication: Header Auth or None (configure based on security needs)`}

--------------------------------------------------------------------------------

## 4. NODE CONFIGURATIONS AND CONNECTIONS

${generateNodeConnectionsClean(nodes)}

--------------------------------------------------------------------------------

## 5. API ENDPOINTS AND SERVICES

${apis.length > 0 ? apis.map(api => `- ${api}`).join('\n') : '- Configure based on your specific integration requirements'}

Required External Services:
${nodeNames.includes('OpenAI') ? '- OpenAI API (GPT models)\n' : ''}${nodeNames.includes('Google Sheets') ? '- Google Sheets API\n' : ''}${nodeNames.includes('Slack') ? '- Slack API\n' : ''}${nodeNames.includes('Email') ? '- SMTP/Email Service\n' : ''}${nodeNames.includes('Database') ? '- Database Connection\n' : ''}- Add other services as demonstrated in video

--------------------------------------------------------------------------------

## 6. AUTHENTICATION REQUIREMENTS

${auth.length > 0 ? auth.map(a => `- ${a}: Configure in n8n Credentials`).join('\n') : `- API Key: Store in n8n Credentials manager
- OAuth: Set up OAuth2 credentials if required
- Configure all sensitive data as credentials, not hardcoded`}

Security Best Practices:
- Never expose credentials in workflow
- Use environment variables for sensitive data
- Implement proper error handling for auth failures

--------------------------------------------------------------------------------

## 7. DATA TRANSFORMATIONS

${transforms.length > 0 ? transforms.map(t => `- ${t}`).join('\n') : `- JSON parsing and manipulation
- Field mapping between nodes
- Data type conversions`}

Expression Examples:
\`\`\`
{{ $json.fieldName }}           // Access current item field
{{ $node["NodeName"].json }}    // Access specific node output
{{ $items().length }}           // Count items
{{ DateTime.now().toISO() }}    // Current timestamp
\`\`\`

--------------------------------------------------------------------------------

## 8. IMPLEMENTATION PROMPT

Copy the following prompt to implement this workflow:

---

Create an n8n workflow with the following specifications:

WORKFLOW NAME: ${title.replace(/[^a-zA-Z0-9\s]/g, '').substring(0, 50)}

NODES REQUIRED:
${nodes.length > 0 ? nodes.map((n: any, i: number) => `${i + 1}. ${n.name}`).join('\n') : '1. Webhook (trigger)\n2. Set (data processing)\n3. HTTP Request (API calls)\n4. Respond to Webhook (output)'}

WORKFLOW FLOW:
${generateFlowDescription(nodes)}

CONFIGURATION DETAILS:
${generateConfigDetails(nodes)}

ERROR HANDLING:
- Add Error Trigger node to catch failures
- Implement retry logic for HTTP requests (3 retries, exponential backoff)
- Send notification on critical failures

TESTING STEPS:
1. Deploy workflow and copy webhook URL
2. Send test request with sample data
3. Verify each node executes correctly
4. Check output matches expected format

---

${transcript ? `
--------------------------------------------------------------------------------

## REFERENCE: VIDEO TRANSCRIPT

${transcript.substring(0, 3000)}${transcript.length > 3000 ? '\n\n[Transcript truncated...]' : ''}
` : ''}
================================================================================
END OF IMPLEMENTATION PROMPT
================================================================================`;
}

function generateTriggerConfig(nodes: object[]): string {
  const nodeNames = nodes.map((n: any) => n.name);
  
  if (nodeNames.includes('Webhook')) {
    return `Trigger Type: Webhook

Configuration:
- HTTP Method: POST
- Path: /your-workflow-path
- Response Mode: When Last Node Finishes
- Authentication: Configure as needed (Header Auth, Basic Auth, or None)

Example Webhook URL: https://your-n8n-instance.com/webhook/your-workflow-path`;
  }
  
  if (nodeNames.includes('Schedule')) {
    return `Trigger Type: Schedule

Configuration:
- Mode: Interval or Cron
- Interval Example: Every 5 minutes
- Cron Example: 0 9 * * * (daily at 9 AM)`;
  }
  
  return `Trigger Type: Manual/Webhook

Configuration:
- Add appropriate trigger based on use case
- Webhook for external triggers
- Schedule for recurring tasks`;
}

function generateNodeConnectionsClean(nodes: object[]): string {
  if (nodes.length === 0) {
    return `Node Chain:
1. [Trigger] --> 2. [Process] --> 3. [Output]

Configure nodes based on specific workflow requirements from the video.`;
  }

  const nodeNames = nodes.map((n: any) => n.name);
  let config = 'Node Chain:\n';
  
  // Build ordered chain
  const orderedNodes: string[] = [];
  
  // Triggers first
  if (nodeNames.includes('Webhook')) orderedNodes.push('Webhook');
  if (nodeNames.includes('Schedule')) orderedNodes.push('Schedule');
  if (orderedNodes.length === 0) orderedNodes.push('Manual Trigger');
  
  // Processing nodes
  if (nodeNames.includes('Set')) orderedNodes.push('Set');
  if (nodeNames.includes('Function')) orderedNodes.push('Function');
  if (nodeNames.includes('IF')) orderedNodes.push('IF');
  
  // Integration nodes
  const integrations = nodeNames.filter(n => 
    !['Webhook', 'Schedule', 'Set', 'Function', 'IF', 'Merge', 'Split In Batches', 'Wait'].includes(n)
  );
  orderedNodes.push(...integrations);
  
  // Build chain visual
  config += orderedNodes.map((n, i) => `${i + 1}. [${n}]`).join(' --> ');
  config += '\n\nNode Details:\n';
  
  nodes.forEach((node: any, i: number) => {
    config += `\n${i + 1}. ${node.name}
   - Detected keyword: "${node.detected}"
   - Purpose: ${getNodePurpose(node.name)}`;
  });
  
  return config;
}

function getNodePurpose(nodeName: string): string {
  const purposes: { [key: string]: string } = {
    'Webhook': 'Receive incoming HTTP requests',
    'Schedule': 'Trigger workflow on schedule',
    'HTTP Request': 'Make external API calls',
    'Set': 'Transform and map data fields',
    'IF': 'Conditional routing based on data',
    'Function': 'Custom JavaScript logic',
    'Merge': 'Combine data from multiple branches',
    'Split In Batches': 'Process items in batches',
    'OpenAI': 'AI/LLM processing',
    'Google Sheets': 'Read/write spreadsheet data',
    'Slack': 'Send Slack notifications',
    'Email': 'Send email messages',
    'Database': 'Database operations',
    'Notion': 'Notion database operations',
    'Airtable': 'Airtable operations',
    'Discord': 'Discord messaging',
    'Telegram': 'Telegram bot operations',
  };
  return purposes[nodeName] || 'Configure based on requirements';
}

function generateFlowDescription(nodes: object[]): string {
  if (nodes.length === 0) {
    return `1. Trigger receives input
2. Process and transform data
3. Execute main logic
4. Output results`;
  }

  const steps: string[] = [];
  const nodeNames = nodes.map((n: any) => n.name);
  
  if (nodeNames.includes('Webhook') || nodeNames.includes('Schedule')) {
    steps.push('Trigger activates workflow');
  } else {
    steps.push('Manual trigger or webhook starts flow');
  }
  
  if (nodeNames.includes('Set') || nodeNames.includes('Function')) {
    steps.push('Data is processed and transformed');
  }
  
  if (nodeNames.includes('IF')) {
    steps.push('Conditional logic routes data');
  }
  
  const integrations = nodeNames.filter(n => 
    !['Webhook', 'Schedule', 'Set', 'Function', 'IF', 'Merge', 'Split In Batches', 'Wait'].includes(n)
  );
  
  integrations.forEach(int => {
    steps.push(`${int} integration executes`);
  });
  
  steps.push('Workflow completes with output');
  
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
}

function generateConfigDetails(nodes: object[]): string {
  const details: string[] = [];
  
  nodes.forEach((node: any) => {
    switch (node.name) {
      case 'Webhook':
        details.push('- Webhook: POST method, JSON body, configure response');
        break;
      case 'HTTP Request':
        details.push('- HTTP Request: Set URL, method, headers, and body');
        break;
      case 'OpenAI':
        details.push('- OpenAI: Select model (gpt-4/gpt-3.5-turbo), configure prompt');
        break;
      case 'Google Sheets':
        details.push('- Google Sheets: Connect account, select spreadsheet/sheet');
        break;
      case 'Set':
        details.push('- Set: Map input fields to output structure');
        break;
      case 'IF':
        details.push('- IF: Define condition expressions for routing');
        break;
      default:
        details.push(`- ${node.name}: Configure per documentation`);
    }
  });
  
  if (details.length === 0) {
    details.push('- Configure each node based on video demonstration');
  }
  
  return details.join('\n');
}

function extractAndOptimizePrompts(transcript: string): any[] {
  if (!transcript || transcript.length < 50) {
    return [];
  }

  const extractedPrompts: any[] = [];
  const foundTexts = new Set<string>();

  // DIRECT PROMPT EXTRACTION - Find actual prompts spoken in the video
  // These patterns capture the literal text that would be entered into n8n nodes
  
  // Pattern 1: "You are..." role definitions (very common in AI nodes)
  const youArePattern = /you are (?:an? )?([^.]+(?:that|which|who)[^.]+\.[^.]*(?:\d\)|[a-z]\)|[-•])[^.]+)/gi;
  let matches = transcript.matchAll(youArePattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'system_message', match.index || 0);
  }

  // Pattern 2: Multi-sentence AI instructions starting with "You are"
  const youAreMulti = /you are (?:an? )?[a-z]+ (?:assistant|agent|expert|analyst|helper|bot)[^.]*\.[^]*?(?:return|respond|output|provide|give)[^.]*\./gi;
  matches = transcript.matchAll(youAreMulti);
  for (const match of matches) {
    if (match[0].length >= 50 && match[0].length <= 1500) {
      addPrompt(match[0], 'OpenAI', 'system_message', match.index || 0);
    }
  }

  // Pattern 3: Analyze/Extract/Process instructions
  const analyzePattern = /(?:analyze|extract|process|summarize|classify|categorize|evaluate|review|parse|identify) (?:the |this |following )?[^.]+(?:and |then )?(?:return|provide|output|extract|identify|list|give)[^.]+/gi;
  matches = transcript.matchAll(analyzePattern);
  for (const match of matches) {
    if (match[0].length >= 30) {
      addPrompt(match[0], 'OpenAI', 'user_message', match.index || 0);
    }
  }

  // Pattern 4: Numbered list instructions (1) 2) 3) or 1. 2. 3.)
  const numberedPattern = /(?:extract|analyze|identify|return|provide|list|give me)[^.]*(?:\d[\.\)][^.]+){2,}/gi;
  matches = transcript.matchAll(numberedPattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'user_message', match.index || 0);
  }

  // Pattern 5: "Given/Based on" context prompts
  const givenPattern = /(?:given|based on|using|from) (?:the |this |following )?(?:data|input|text|content|information|transcript|audio|message)[^.]+(?:extract|analyze|identify|return|provide|summarize|classify)[^.]+/gi;
  matches = transcript.matchAll(givenPattern);
  for (const match of matches) {
    if (match[0].length >= 40) {
      addPrompt(match[0], 'OpenAI', 'user_message', match.index || 0);
    }
  }

  // Pattern 6: JSON/structured output requests
  const jsonPattern = /(?:return|respond|output|provide|give)[^.]*(?:json|structured|formatted|as an? (?:object|array|list))[^.]+/gi;
  matches = transcript.matchAll(jsonPattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'output_format', match.index || 0);
  }

  // Pattern 7: Task-specific AI instructions
  const taskPattern = /(?:your task is to|you (?:need|should|must|will) (?:to )?)[^.]+(?:and |then )?[^.]+/gi;
  matches = transcript.matchAll(taskPattern);
  for (const match of matches) {
    if (match[0].length >= 30) {
      addPrompt(match[0], 'AI Agent', 'instructions', match.index || 0);
    }
  }

  // Pattern 8: Classification prompts
  const classifyPattern = /classify (?:this |the |each )?[^.]+(?:as |into |categories)[^.]+/gi;
  matches = transcript.matchAll(classifyPattern);
  for (const match of matches) {
    addPrompt(match[0], 'Text Classifier', 'classifier_prompt', match.index || 0);
  }

  // Pattern 9: Sentiment analysis
  const sentimentPattern = /(?:sentiment|emotion|tone|mood)[^.]+(?:positive|negative|neutral|analyze|detect|identify)[^.]+/gi;
  matches = transcript.matchAll(sentimentPattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'sentiment_prompt', match.index || 0);
  }

  // Pattern 10: Action items / key points extraction
  const actionPattern = /(?:action items|key (?:points|topics|takeaways|decisions)|important (?:points|information|details))[^.]*(?:extract|identify|list|find|pull out)[^.]+/gi;
  matches = transcript.matchAll(actionPattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'extraction_prompt', match.index || 0);
  }

  // Pattern 11: System prompt definitions mentioned explicitly
  const sysPromptPattern = /(?:system (?:prompt|message)|prompt (?:is|says|reads|contains))[:\s]+([^.]+(?:\.[^.]+){0,3})/gi;
  matches = transcript.matchAll(sysPromptPattern);
  for (const match of matches) {
    if (match[1] && match[1].length >= 20) {
      addPrompt(match[1].trim(), 'OpenAI', 'system_message', match.index || 0);
    }
  }

  // Pattern 12: AI response format specifications
  const formatPattern = /(?:format|structure) (?:the |your )?(?:response|output|answer)[^.]+(?:like|as|with|using)[^.]+/gi;
  matches = transcript.matchAll(formatPattern);
  for (const match of matches) {
    addPrompt(match[0], 'OpenAI', 'format_instruction', match.index || 0);
  }

  // Helper function to add prompts with deduplication
  function addPrompt(text: string, nodeType: string, field: string, position: number) {
    const cleaned = text.trim()
      .replace(/\s+/g, ' ')
      .replace(/^(so |and |then |now |okay |alright |um |uh )/gi, '');
    
    if (cleaned.length < 25) return;
    
    const normalized = cleaned.toLowerCase().substring(0, 80);
    if (foundTexts.has(normalized)) return;
    
    // Check it's not just filler/navigation text
    if (/^(click|go to|open|select|drag|here we|let me|i'm going|we're going)/i.test(cleaned)) return;
    
    foundTexts.add(normalized);
    
    extractedPrompts.push({
      original: capitalizeFirst(cleaned),
      nodeType,
      field,
      context: extractContext(transcript, position, 100),
      optimized: {
        text: cleaned,
        quality_score: calculateRawPromptQuality(cleaned),
        n8n_optimized: cleaned,
        improvements: getPromptImprovements(cleaned),
        enhancements: null
      }
    });
  }

  function capitalizeFirst(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function calculateRawPromptQuality(prompt: string): number {
    let score = 60;
    if (prompt.length >= 100) score += 10;
    if (prompt.length >= 200) score += 10;
    if (/\d[\.\)]/.test(prompt)) score += 10; // Has numbered list
    if (/json|structured|format/i.test(prompt)) score += 10;
    if (/extract|analyze|classify|identify/i.test(prompt)) score += 5;
    return Math.min(100, score);
  }

  function getPromptImprovements(prompt: string): string[] {
    const improvements: string[] = [];
    if (!/\{\{/.test(prompt)) improvements.push('Add {{$json.field}} for dynamic n8n data');
    if (!/json|format/i.test(prompt)) improvements.push('Specify output format (e.g., JSON)');
    if (prompt.length < 100) improvements.push('Add more specific instructions');
    return improvements;
  }

  // Sort by quality and return top prompts
  extractedPrompts.sort((a, b) => (b.optimized?.quality_score || 0) - (a.optimized?.quality_score || 0));
  
  return extractedPrompts.slice(0, 10);
}

function detectPromptPurpose(prompt: string, transcript: string): string {
  const lower = prompt.toLowerCase();
  const ctx = transcript.toLowerCase();
  
  if (lower.includes('classify') || lower.includes('categorize')) return 'Data Classification';
  if (lower.includes('extract') || lower.includes('parse')) return 'Data Extraction';
  if (lower.includes('summarize') || lower.includes('summary')) return 'Summarization';
  if (lower.includes('translate') || lower.includes('translation')) return 'Translation';
  if (lower.includes('generate') || lower.includes('create') || lower.includes('write')) return 'Content Generation';
  if (lower.includes('respond') || lower.includes('reply') || lower.includes('answer')) return 'Response Generation';
  if (lower.includes('analyze') || lower.includes('analysis')) return 'Analysis';
  if (lower.includes('convert') || lower.includes('transform')) return 'Data Transformation';
  if (ctx.includes('email') || ctx.includes('slack') || ctx.includes('message')) return 'Communication Processing';
  if (ctx.includes('lead') || ctx.includes('customer') || ctx.includes('crm')) return 'CRM/Lead Processing';
  return 'General AI Processing';
}

function optimizeN8nPrompt(prompt: string, nodeType: string, field: string): any {
  const original = prompt.trim();
  let optimized = original;
  const suggestions: string[] = [];
  
  // Node-specific optimizations
  if (nodeType === 'OpenAI' || nodeType === 'Claude') {
    if (field === 'system_message') {
      if (!optimized.match(/^you are|^as an?/i)) {
        suggestions.push('Start system prompt with role definition (e.g., "You are...")');  
      }
      if (!optimized.match(/format|output|respond|return/i)) {
        suggestions.push('Add output format specification');
      }
    }
    if (!optimized.match(/{{|\$json|\$input/)) {
      suggestions.push('Consider using n8n expressions for dynamic data (e.g., {{$json.field}})');
    }
  }
  
  if (nodeType === 'AI Agent') {
    if (!optimized.match(/tool|function|action/i)) {
      suggestions.push('Define available tools/actions for the agent');
    }
    if (!optimized.match(/step|process|workflow/i)) {
      suggestions.push('Add step-by-step instructions for complex tasks');
    }
  }

  // General optimizations for n8n
  if (optimized.length < 50) {
    suggestions.push('Add more context and specific instructions');
  }
  if (!optimized.match(/json|structured|format/i)) {
    suggestions.push('Consider specifying JSON output format for easier data handling in n8n');
  }

  return {
    text: optimized,
    improvements: suggestions.slice(0, 5),
    quality_score: calculateN8nPromptQuality(optimized, nodeType),
    word_count: optimized.split(/\s+/).length,
    nodeType,
    field,
    n8n_optimized: generateN8nOptimizedPrompt(optimized, nodeType, field),
    enhancements: generateN8nEnhancements(optimized, nodeType, field)
  };
}

function calculateN8nPromptQuality(prompt: string, nodeType: string): number {
  let score = 50;
  const wordCount = prompt.split(/\s+/).length;
  
  // Length scoring
  if (wordCount >= 30 && wordCount <= 150) score += 15;
  else if (wordCount >= 15 && wordCount < 30) score += 10;
  
  // n8n specific features
  if (prompt.match(/{{|\$json|\$input|\$node/)) score += 15; // Uses n8n expressions
  if (prompt.match(/json|structured|format/i)) score += 10; // Output format
  if (prompt.match(/step|first|1\.|then|next/i)) score += 10; // Structure
  if (prompt.match(/you are|act as|role/i)) score += 10; // Role definition
  if (prompt.match(/must|should|always|never/i)) score += 5; // Constraints
  if (prompt.match(/example|such as|like/i)) score += 5; // Examples
  
  return Math.min(100, Math.max(0, score));
}

function generateN8nOptimizedPrompt(prompt: string, nodeType: string, field: string): string {
  let enhanced = prompt.trim();
  
  if (nodeType === 'OpenAI' || nodeType === 'Claude') {
    if (field === 'system_message' && !enhanced.match(/^you are/i)) {
      enhanced = `You are an AI assistant. ${enhanced}`;
    }
    if (!enhanced.includes('{{')) {
      enhanced += '\n\nInput data: {{$json}}';
    }
  }
  
  if (!enhanced.match(/respond|output|return|format/i)) {
    enhanced += '\n\nRespond in valid JSON format.';
  }
  
  return enhanced;
}

function generateN8nEnhancements(prompt: string, nodeType: string, field: string): any {
  const clean = prompt.trim();
  
  return {
    clarity_version: enhanceClarity(clean),
    structured_version: `## ${nodeType} Node - ${field}\n\n${enhanceStructure(clean, 'instruction')}\n\n### n8n Integration\n- Use \$json to access input data\n- Output should be JSON for downstream nodes`,
    n8n_ready_version: generateN8nOptimizedPrompt(clean, nodeType, field),
    detailed_version: enhanceDetail(clean, 'instruction')
  };
}

function extractContext(transcript: string, position: number, contextLength: number = 100): string {
  const start = Math.max(0, position - contextLength);
  const end = Math.min(transcript.length, position + contextLength);
  let context = transcript.substring(start, end).trim();
  
  if (start > 0) context = '...' + context;
  if (end < transcript.length) context = context + '...';
  
  return context;
}

function optimizePrompt(prompt: string, type: string): any {
  const original = prompt.trim();
  let optimized = original;
  const suggestions: string[] = [];
  
  // Optimization strategies based on type
  if (type === 'system') {
    // System prompts: Make more specific and structured
    if (!optimized.match(/you are|act as|role:/i)) {
      optimized = `You are ${optimized}`;
      suggestions.push('Added clear role definition');
    }
    if (optimized.length < 100) {
      suggestions.push('Consider adding: specific capabilities, constraints, and output format');
    }
  } else if (type === 'instruction') {
    // Instruction prompts: Add clarity and structure
    if (!optimized.match(/step|first|1\.|list|format/i)) {
      suggestions.push('Consider breaking into steps or adding structure');
    }
    if (!optimized.match(/format|output|structure|return/i)) {
      suggestions.push('Specify desired output format');
    }
  } else if (type === 'question') {
    // Question prompts: Convert to clear instructions
    optimized = optimized
      .replace(/^(?:how to|can you|please|could you)\s+/i, '')
      .replace(/\?$/, '');
    if (!optimized.match(/^[A-Z]/)) {
      optimized = optimized.charAt(0).toUpperCase() + optimized.slice(1);
    }
    suggestions.push('Converted question to direct instruction');
  }

  // General optimizations
  const improvements: string[] = [];
  
  // Check for specificity
  if (!optimized.match(/specific|detailed|exactly|precisely|must|should/i)) {
    improvements.push('Add specificity markers');
  }
  
  // Check for constraints
  if (!optimized.match(/within|limit|maximum|minimum|between|no more than/i) && optimized.length < 150) {
    improvements.push('Consider adding constraints or limits');
  }
  
  // Check for examples
  if (!optimized.match(/example|such as|like|for instance/i) && optimized.length < 150) {
    improvements.push('Add examples for clarity');
  }

  // Check for context
  if (!optimized.match(/context|background|given|considering/i) && type !== 'system') {
    improvements.push('Provide relevant context');
  }

  suggestions.push(...improvements);

  return {
    text: optimized,
    improvements: suggestions.slice(0, 5),
    quality_score: calculatePromptQuality(optimized),
    word_count: optimized.split(/\s+/).length,
    enhancements: generateEnhancements(optimized, type)
  };
}

function calculatePromptQuality(prompt: string): number {
  let score = 50; // Base score
  
  // Length check (optimal: 50-200 words)
  const wordCount = prompt.split(/\s+/).length;
  if (wordCount >= 50 && wordCount <= 200) score += 20;
  else if (wordCount >= 20 && wordCount < 50) score += 10;
  else if (wordCount > 200) score += 5;
  
  // Specificity indicators
  if (prompt.match(/specific|exactly|precisely|detailed/i)) score += 10;
  
  // Structure indicators
  if (prompt.match(/step|first|1\.|list|format/i)) score += 10;
  
  // Context indicators
  if (prompt.match(/context|background|given|considering/i)) score += 10;
  
  // Constraint indicators
  if (prompt.match(/within|limit|maximum|minimum|must|should/i)) score += 10;
  
  // Example indicators
  if (prompt.match(/example|such as|like|for instance/i)) score += 10;
  
  // Output specification
  if (prompt.match(/output|return|format|structure|respond with/i)) score += 10;
  
  // Clarity (penalize vague words)
  if (prompt.match(/maybe|might|could|possibly|perhaps/i)) score -= 10;
  
  return Math.min(100, Math.max(0, score));
}

function generateEnhancements(prompt: string, type: string): any {
  const enhanced = {
    clarity_version: enhanceClarity(prompt),
    structured_version: enhanceStructure(prompt, type),
    detailed_version: enhanceDetail(prompt, type)
  };
  
  return enhanced;
}

function enhanceClarity(prompt: string): string {
  let enhanced = prompt;
  
  // Remove filler words
  enhanced = enhanced.replace(/\b(um|uh|like|you know|basically|actually|just)\b/gi, '');
  
  // Clean up spacing
  enhanced = enhanced.replace(/\s+/g, ' ').trim();
  
  // Ensure proper capitalization
  enhanced = enhanced.charAt(0).toUpperCase() + enhanced.slice(1);
  
  // Add period if missing
  if (!enhanced.match(/[.!?]$/)) {
    enhanced += '.';
  }
  
  return enhanced;
}

function enhanceStructure(prompt: string, type: string): string {
  const clean = enhanceClarity(prompt);
  
  if (type === 'instruction') {
    return `Task: ${clean}\n\nRequirements:\n- Follow best practices\n- Ensure clarity and completeness\n- Provide structured output`;
  } else if (type === 'system') {
    return `Role: ${clean}\n\nGuidelines:\n- Maintain consistency\n- Be specific and accurate\n- Follow instructions precisely`;
  } else {
    return `Objective: ${clean}\n\nApproach:\n- Break down into clear steps\n- Consider all requirements\n- Deliver quality results`;
  }
}

function enhanceDetail(prompt: string, type: string): string {
  const clean = enhanceClarity(prompt);
  
  const additions = [
    '\n\nContext: Provide relevant background information',
    '\n\nConstraints: Specify any limitations or requirements',
    '\n\nExpected Output: Define the desired format and structure',
    '\n\nExamples: Include sample inputs/outputs if applicable'
  ];
  
  return clean + additions.join('');
}
