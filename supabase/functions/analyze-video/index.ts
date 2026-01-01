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
    const { youtubeUrl, manualTranscript } = await req.json();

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

    // Use manual transcript if provided, otherwise try to fetch
    let transcript = '';
    if (manualTranscript && manualTranscript.trim().length > 50) {
      transcript = manualTranscript.trim();
      console.log('Using manual transcript:', transcript.length, 'characters');
    } else {
      try {
        transcript = await fetchTranscript(videoId);
      } catch (e) {
        console.error('Transcript fetch failed:', e);
        transcript = '';
      }
    }

    const analysisResult = analyzeN8nWorkflow(videoTitle, transcript, youtubeUrl);
    let extractedPrompts = extractAndOptimizePrompts(transcript);
    
    // If no prompts found, generate context-aware prompts
    if (extractedPrompts.length === 0) {
      const workflowAnalysis = analyzeWorkflowPurpose(videoTitle, transcript, analysisResult.nodes);
      extractedPrompts = generateExtractedPromptsFormat(workflowAnalysis, analysisResult.nodes);
    }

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
  // Method 1: Use RapidAPI YouTube Transcript
  try {
    const rapidApiKey = Deno.env.get('RAPIDAPI_KEY');
    if (rapidApiKey) {
      const url = `https://youtube-transcriptor.p.rapidapi.com/transcript?video_id=${videoId}&lang=en`;
      const res = await fetch(url, {
        headers: {
          'X-RapidAPI-Key': rapidApiKey,
          'X-RapidAPI-Host': 'youtube-transcriptor.p.rapidapi.com'
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data)) {
          const texts = data.map((item: any) => item.text || item.subtitle || '').filter((t: string) => t);
          if (texts.length > 0) {
            console.log(`RapidAPI success: ${texts.length} segments`);
            return texts.join(' ');
          }
        }
      }
    }
  } catch (e) {
    console.error('RapidAPI method failed:', e);
  }

  // Method 2: Scrape YouTube for auto-generated captions via video info
  try {
    const infoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(infoUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': 'CONSENT=YES+1'
      }
    });
    
    if (res.ok) {
      const html = await res.text();
      
      // Find ytInitialPlayerResponse in the HTML
      const startMarker = 'var ytInitialPlayerResponse = ';
      const startIdx = html.indexOf(startMarker);
      if (startIdx !== -1) {
        const jsonStart = startIdx + startMarker.length;
        let braceCount = 0;
        let jsonEnd = jsonStart;
        for (let i = jsonStart; i < html.length; i++) {
          if (html[i] === '{') braceCount++;
          if (html[i] === '}') braceCount--;
          if (braceCount === 0) {
            jsonEnd = i + 1;
            break;
          }
        }
        
        const jsonStr = html.substring(jsonStart, jsonEnd);
        const playerData = JSON.parse(jsonStr);
        
        const captionTracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        if (captionTracks && captionTracks.length > 0) {
          // Prefer English manual captions, then English auto, then any
          let track = captionTracks.find((c: any) => c.languageCode === 'en' && !c.kind);
          if (!track) track = captionTracks.find((c: any) => c.languageCode === 'en');
          if (!track) track = captionTracks[0];
          
          if (track?.baseUrl) {
            let captionUrl = track.baseUrl;
            if (!captionUrl.includes('fmt=')) captionUrl += '&fmt=srv3';
            
            const captionRes = await fetch(captionUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
              }
            });
            
            if (captionRes.ok) {
              const xml = await captionRes.text();
              const texts: string[] = [];
              const textMatches = xml.matchAll(/<text[^>]*>([^<]*)<\/text>/gs);
              for (const match of textMatches) {
                const t = match[1]
                  .replace(/&amp;/g, '&')
                  .replace(/&#39;/g, "'")
                  .replace(/&quot;/g, '"')
                  .replace(/&lt;/g, '<')
                  .replace(/&gt;/g, '>')
                  .trim();
                if (t) texts.push(t);
              }
              if (texts.length > 0) {
                console.log(`YouTube scrape success: ${texts.length} segments`);
                return texts.join(' ');
              }
            }
          }
        }
      }
    }
  } catch (e) {
    console.error('YouTube scrape failed:', e);
  }

  // Method 3: Try YouTube oEmbed + timedtext API
  try {
    const timedtextUrl = `https://video.google.com/timedtext?lang=en&v=${videoId}`;
    const res = await fetch(timedtextUrl);
    if (res.ok) {
      const xml = await res.text();
      if (xml.includes('<text')) {
        const texts: string[] = [];
        const matches = xml.matchAll(/<text[^>]*>([^<]*)<\/text>/gs);
        for (const m of matches) {
          if (m[1]) texts.push(m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'"));
        }
        if (texts.length > 0) {
          console.log(`Timedtext success: ${texts.length} segments`);
          return texts.join(' ');
        }
      }
    }
  } catch (e) {
    console.error('Timedtext method failed:', e);
  }

  console.log('All transcript methods failed for video:', videoId);
  return '';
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
  const aiPrompts = extractAIPromptsFromTranscript(transcript);
  const workflowAnalysis = analyzeWorkflowPurpose(title, transcript, nodes);
  const nodeNames = nodes.map((n: any) => n.name);
  
  let output = `================================================================================
n8N WORKFLOW IMPLEMENTATION PROMPT
================================================================================
Source: ${sourceUrl}
Title: ${title}
================================================================================

## 1. WORKFLOW PURPOSE AND OVERVIEW

Create an n8n workflow that replicates the automation demonstrated in the video "${title}".

**Primary Objective**: ${workflowAnalysis.purpose}
**Workflow Category**: ${workflowAnalysis.category.replace('_', ' ').toUpperCase()}
**Input Type**: ${workflowAnalysis.inputType}
**Expected Output**: ${workflowAnalysis.outputType}

## 2. SYSTEM AND AGENT WORKFLOW

### System Workflow Overview
\`\`\`
${generateWorkflowDiagram(nodes)}
\`\`\`

### Agent Workflow Steps
${generateAgentWorkflowSteps(nodes, workflowAnalysis)}

## 3. TRIGGER CONFIGURATION

${generateTriggerConfig(nodes)}

## 4. NODE CONFIGURATIONS AND CONNECTIONS

${generateNodeConnectionsClean(nodes)}

### Configuration Details
${generateConfigDetails(nodes)}

## 5. API ENDPOINTS/SERVICES

${apis.length > 0 ? apis.map(api => `• ${api}`).join('\n') : '• No specific APIs detected - configure based on workflow requirements'}

## 6. AUTHENTICATION REQUIREMENTS

${auth.length > 0 ? auth.map(a => `• ${a}: Configure credentials in n8n`).join('\n') : '• Review video for specific authentication requirements\n• Common: API Keys, OAuth 2.0, Bearer Tokens'}

## 7. DATA TRANSFORMATIONS

${transforms.length > 0 ? transforms.map(t => `• ${t}`).join('\n') : '• JSON Parsing: Handle API responses\n• Data Mapping: Transform fields between nodes\n• Filtering: Apply conditions as needed'}

## 8. N8N AI AGENT PROMPTS

`;

  if (aiPrompts.length > 0) {
    output += `### Extracted Prompts from Video (${aiPrompts.length} found)\n\n`;
    aiPrompts.forEach((prompt, index) => {
      output += `#### ${prompt.nodeType} Node Prompt ${index + 1}:\n\`\`\`\n${prompt.text}\n\`\`\`\n\n`;
    });
  } else {
    output += `### Generated Prompts (based on workflow analysis)\n\n`;
    output += `*No specific prompts were found in the video transcript. Here are AI prompts tailored for this workflow:*\n\n`;
    output += generateContextAwarePrompts(workflowAnalysis, nodes);
  }

  // Generate n8n workflow JSON
  const workflowJson = generateN8nWorkflowJson(title, nodes, aiPrompts, workflowAnalysis);

  output += `
## 9. N8N WORKFLOW JSON (DIRECT IMPORT)

Copy this JSON and import directly into n8n (Settings → Import from JSON):

\`\`\`json
${JSON.stringify(workflowJson, null, 2)}
\`\`\`

## 10. QUICK START IMPLEMENTATION

Copy this prompt to start building your n8n workflow:

---
Build an n8n workflow for: "${title}"

**Trigger**: ${nodeNames.includes('Webhook') ? 'Webhook' : nodeNames.includes('Schedule') ? 'Schedule Trigger' : 'Manual/Webhook Trigger'}

**Nodes Required**: ${nodeNames.length > 0 ? nodeNames.join(' → ') : 'Configure based on requirements'}

**Key Steps**:
${generateFlowDescription(nodes)}

**Data Flow**: ${workflowAnalysis.inputType} → Processing → ${workflowAnalysis.outputType}
---

================================================================================
END OF IMPLEMENTATION PROMPT
================================================================================`;

  return output;
}

function generateWorkflowDiagram(nodes: object[]): string {
  const nodeNames = nodes.map((n: any) => n.name);
  if (nodeNames.length === 0) {
    return '[Trigger] → [Process] → [Transform] → [Output]';
  }
  
  const orderedNodes: string[] = [];
  if (nodeNames.includes('Webhook')) orderedNodes.push('Webhook');
  else if (nodeNames.includes('Schedule')) orderedNodes.push('Schedule');
  else orderedNodes.push('Trigger');
  
  const processing = nodeNames.filter(n => ['Set', 'Function', 'IF', 'Switch', 'Merge'].includes(n));
  const integrations = nodeNames.filter(n => !['Webhook', 'Schedule', 'Set', 'Function', 'IF', 'Switch', 'Merge', 'Wait', 'Split In Batches'].includes(n));
  
  orderedNodes.push(...processing);
  orderedNodes.push(...integrations);
  
  return orderedNodes.map(n => `[${n}]`).join(' → ');
}

function generateAgentWorkflowSteps(nodes: object[], analysis: { purpose: string; category: string; inputType: string; outputType: string }): string {
  const steps = [
    `1. **INITIALIZATION**\n   - Trigger activates workflow\n   - Receive ${analysis.inputType}`,
    `2. **DATA ACQUISITION**\n   - Capture incoming data\n   - Validate input format`,
    `3. **PROCESSING PIPELINE**\n   - Transform and process data\n   - Apply business logic`,
    `4. **AI PROCESSING** (if applicable)\n   - Send to AI node for analysis\n   - Parse AI response`,
    `5. **OUTPUT & INTEGRATION**\n   - Format ${analysis.outputType}\n   - Send to destination systems`,
    `6. **ERROR HANDLING**\n   - Handle failures gracefully\n   - Log errors for debugging`
  ];
  return steps.join('\n\n');
}

function extractAIPromptsFromTranscript(transcript: string): Array<{nodeType: string, text: string}> {
  if (!transcript || transcript.length < 50) return [];
  
  const prompts: Array<{nodeType: string, text: string, score: number}> = [];
  const found = new Set<string>();

  // Helper to add prompt with dedup
  const addPrompt = (text: string, nodeType: string, score: number) => {
    const cleaned = cleanPromptText(text);
    if (cleaned.length < 20) return;
    const key = cleaned.toLowerCase().slice(0, 50);
    if (found.has(key)) return;
    if (/^(click|go to|open|select|drag|here we|let me|i'm going|we're going|so we|and then we|now i)/i.test(cleaned)) return;
    found.add(key);
    prompts.push({ nodeType, text: cleaned, score });
  };

  // Pattern 1: "You are..." AI role definitions
  const youAreMatches = transcript.match(/you are (?:an? )?(?:ai |helpful |expert |professional |specialized )?[a-z][^.]*(?:assistant|agent|expert|analyst|processor|helper|bot|ai|specialist|engineer)[^.]*(?:\.[^.]{10,})?/gi) || [];
  for (const match of youAreMatches) {
    if (match.length >= 25) addPrompt(match, 'OpenAI', 95);
  }

  // Pattern 2: System prompt / Assistant instructions mentions
  const sysPromptMatches = transcript.match(/(?:system prompt|assistant instructions?|agent (?:prompt|instructions?)|ai (?:prompt|instructions?))[\s:]+[^.]+(?:\.[^.]+){0,3}/gi) || [];
  for (const match of sysPromptMatches) {
    addPrompt(match, 'OpenAI', 94);
  }

  // Pattern 3: "The prompt is/says/reads"
  const promptIsMatches = transcript.match(/(?:the |our |my )?(?:system )?prompt (?:is|says|reads|will be|would be|should be|going to be|looks like)[:\s]+[^.]+(?:\.[^.]+)?/gi) || [];
  for (const match of promptIsMatches) {
    const cleaned = match.replace(/^(?:the |our |my )?(?:system )?prompt (?:is|says|reads|will be|would be|should be|going to be|looks like)[:\s]+/i, '');
    if (cleaned.length >= 15) addPrompt(cleaned, 'OpenAI', 92);
  }

  // Pattern 4: "I want you to..." or "I need you to..."
  const wantYouMatches = transcript.match(/i (?:want|need|would like|am going to have) you to [^.]+(?:\.[^.]+)?/gi) || [];
  for (const match of wantYouMatches) addPrompt(match, 'OpenAI', 90);

  // Pattern 5: "Your task/job/role/goal is to..."
  const taskMatches = transcript.match(/your (?:task|job|role|goal|objective|purpose) (?:is|will be) to [^.]+(?:\.[^.]+)?/gi) || [];
  for (const match of taskMatches) addPrompt(match, 'AI Agent', 88);

  // Pattern 6: "Here's what the AI/agent does/will do"
  const hereIsMatches = transcript.match(/(?:here(?:'s| is) (?:what|how)|this is (?:what|how)) (?:the )?(?:ai|agent|bot|assistant|model|gpt|openai|claude)[^.]+(?:\.[^.]+)?/gi) || [];
  for (const match of hereIsMatches) addPrompt(match, 'OpenAI', 86);

  // Pattern 7: n8n specific - "in the AI node" / "openai node" / "agent node"
  const n8nNodeMatches = transcript.match(/(?:in |for |inside )?(?:the |this |our )?(?:ai|openai|gpt|claude|agent|llm|language model) node[^.]+(?:we |i |it |you )?(?:put|write|add|use|have|enter|type)[^.]+/gi) || [];
  for (const match of n8nNodeMatches) addPrompt(match, 'OpenAI', 85);

  // Pattern 8: Analyze/Extract/Process/Summarize instructions
  const analyzeMatches = transcript.match(/(?:analyze|extract|process|summarize|classify|categorize|parse|evaluate|review|examine|assess) (?:the |this |each |all |any |every )?(?:text|data|content|input|message|email|document|information|response|transcript|audio|video|file|record)[^.]+/gi) || [];
  for (const match of analyzeMatches) {
    if (match.length >= 25) addPrompt(match, 'OpenAI', 82);
  }

  // Pattern 9: Generate/Create/Write/Produce instructions
  const generateMatches = transcript.match(/(?:generate|create|write|produce|compose|draft|make|build) (?:a |an |the |some )?(?:response|reply|answer|summary|report|description|content|text|message|email|output)[^.]+/gi) || [];
  for (const match of generateMatches) {
    if (match.length >= 25) addPrompt(match, 'OpenAI', 80);
  }

  // Pattern 10: Instructions with numbered steps
  const numberedMatches = transcript.match(/(?:step one|step 1|first|1\)|one\))[^.]+(?:step two|step 2|second|2\)|two\)|then|next)[^.]+/gi) || [];
  for (const match of numberedMatches) addPrompt(match, 'OpenAI', 78);

  // Pattern 11: Response format instructions
  const formatMatches = transcript.match(/(?:respond|reply|return|output|answer|give|provide|format) (?:in |with |as |using |the )?(?:json|structured|formatted|bullet|markdown|xml|csv|list|array|object)[^.]+/gi) || [];
  for (const match of formatMatches) addPrompt(match, 'OpenAI', 76);

  // Pattern 12: "When you receive/get" conditional instructions
  const whenMatches = transcript.match(/when (?:you |the ai |the agent |it )?(?:receive|get|see|encounter|find|detect)[^.]+(?:then |you should |it will |we )?[^.]+/gi) || [];
  for (const match of whenMatches) addPrompt(match, 'AI Agent', 75);

  // Pattern 13: Sentiment/Intent/Classification
  const sentimentMatches = transcript.match(/(?:classify|categorize|determine|detect|identify|find|recognize) (?:the |this |if |whether )?(?:sentiment|emotion|tone|intent|category|type|mood|feeling|urgency)[^.]+/gi) || [];
  for (const match of sentimentMatches) addPrompt(match, 'Text Classifier', 74);

  // Pattern 14: "Based on / Given the" context prompts
  const contextMatches = transcript.match(/(?:based on|given|using|from|with) (?:the |this |that )?(?:context|input|data|information|text|content|transcript)[^.]+(?:generate|create|provide|return|extract|identify|determine|produce)[^.]+/gi) || [];
  for (const match of contextMatches) addPrompt(match, 'OpenAI', 72);

  // Pattern 15: Act as / Behave as role
  const actAsMatches = transcript.match(/(?:act|behave|function|work|serve|operate) as (?:a |an |the )?[^.]+/gi) || [];
  for (const match of actAsMatches) {
    if (match.length >= 15) addPrompt(match, 'OpenAI', 70);
  }

  // Pattern 16: "Make sure" / "Always" / "Never" constraints
  const constraintMatches = transcript.match(/(?:make sure|always|never|ensure|be sure to|don't forget to|remember to)[^.]+(?:when|if|before|after|while)?[^.]+/gi) || [];
  for (const match of constraintMatches) {
    if (match.length >= 25 && /ai|agent|model|gpt|response|output/i.test(match)) {
      addPrompt(match, 'OpenAI', 68);
    }
  }

  // Pattern 17: Tool/Function definitions for agents
  const toolMatches = transcript.match(/(?:tool|function|action|capability) (?:called|named|is|to)[^.]+(?:will|can|should|does)[^.]+/gi) || [];
  for (const match of toolMatches) addPrompt(match, 'AI Agent', 66);

  // Pattern 18: Workflow description - "this workflow will/does"
  const workflowMatches = transcript.match(/(?:this |the )?(?:workflow|automation|process|pipeline) (?:will|does|should|is going to)[^.]+(?:then|and then|next|after that)[^.]+/gi) || [];
  for (const match of workflowMatches) addPrompt(match, 'Workflow', 65);

  // Pattern 19: Variable/field references
  const varMatches = transcript.match(/(?:use |take |get |grab |pass |send )(?:the |this )?(?:field|variable|value|data|input|output|result) (?:called |named |from )?[^.]+/gi) || [];
  for (const match of varMatches) addPrompt(match, 'Set', 60);

  // Pattern 20: API/Endpoint instructions
  const apiMatches = transcript.match(/(?:call|hit|send to|post to|get from) (?:the |this |an? )?(?:api|endpoint|webhook|url|service)[^.]+/gi) || [];
  for (const match of apiMatches) addPrompt(match, 'HTTP Request', 58);

  // Sort by score and return top results
  prompts.sort((a, b) => b.score - a.score);
  return prompts.slice(0, 15).map(p => ({ nodeType: p.nodeType, text: p.text }));
}

function cleanPromptText(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(so |and |then |now |okay |alright |um |uh |like )/gi, '')
    .replace(/[.!?]$/, '')
    .trim() + '.';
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


function analyzeWorkflowPurpose(title: string, transcript: string, nodes: object[]): { purpose: string; category: string; inputType: string; outputType: string } {
  const content = `${title} ${transcript}`.toLowerCase();
  const nodeNames = nodes.map((n: any) => n.name);
  
  // Detect workflow category
  let category = 'general';
  let purpose = 'automate tasks using AI';
  let inputType = 'data';
  let outputType = 'processed content';
  
  // Content/Social Media workflows
  if (/viral|shorts|tiktok|instagram|reels|youtube|social media|content/i.test(content)) {
    category = 'content_creation';
    purpose = 'This workflow automates viral content creation for social media platforms';
    inputType = 'content ideas or raw text';
    outputType = 'optimized social media posts';
  }
  // Lead/CRM workflows
  else if (/lead|crm|customer|sales|prospect|pipeline/i.test(content)) {
    category = 'lead_processing';
    purpose = 'This workflow processes and qualifies leads automatically';
    inputType = 'lead information';
    outputType = 'qualified leads with scores';
  }
  // Email workflows
  else if (/email|inbox|gmail|outlook|mail/i.test(content)) {
    category = 'email_automation';
    purpose = 'This workflow automates email processing and responses';
    inputType = 'incoming emails';
    outputType = 'categorized emails or automated responses';
  }
  // Data extraction workflows
  else if (/extract|scrape|parse|data|document/i.test(content)) {
    category = 'data_extraction';
    purpose = 'This workflow extracts and processes data from various sources';
    inputType = 'raw documents or web pages';
    outputType = 'structured data';
  }
  // Customer support workflows
  else if (/support|ticket|help|customer service|chat/i.test(content)) {
    category = 'customer_support';
    purpose = 'This workflow handles customer support queries automatically';
    inputType = 'support tickets or messages';
    outputType = 'responses or ticket routing';
  }
  // Meeting/Calendar workflows
  else if (/meeting|calendar|schedule|appointment|booking/i.test(content)) {
    category = 'scheduling';
    purpose = 'This workflow manages scheduling and meeting automation';
    inputType = 'meeting requests or transcripts';
    outputType = 'scheduled events or meeting summaries';
  }
  // Research workflows
  else if (/research|analyze|report|summarize|news/i.test(content)) {
    category = 'research';
    purpose = 'This workflow automates research and analysis tasks';
    inputType = 'topics or documents';
    outputType = 'research summaries or reports';
  }
  // Ecommerce workflows
  else if (/product|ecommerce|shop|store|inventory|order/i.test(content)) {
    category = 'ecommerce';
    purpose = 'This workflow automates ecommerce operations';
    inputType = 'product data or orders';
    outputType = 'processed orders or product descriptions';
  }
  // Node-based inference
  else if (nodeNames.includes('OpenAI') || nodeNames.includes('AI Agent')) {
    purpose = 'This workflow uses AI to process and transform data';
  }
  
  return { purpose, category, inputType, outputType };
}

function generateContextAwarePrompts(analysis: { purpose: string; category: string; inputType: string; outputType: string }, nodes: object[]): string {
  const prompts: string[] = [];
  const nodeNames = nodes.map((n: any) => n.name);
  const hasOpenAI = nodeNames.includes('OpenAI');
  
  switch (analysis.category) {
    case 'content_creation':
      prompts.push(`### OpenAI Node Prompt (Viral Content Generator):
"You are a viral content specialist. Analyze the input content and create compelling short-form video scripts optimized for virality. Focus on: 1) Hook within first 3 seconds, 2) Trending topics/pain points, 3) Clear call-to-action, 4) Platform-specific optimization (TikTok, Instagram Reels, YouTube Shorts). Return JSON with script, hashtags, and posting strategy."

### AI Agent Node Prompt (Content Optimizer):
"Your task is to enhance social media content for maximum engagement. Analyze the content and optimize it for viral potential by: 1) Adding emotional triggers, 2) Improving readability, 3) Suggesting visual elements, 4) Providing posting timing recommendations. Return optimized content with engagement score."`);
      break;
      
    case 'lead_processing':
      prompts.push(`### OpenAI Node Prompt (Lead Qualifier):
"You are an expert sales analyst. Analyze the incoming lead data and provide a qualification score (1-100) based on: 1) Company size and industry fit, 2) Budget indicators, 3) Timeline urgency, 4) Decision-maker authority. Return JSON with score, reasoning, and recommended follow-up action."

### AI Agent Node Prompt (Lead Router):
"Your task is to route qualified leads to the appropriate sales team member. Based on the lead's industry, deal size, and location, determine the best team member to handle this prospect. Provide routing decision with rationale."`);
      break;
      
    case 'email_automation':
      prompts.push(`### OpenAI Node Prompt (Email Classifier):
"You are an intelligent email assistant. Analyze the incoming email and classify it into categories: urgent, follow-up, informational, spam, or action-required. Extract key entities: sender intent, deadline mentions, and required actions. Return JSON with classification, priority score (1-5), and suggested response type."

### AI Agent Node Prompt (Email Responder):
"Your task is to draft professional email responses. Based on the email classification and context, generate an appropriate response that: 1) Acknowledges the sender's message, 2) Addresses their primary concern, 3) Provides next steps if applicable. Match the tone and formality of the original email."`);
      break;
      
    case 'data_extraction':
      prompts.push(`### OpenAI Node Prompt (Data Extractor):
"You are a data extraction specialist. Parse the input document and extract all structured information including: names, dates, amounts, addresses, and key entities. Return data in clean JSON format with field names, values, and confidence scores for each extraction."

### AI Agent Node Prompt (Data Validator):
"Your task is to validate extracted data for accuracy and completeness. Check for: 1) Format consistency, 2) Logical errors, 3) Missing required fields, 4) Duplicate entries. Flag any issues and suggest corrections."`);
      break;
      
    case 'customer_support':
      prompts.push(`### OpenAI Node Prompt (Support Classifier):
"You are a customer support AI. Analyze the support ticket and: 1) Classify the issue type (technical, billing, general inquiry), 2) Determine sentiment (positive, neutral, frustrated, angry), 3) Assess urgency level (low, medium, high, critical), 4) Extract key product/service mentioned. Return structured JSON for routing."

### AI Agent Node Prompt (Response Generator):
"Your task is to generate helpful support responses. Based on the ticket classification and company knowledge base, craft a response that: 1) Shows empathy for the customer's situation, 2) Provides a clear solution or next steps, 3) Offers additional help. Use a friendly, professional tone."`);
      break;
      
    case 'scheduling':
      prompts.push(`### OpenAI Node Prompt (Meeting Summarizer):
"You are a meeting assistant. Analyze the meeting transcript and extract: 1) Key discussion points, 2) Decisions made, 3) Action items with owners and deadlines, 4) Follow-up meetings needed. Return structured JSON with clear, actionable items."

### AI Agent Node Prompt (Schedule Optimizer):
"Your task is to find optimal meeting times. Based on participant availability and meeting priority, suggest the best time slots that: 1) Minimize scheduling conflicts, 2) Respect time zones, 3) Avoid back-to-back meetings. Provide top 3 options with reasoning."`);
      break;
      
    case 'research':
      prompts.push(`### OpenAI Node Prompt (Research Analyzer):
"You are a research analyst. Analyze the provided content and generate a comprehensive summary including: 1) Key findings and insights, 2) Important statistics and data points, 3) Trends and patterns, 4) Actionable recommendations. Structure output with executive summary followed by detailed sections."

### AI Agent Node Prompt (Report Generator):
"Your task is to compile research findings into a professional report. Organize the information with: 1) Executive summary, 2) Methodology, 3) Key findings, 4) Conclusions and recommendations. Use clear headings and bullet points for readability."`);
      break;
      
    case 'ecommerce':
      prompts.push(`### OpenAI Node Prompt (Product Describer):
"You are an ecommerce copywriter. Generate compelling product descriptions that: 1) Highlight key features and benefits, 2) Include SEO-friendly keywords, 3) Address common customer questions, 4) Create urgency and desire. Return JSON with short description, full description, and meta tags."

### AI Agent Node Prompt (Order Processor):
"Your task is to process incoming orders and: 1) Validate order details, 2) Check inventory availability, 3) Calculate shipping options, 4) Flag any issues (payment, address, stock). Return order status with any required actions."`);
      break;
      
    default:
      prompts.push(`### OpenAI Node Prompt (General Processor):
"You are an AI assistant for workflow automation. Process the incoming ${analysis.inputType} and transform it into ${analysis.outputType}. Ensure accuracy, maintain data integrity, and format output as clean JSON for downstream processing."

### AI Agent Node Prompt (Task Executor):
"Your task is to execute the workflow objective: ${analysis.purpose}. Analyze the input, apply appropriate transformations, and return well-structured results. Handle edge cases gracefully and provide clear error messages when needed."`);
  }
  
  // Add n8n-specific tips
  prompts.push(`
### n8n Integration Tips:
- Use \`{{$json.fieldName}}\` to reference input data dynamically
- Add \`{{$now}}\` for timestamps in your prompts
- Use \`{{$workflow.name}}\` to reference workflow context
- Set appropriate temperature (0.3-0.5 for precise tasks, 0.7-0.9 for creative tasks)`);
  
  return prompts.join('\n\n');
}


function generateExtractedPromptsFormat(analysis: { purpose: string; category: string; inputType: string; outputType: string }, nodes: object[]): any[] {
  const prompts: any[] = [];
  
  const promptTemplates: { [key: string]: Array<{nodeType: string, field: string, text: string}> } = {
    'content_creation': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are a viral content specialist. Analyze the input content and create compelling short-form video scripts optimized for virality. Focus on: 1) Hook within first 3 seconds, 2) Trending topics/pain points, 3) Clear call-to-action, 4) Platform-specific optimization (TikTok, Instagram Reels, YouTube Shorts). Return JSON with script, hashtags, and posting strategy.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to enhance social media content for maximum engagement. Analyze the content and optimize it for viral potential by: 1) Adding emotional triggers, 2) Improving readability, 3) Suggesting visual elements, 4) Providing posting timing recommendations. Return optimized content with engagement score.' }
    ],
    'lead_processing': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are an expert sales analyst. Analyze the incoming lead data and provide a qualification score (1-100) based on: 1) Company size and industry fit, 2) Budget indicators, 3) Timeline urgency, 4) Decision-maker authority. Return JSON with score, reasoning, and recommended follow-up action.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to route qualified leads to the appropriate sales team member. Based on the lead\'s industry, deal size, and location, determine the best team member to handle this prospect. Provide routing decision with rationale.' }
    ],
    'email_automation': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are an intelligent email assistant. Analyze the incoming email and classify it into categories: urgent, follow-up, informational, spam, or action-required. Extract key entities: sender intent, deadline mentions, and required actions. Return JSON with classification, priority score (1-5), and suggested response type.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to draft professional email responses. Based on the email classification and context, generate an appropriate response that: 1) Acknowledges the sender\'s message, 2) Addresses their primary concern, 3) Provides next steps if applicable. Match the tone and formality of the original email.' }
    ],
    'data_extraction': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are a data extraction specialist. Parse the input document and extract all structured information including: names, dates, amounts, addresses, and key entities. Return data in clean JSON format with field names, values, and confidence scores for each extraction.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to validate extracted data for accuracy and completeness. Check for: 1) Format consistency, 2) Logical errors, 3) Missing required fields, 4) Duplicate entries. Flag any issues and suggest corrections.' }
    ],
    'customer_support': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are a customer support AI. Analyze the support ticket and: 1) Classify the issue type (technical, billing, general inquiry), 2) Determine sentiment (positive, neutral, frustrated, angry), 3) Assess urgency level (low, medium, high, critical), 4) Extract key product/service mentioned. Return structured JSON for routing.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to generate helpful support responses. Based on the ticket classification and company knowledge base, craft a response that: 1) Shows empathy for the customer\'s situation, 2) Provides a clear solution or next steps, 3) Offers additional help. Use a friendly, professional tone.' }
    ],
    'scheduling': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are a meeting assistant. Analyze the meeting transcript and extract: 1) Key discussion points, 2) Decisions made, 3) Action items with owners and deadlines, 4) Follow-up meetings needed. Return structured JSON with clear, actionable items.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to find optimal meeting times. Based on participant availability and meeting priority, suggest the best time slots that: 1) Minimize scheduling conflicts, 2) Respect time zones, 3) Avoid back-to-back meetings. Provide top 3 options with reasoning.' }
    ],
    'research': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are a research analyst. Analyze the provided content and generate a comprehensive summary including: 1) Key findings and insights, 2) Important statistics and data points, 3) Trends and patterns, 4) Actionable recommendations. Structure output with executive summary followed by detailed sections.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to compile research findings into a professional report. Organize the information with: 1) Executive summary, 2) Methodology, 3) Key findings, 4) Conclusions and recommendations. Use clear headings and bullet points for readability.' }
    ],
    'ecommerce': [
      { nodeType: 'OpenAI', field: 'system_message', text: 'You are an ecommerce copywriter. Generate compelling product descriptions that: 1) Highlight key features and benefits, 2) Include SEO-friendly keywords, 3) Address common customer questions, 4) Create urgency and desire. Return JSON with short description, full description, and meta tags.' },
      { nodeType: 'AI Agent', field: 'instructions', text: 'Your task is to process incoming orders and: 1) Validate order details, 2) Check inventory availability, 3) Calculate shipping options, 4) Flag any issues (payment, address, stock). Return order status with any required actions.' }
    ],
    'general': [
      { nodeType: 'OpenAI', field: 'system_message', text: `You are an AI assistant for workflow automation. Process the incoming ${analysis.inputType} and transform it into ${analysis.outputType}. Ensure accuracy, maintain data integrity, and format output as clean JSON for downstream processing.` },
      { nodeType: 'AI Agent', field: 'instructions', text: `Your task is to execute the workflow objective: ${analysis.purpose}. Analyze the input, apply appropriate transformations, and return well-structured results. Handle edge cases gracefully and provide clear error messages when needed.` }
    ]
  };
  
  const templates = promptTemplates[analysis.category] || promptTemplates['general'];
  
  for (const template of templates) {
    prompts.push({
      original: template.text,
      nodeType: template.nodeType,
      field: template.field,
      context: `Generated based on workflow analysis: ${analysis.purpose}`,
      optimized: {
        text: template.text,
        quality_score: 85,
        n8n_optimized: `${template.text}\n\nInput: {{$json}}`,
        improvements: [
          'Add {{$json.fieldName}} for dynamic n8n data',
          'Customize for your specific use case'
        ],
        enhancements: null
      }
    });
  }
  
  // Add n8n tips as a special entry
  prompts.push({
    original: 'n8n Integration Tips:\n• Use {{$json.fieldName}} to reference input data dynamically\n• Add {{$now}} for timestamps in your prompts\n• Use {{$workflow.name}} to reference workflow context\n• Set temperature: 0.3-0.5 for precise tasks, 0.7-0.9 for creative tasks',
    nodeType: 'Tips',
    field: 'n8n_expressions',
    context: 'Best practices for n8n AI node configuration',
    optimized: {
      text: 'n8n expression reference',
      quality_score: 100,
      n8n_optimized: null,
      improvements: [],
      enhancements: null
    }
  });
  
  return prompts;
}


function generateN8nWorkflowJson(title: string, nodes: object[], aiPrompts: Array<{nodeType: string, text: string}>, analysis: { purpose: string; category: string; inputType: string; outputType: string }): object {
  const nodeNames = nodes.map((n: any) => n.name);
  const workflowNodes: any[] = [];
  const connections: any = {};
  let nodeId = 1;
  let xPos = 250;
  
  // Helper to create node
  const createNode = (type: string, name: string, parameters: any = {}, position: [number, number]): any => {
    const id = `node_${nodeId++}`;
    return {
      id,
      name,
      type,
      typeVersion: 1,
      position,
      parameters
    };
  };
  
  // 1. Add Trigger Node
  let triggerNode;
  if (nodeNames.includes('Webhook')) {
    triggerNode = createNode('n8n-nodes-base.webhook', 'Webhook Trigger', {
      httpMethod: 'POST',
      path: title.toLowerCase().replace(/[^a-z0-9]/g, '-').substring(0, 30),
      responseMode: 'onReceived',
      options: {}
    }, [xPos, 300]);
  } else if (nodeNames.includes('Schedule')) {
    triggerNode = createNode('n8n-nodes-base.scheduleTrigger', 'Schedule Trigger', {
      rule: { interval: [{ field: 'hours', hoursInterval: 1 }] }
    }, [xPos, 300]);
  } else {
    triggerNode = createNode('n8n-nodes-base.manualTrigger', 'Manual Trigger', {}, [xPos, 300]);
  }
  workflowNodes.push(triggerNode);
  xPos += 200;
  
  let prevNodeName = triggerNode.name;
  
  // 2. Add Set Node if detected
  if (nodeNames.includes('Set')) {
    const setNode = createNode('n8n-nodes-base.set', 'Set Data', {
      mode: 'manual',
      duplicateItem: false,
      assignments: {
        assignments: [
          { id: 'field1', name: 'data', value: '={{ $json }}', type: 'string' }
        ]
      }
    }, [xPos, 300]);
    workflowNodes.push(setNode);
    connections[prevNodeName] = { main: [[{ node: setNode.name, type: 'main', index: 0 }]] };
    prevNodeName = setNode.name;
    xPos += 200;
  }
  
  // 3. Add IF Node if detected
  if (nodeNames.includes('IF')) {
    const ifNode = createNode('n8n-nodes-base.if', 'IF Condition', {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ id: 'condition1', leftValue: '={{ $json.data }}', rightValue: '', operator: { type: 'string', operation: 'exists' } }],
        combinator: 'and'
      }
    }, [xPos, 300]);
    workflowNodes.push(ifNode);
    connections[prevNodeName] = { main: [[{ node: ifNode.name, type: 'main', index: 0 }]] };
    prevNodeName = ifNode.name;
    xPos += 200;
  }
  
  // 4. Add OpenAI Node if detected or AI prompts exist
  if (nodeNames.includes('OpenAI') || aiPrompts.length > 0 || analysis.category !== 'general') {
    const systemPrompt = aiPrompts.find(p => p.nodeType === 'OpenAI')?.text || 
      getDefaultPromptForCategory(analysis.category, 'system');
    const userPrompt = aiPrompts.find(p => p.nodeType === 'AI Agent')?.text ||
      getDefaultPromptForCategory(analysis.category, 'user');
    
    const openaiNode = createNode('@n8n/n8n-nodes-langchain.openAi', 'OpenAI', {
      resource: 'chat',
      model: 'gpt-4o-mini',
      messages: {
        values: [
          { type: 'system', content: systemPrompt },
          { type: 'user', content: userPrompt + '\n\nInput: {{ $json }}' }
        ]
      },
      options: { temperature: 0.7 }
    }, [xPos, 300]);
    workflowNodes.push(openaiNode);
    connections[prevNodeName] = { main: [[{ node: openaiNode.name, type: 'main', index: 0 }]] };
    prevNodeName = openaiNode.name;
    xPos += 200;
  }
  
  // 5. Add HTTP Request Node if detected
  if (nodeNames.includes('HTTP Request')) {
    const httpNode = createNode('n8n-nodes-base.httpRequest', 'HTTP Request', {
      method: 'POST',
      url: 'https://api.example.com/endpoint',
      sendBody: true,
      bodyParameters: { parameters: [{ name: 'data', value: '={{ $json }}' }] },
      options: {}
    }, [xPos, 300]);
    workflowNodes.push(httpNode);
    connections[prevNodeName] = { main: [[{ node: httpNode.name, type: 'main', index: 0 }]] };
    prevNodeName = httpNode.name;
    xPos += 200;
  }
  
  // 6. Add Integration nodes
  const integrationNodes = ['Google Sheets', 'Slack', 'Email', 'Notion', 'Airtable', 'Discord', 'Telegram', 'Database'];
  for (const integration of integrationNodes) {
    if (nodeNames.includes(integration)) {
      const integrationNode = createIntegrationNode(integration, [xPos, 300], nodeId++);
      workflowNodes.push(integrationNode);
      connections[prevNodeName] = { main: [[{ node: integrationNode.name, type: 'main', index: 0 }]] };
      prevNodeName = integrationNode.name;
      xPos += 200;
    }
  }
  
  return {
    name: `n8n Workflow: ${title.substring(0, 50)}`,
    nodes: workflowNodes,
    connections,
    active: false,
    settings: { executionOrder: 'v1' },
    versionId: '1',
    meta: {
      instanceId: 'generated-from-video-analyzer',
      templateCredsSetupCompleted: false
    },
    tags: [{ name: 'video-generated' }, { name: analysis.category }]
  };
}

function createIntegrationNode(type: string, position: [number, number], id: number): any {
  const nodeTypes: { [key: string]: { type: string; params: any } } = {
    'Google Sheets': { type: 'n8n-nodes-base.googleSheets', params: { operation: 'append', documentId: '', sheetName: 'Sheet1' } },
    'Slack': { type: 'n8n-nodes-base.slack', params: { resource: 'message', operation: 'post', channel: '', text: '={{ $json }}' } },
    'Email': { type: 'n8n-nodes-base.emailSend', params: { fromEmail: '', toEmail: '', subject: 'Workflow Output', text: '={{ $json }}' } },
    'Notion': { type: 'n8n-nodes-base.notion', params: { resource: 'page', operation: 'create' } },
    'Airtable': { type: 'n8n-nodes-base.airtable', params: { operation: 'append', application: '', table: '' } },
    'Discord': { type: 'n8n-nodes-base.discord', params: { resource: 'message', operation: 'send', channelId: '' } },
    'Telegram': { type: 'n8n-nodes-base.telegram', params: { resource: 'message', operation: 'sendMessage', chatId: '' } },
    'Database': { type: 'n8n-nodes-base.postgres', params: { operation: 'insert', table: '', columns: '' } }
  };
  
  const config = nodeTypes[type] || { type: 'n8n-nodes-base.noOp', params: {} };
  return {
    id: `node_${id}`,
    name: type,
    type: config.type,
    typeVersion: 1,
    position,
    parameters: config.params
  };
}

function getDefaultPromptForCategory(category: string, type: 'system' | 'user'): string {
  const prompts: { [key: string]: { system: string; user: string } } = {
    'content_creation': {
      system: 'You are a viral content specialist. Create compelling, engaging content optimized for social media platforms.',
      user: 'Analyze this content and create an optimized version with hooks, hashtags, and posting strategy.'
    },
    'lead_processing': {
      system: 'You are an expert sales analyst. Qualify leads and provide actionable insights.',
      user: 'Analyze this lead data and provide a qualification score (1-100) with reasoning and follow-up recommendations.'
    },
    'email_automation': {
      system: 'You are an intelligent email assistant. Classify and process emails efficiently.',
      user: 'Analyze this email and classify it. Extract key entities and suggest an appropriate response.'
    },
    'data_extraction': {
      system: 'You are a data extraction specialist. Parse documents and extract structured information.',
      user: 'Extract all structured information from this document. Return data in clean JSON format.'
    },
    'customer_support': {
      system: 'You are a customer support AI. Analyze tickets and provide helpful responses.',
      user: 'Analyze this support ticket. Classify the issue, assess urgency, and suggest a response.'
    },
    'scheduling': {
      system: 'You are a meeting assistant. Extract and organize meeting information.',
      user: 'Analyze this meeting content. Extract action items, decisions, and follow-ups.'
    },
    'research': {
      system: 'You are a research analyst. Analyze content and provide comprehensive summaries.',
      user: 'Analyze this content and generate a summary with key findings and recommendations.'
    },
    'ecommerce': {
      system: 'You are an ecommerce specialist. Optimize product content and process orders.',
      user: 'Process this ecommerce data. Generate optimized descriptions or validate order details.'
    },
    'general': {
      system: 'You are an AI assistant for workflow automation. Process data accurately and efficiently.',
      user: 'Process this input data and return well-structured results in JSON format.'
    }
  };
  
  const categoryPrompts = prompts[category] || prompts['general'];
  return type === 'system' ? categoryPrompts.system : categoryPrompts.user;
}
