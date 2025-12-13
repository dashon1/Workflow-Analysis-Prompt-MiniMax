# Content Structure Plan - N8N Workflow Video Analyzer

## 1. Material Inventory
**Content Files:**
- Dynamic Content (User Generated): YouTube URL input, API-generated analysis.
**Visual Assets:**
- Icons (SVG): Loading/Processing state, Copy to clipboard, History, Delete.
- Placeholder: `imgs/logo.svg` (App Logo).
**Data Files:**
- `localStorage` (Client-side): To store analysis history (JSON format).

## 2. Website Structure
**Type:** SPA (Single Page Application)
**Reasoning:** The application has a singular, linear purpose: Input Video -> Get Prompt. A multi-page structure would add unnecessary friction. The content volume is low, and the interaction is dynamic.

## 3. Page/Section Breakdown

### Page 1: Home / Analyzer (`/`)
**Purpose**: Convert YouTube videos to n8n workflow prompts.
**Content Mapping:**

| Section | Component Pattern | Data Source | Content to Extract | Visual Asset |
|---------|------------------|-------------|-------------------|------------------------------|
| Hero / Input | Hero Input Pattern | User Input | Headline: "Turn YouTube Videos into n8n Workflows"<br>Sub: "Generate implementation prompts instantly"<br>Input: URL | `imgs/logo.svg` |
| Processing | Progress Indicator | System State | Status messages: "Downloading transcript...", "Analyzing workflow...", "Generating prompt..." | Loading Animation (SVG) |
| Results | Result Card Pattern | API Response | Video Title, Channel Name, Thumbnail<br>Generated Prompt Text | Video Thumbnail (URL) |
| History | History Grid Pattern | Local Storage | List of recent analyses (Title, Date, Action) | - |

**Visual Asset Classification:**
- **Content Images**: YouTube Video Thumbnails (fetched dynamically).
- **Decorative Images**: None (Clean Minimalist style uses whitespace and typography).

## 4. Content Analysis
**Information Density:** Low
- **Content Balance:**
    - Input focus (Hero)
    - Text-heavy results (Generated Prompts)
    - Minimal imagery (Thumbnails only)
