# CodeParakh

**AI-powered + static syntax code review workbench** built with React, TypeScript, Express, and the Google Gemini Interactions API (`@google/genai`).

**Live Demo:** [https://codeparakh.onrender.com](https://codeparakh.onrender.com)  
*(Hosted on Render's free tier—if the service has been idle, the first page load may take ~30–50 seconds to wake up.)*

---

## Features

- **Hybrid Static + AI Code Review**
  - **Missing Syntax & Parse Errors:** Runs the TypeScript/JavaScript compiler parser (`ts.createSourceFile`), local Python `ast.parse` (when Python is available), JSON validation, and cross-language delimiter/semicolon checks (`C`, `C++`, `Java`, `Go`, `Rust`, etc.).
  - **Bugs, Security & Design Flaws:** Detects off-by-one loops, unhandled async calls, heap memory leaks (`new[]` without `delete[]`), `eval()`/`exec()`, `innerHTML` XSS risks, SQL f-string injection, mutable default arguments, loose equality, and empty `catch` blocks.
  - **Automatic Rate-Limit Fallback:** Uses `gemini-3.5-flash-lite` by default for fast structured reviews, automatically falls back if a heavier model is rate-limited, and degrades gracefully to local static analysis when offline or without an API key.
- **Main Function & Purpose Breakdown**
  - Explains what the code does in plain English, identifies the entry point (`main()` or primary exported function), and lists inputs, outputs, step-by-step execution flow, side effects, complexity notes, and detected functions.
- **Fixed Code & Unified Diff**
  - Generates a corrected version of your snippet with a summary of applied fixes, a line-by-line unified diff, copy-to-clipboard, and one-click **Load Fix into Editor** to re-verify your code.
- **Interactive Workbench**
  - Line-numbered editor with severity dots in the gutter, click-to-jump from issue cards to exact lines, file upload and drag-and-drop, built-in buggy sample snippets, `Static Only` toggle, and an in-app **Settings** modal for a session-scoped `GEMINI_API_KEY`.

---

## Supported Languages & Models

- **Languages:** Auto-detect, TypeScript, JavaScript, Python, C++, C, Java, Go, Rust, SQL, HTML, CSS, JSON
- **Gemini Models (`@google/genai`):**
  - `gemini-3.5-flash-lite` — Fast default (~1–3s) with high Free Tier quota
  - `gemini-3.8-flash` — Balanced reasoning for deeper bugs
  - `gemini-3.1-pro-preview` — Deepest reasoning for complex logic & concurrency

---

## Project Structure

```text
codeparakh/
├── client/                  # React 19 + Vite frontend
│   ├── index.html
│   └── src/
│       ├── App.tsx          # Main workbench layout & API integration
│       ├── index.css        # Dark workbench theme & accessible UI styles
│       └── components/
│           ├── CodeEditor.tsx      # Line-numbered editor, gutter markers, drag & drop
│           ├── ReportPanel.tsx     # Scorecard, Issues, Main Function & Diff tabs
│           ├── DiffView.tsx        # Line-by-line unified diff & clean fix viewer
│           └── SettingsDialog.tsx  # Native <dialog> for session Gemini API key
├── server/                  # Express 5 + TypeScript backend
│   └── src/
│       ├── index.ts         # Express server, API routes & static client serving
│       ├── staticAnalyzer.ts# Local compiler/AST/delimiter syntax & rule checks
│       ├── geminiReviewer.ts# Gemini Interactions API structured JSON reviewer
│       └── samples.ts       # Built-in sample buggy snippets
├── shared/
│   └── types.ts             # Shared TypeScript types across client & server
├── package.json
├── tsconfig.json
├── tsconfig.server.json
└── vite.config.ts
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Reports server status, whether `GEMINI_API_KEY` is configured, Python AST availability, and supported models |
| `GET` | `/api/samples` | Returns built-in buggy code samples across TypeScript, Python, JavaScript, and C++ |
| `POST` | `/api/review` | Runs hybrid static + Gemini AI review on `{ code, language, filename, model, staticOnly }` |

---

## Local Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- *(Optional)* **Python 3** (`py` or `python3`) for native `ast.parse` Python syntax diagnostics

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and add your Gemini API key (available from [Google AI Studio](https://aistudio.google.com/apikey)):

```env
GEMINI_API_KEY=your_key_here
PORT=3001
```

*(Alternatively, leave `.env` empty and enter a session-scoped key inside the UI via the **Static Mode (Add Key)** button.)*

### 3. Run in development mode
Starts both the Express API (`http://localhost:3001`) and Vite React UI (`http://localhost:5173`):

```bash
npm run dev
```

### 4. Typecheck, test, and production build
```bash
npm run typecheck
npm test
npm run build
npm start
```

---

## Deploying to Render

1. Connect this repository to a **Render Web Service** (Node runtime).
2. Set:
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
3. Add `GEMINI_API_KEY` under **Environment Variables** (or leave it unset if you want visitors to supply their own key in the browser session settings).
