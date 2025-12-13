# Design Specification - N8N Workflow Video Analyzer

## 1. Direction & Rationale
**Style**: Modern Minimalism (Premium)
**Essence**: A professional, distraction-free tool optimized for developers. The design prioritizes clarity and efficiency, using generous whitespace to focus attention on the input and the generated output. The "Cool Gray + Modern Blue" palette evokes trust and technical precision.
**References**: Linear, Vercel, Stripe (Dashboard).

## 2. Design Tokens

### 2.1 Colors (Palette 1: Cool Gray + Modern Blue)
| Token | Value | Role | WCAG (on White) |
|-------|-------|------|-----------------|
| **Primary** | | | |
| `primary-50` | `#E6F0FF` | Backgrounds (hover) | - |
| `primary-500` | `#0066FF` | Main Actions, Links | 4.53:1 (AA) |
| `primary-600` | `#0052CC` | Hover States | 5.6:1 (AA) |
| **Neutral** | | | |
| `neutral-50` | `#FAFAFA` | Page Background | - |
| `neutral-100` | `#F5F5F5` | Surface / Cards | - |
| `neutral-200` | `#E5E5E5` | Borders | - |
| `neutral-700` | `#404040` | Secondary Text | 8.6:1 (AAA) |
| `neutral-900` | `#171717` | Primary Text | 16.5:1 (AAA) |
| **Semantic** | | | |
| `success` | `#10B981` | Copied to Clipboard | - |
| `error` | `#EF4444` | Invalid URL | - |

### 2.2 Typography (Inter)
| Role | Size | Weight | Line Height | Tracking |
|------|------|--------|-------------|----------|
| **Hero** | 64px | Bold (700) | 1.1 | -0.02em |
| **Title** | 48px | Bold (700) | 1.2 | -0.01em |
| **Subtitle** | 24px | Regular (400) | 1.6 | 0 |
| **Body** | 16px | Regular (400) | 1.5 | 0 |
| **Mono** | 14px | Regular (400) | 1.6 | 0 |

### 2.3 Spacing (4pt Grid)
- **Sections**: 96px (Hero), 64px (Standard)
- **Cards**: 32px (Padding), 24px (Gap)
- **Elements**: 16px (Standard), 8px (Tight)

### 2.4 Radius & Shadows
- **Radius**: `12px` (Inputs/Buttons), `16px` (Cards), `24px` (Tags)
- **Shadow**: `0 4px 6px -1px rgba(0, 0, 0, 0.05)` (Cards)

---

## 3. Component Specifications

### 3.1 Hero Input Field
**Structure**: Label (Hidden) + Input Container + Action Button.
**Tokens**:
- Height: `64px` (Large/Hero)
- Radius: `12px`
- Border: `1px solid neutral-200` (Default), `2px solid primary-500` (Focus)
- Shadow: `0 4px 6px rgba(0,0,0,0.05)`
**States**:
- **Empty**: Placeholder "Paste YouTube URL here..." in `neutral-400`.
- **Focus**: Ring `primary-100` (4px), Border `primary-500`.
- **Loading**: Right-icon replaced by spinner.

### 3.2 Primary Action Button
**Structure**: Text + Optional Icon (Right).
**Tokens**:
- Height: `64px` (Matches Input)
- Padding: `0 32px`
- Color: `primary-500` (Bg) + `white` (Text)
- Radius: `12px`
- Typography: `18px Semibold`
**Interaction**:
- Hover: Lift `-2px`, Shadow `lg`.
- Active: Scale `0.98`.

### 3.3 Result Card (Workflow Prompt)
**Structure**: Header (Video Info) + Code Block (Prompt) + Footer (Actions).
**Tokens**:
- Padding: `32px`
- Background: `white`
- Border: `1px solid neutral-200`
- Radius: `16px`
**Content**:
- **Header**: Thumbnail (Aspect 16:9, Radius 8px), Title (`18px Bold`), Channel (`14px neutral-500`).
- **Prompt Area**: Monospace font, `neutral-50` background, `16px` padding, `8px` radius.
- **Actions**: "Copy Prompt" button (Secondary style).

### 3.4 History Grid Item
**Structure**: Thumbnail (Left) + Meta (Right).
**Tokens**:
- Layout: Flex row
- Padding: `16px`
- Background: `white`
- Hover: `neutral-50` transition `200ms`
**Interaction**: Clicking loads the past result.

---

## 4. Layout & Responsive

### 4.1 Page Structure (SPA)
**Hero Section (Centered)**:
- Top Padding: `128px` (Visual focus)
- Max Width: `800px` (Optimal reading line for form)
- Content: Logo (Center) -> Headline (Center) -> Subtitle (Center) -> Input Group (Center)

**Results Section**:
- Top Margin: `64px`
- Animation: Fade in + Slide up (`20px`)
- Layout: Single column stack.

**History Section**:
- Top Margin: `96px`
- Layout: Grid (1 col mobile, 2 col tablet, 3 col desktop).

### 4.2 Responsive Strategy
- **Mobile (<640px)**:
  - Hero Padding: `64px`
  - Input Height: `56px`
  - Typography: Hero `40px`, Body `16px`.
- **Tablet (640px - 1024px)**:
  - Container: `90%` width.

---

## 5. Interaction

### 5.1 Animation Standards
- **Duration**: `250ms` (Standard), `200ms` (Feedback)
- **Easing**: `cubic-bezier(0.2, 0, 0, 1)` (Natural/Premium)
- **Properties**: `opacity`, `transform` ONLY.

### 5.2 Micro-Interactions
- **Copy Button**: On click, icon changes to checkmark, text "Copied!", reverts after 2s.
- **Input Focus**: Smooth border color transition + shadow expansion.
- **Result Reveal**: Staggered fade-in (Card first -> Content second).
