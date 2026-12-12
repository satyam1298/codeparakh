# CodeParakh

AI-powered + static syntax code review workbench built with React, TypeScript, Express, and the Google Gemini API (`@google/genai`).

## Features

- **Hybrid Static + AI Code Review**
  - **Missing Syntax & Parse Errors**: Uses the TypeScript/JavaScript compiler parser, Python `ast.parse` (when Python is installed), JSON parser, and cross-language delimiter/semicolon checks (`C`, `C++`, `Java`, `Go`, `Rust`, etc.).
  - **Bugs, Security & Design Flaws**: Detects off-by-one loops, memory leaks, `eval()`/`innerHTML` XSS, SQL injection, mutable default arguments, unhandled async calls, and logic bugs.
- **Main Function & Purpose Breakdown**: Summarizes what the code does, its entry point (`main()` or primary exported function), inputs, outputs, execution flow, side effects, and complexity.
- **Fixed Code & Unified Diff**: Generates corrected code with a line-by-line diff and one-click apply back to the editor.

## Setup

1. Copy `.env.example` to `.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your_key_here
PORT=3001
```

You can also enter a session-scoped API key directly inside the app via the **Static Mode (Add Key)** / **Settings** button.

2. Start development mode (Express API on `:3001` + Vite React UI on `:5173`):

```bash
npm run dev
```

3. Run tests, typecheck, or production build:

```bash
npm test
npm run typecheck
npm run build
npm start
```
