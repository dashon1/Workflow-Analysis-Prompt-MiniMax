# N8N Workflow Video Analyzer Progress

## Status: ENHANCED WITH N8N NODE PROMPT EXTRACTION ✓
URL: https://ibt6qv2hr4oe.space.minimax.io

## Latest Enhancement (Dec 13, 2025):
### N8N AI Node Prompt Extraction
- Detects prompts configured in n8n nodes (OpenAI, Claude, AI Agent, etc.)
- Pattern matching for: system messages, user prompts, node configurations
- Extracts node parameters: temperature, model, max_tokens, top_p
- Workflow purpose detection (Classification, Extraction, Generation, etc.)
- n8n-ready optimized prompts with {{$json}} expressions
- Separate sections for n8n node prompts vs general prompts
- Enhanced UI with node type icons, quality scores, copy buttons

## All Features:
1. ✓ System and Agent Workflow section
2. ✓ Clean output format (no preamble)
3. ✓ Structured sections: Purpose, Agent Workflow, Triggers, Nodes, APIs, Auth, Transforms
4. ✓ N8N AI Node Prompt Detection (OpenAI, Claude, AI Agent, Text Classifier, etc.)
5. ✓ Node parameter extraction (temperature, model, tokens)
6. ✓ n8n-ready optimized prompts
7. ✓ Quality scoring and optimization suggestions

## Key Design Notes
- SPA, Modern Minimalism
- Colors: primary-500=#0066FF, warning=#F59E0B
- Font: Inter + JetBrains Mono
