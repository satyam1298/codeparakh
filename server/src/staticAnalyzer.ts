import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ts from 'typescript';
import type {
  CodeIssue,
  CodeMetrics,
  FunctionSummary,
  IssueSeverity,
  MainFunctionBreakdown,
  SupportedLanguage,
} from '../../shared/types.js';

const execFileAsync = promisify(execFile);

export type ConcreteLanguage = Exclude<SupportedLanguage, 'auto'>;

export interface StaticAnalysisResult {
  detectedLanguage: ConcreteLanguage;
  issues: CodeIssue[];
  metrics: CodeMetrics;
  fallbackMainFunction: MainFunctionBreakdown;
}

const EXTENSION_MAP: Record<string, ConcreteLanguage> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.java': 'java',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.cxx': 'cpp',
  '.hpp': 'cpp',
  '.h': 'cpp',
  '.c': 'c',
  '.go': 'go',
  '.rs': 'rust',
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.sql': 'sql',
  '.json': 'json',
};

export function detectLanguage(
  code: string,
  requested: SupportedLanguage,
  filename?: string,
): ConcreteLanguage {
  if (requested !== 'auto') {
    return requested;
  }

  if (filename) {
    const lower = filename.toLowerCase();
    const dotIdx = lower.lastIndexOf('.');
    if (dotIdx !== -1) {
      const ext = lower.slice(dotIdx);
      if (EXTENSION_MAP[ext]) {
        return EXTENSION_MAP[ext];
      }
    }
  }

  const trimmed = code.trim();
  if (!trimmed) return 'javascript';

  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && /"\s*:/.test(trimmed)) {
    return 'json';
  }
  if (/^\s*<!doctype html|<html[\s>]/i.test(trimmed)) {
    return 'html';
  }
  if (/^\s*#include\s*<|std::|cout\s*<<|nullptr/.test(code)) {
    return /std::|class\s+\w+|cout|iostream|vector<|new\s+\w+\[/.test(code) ? 'cpp' : 'c';
  }
  if (/\bpackage\s+main\b|\bfunc\s+\w+\s*\(/.test(code) && /\bfmt\.|\b:=\b/.test(code)) {
    return 'go';
  }
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\b|\bprintln!\s*\(/.test(code)) {
    return 'rust';
  }
  if (/\bpublic\s+class\s+\w+|\bSystem\.out\.println\b|\bpublic\s+static\s+void\s+main\b/.test(code)) {
    return 'java';
  }
  if (/^\s*(def|class|async\s+def)\s+\w+.*[:)]/m.test(code) || /\bimport\s+sqlite3\b|\bprint\s*\(/.test(code)) {
    if (!/\bfunction\b|\bconst\b|\blet\b|=>/.test(code)) {
      return 'python';
    }
  }
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|WITH)\b/im.test(trimmed)) {
    return 'sql';
  }
  if (/\b(interface|type)\s+\w+\s*[={]|:\s*(string|number|boolean|Promise<|Array<)/.test(code)) {
    return 'typescript';
  }
  if (/^[.#@a-zA-Z0-9_-]+\s*\{[^}]*:[^}]*\}/m.test(code) && !/\bfunction\b|\bconst\b/.test(code)) {
    return 'css';
  }

  return 'javascript';
}

let cachedPythonAvailable: boolean | null = null;

export async function isPythonAvailable(): Promise<boolean> {
  if (cachedPythonAvailable !== null) {
    return cachedPythonAvailable;
  }
  try {
    await execFileAsync('py', ['--version'], { timeout: 2500 });
    cachedPythonAvailable = true;
  } catch {
    try {
      await execFileAsync('python3', ['--version'], { timeout: 2500 });
      cachedPythonAvailable = true;
    } catch {
      cachedPythonAvailable = false;
    }
  }
  return cachedPythonAvailable;
}

function getLineSnippet(lines: string[], lineNumber: number): string {
  const idx = Math.max(0, Math.min(lines.length - 1, lineNumber - 1));
  return (lines[idx] ?? '').trimEnd();
}

function computeMetrics(code: string, detectedFunctions: number): CodeMetrics {
  const lines = code.split(/\r?\n/);
  let blankLines = 0;
  let commentLines = 0;
  let inBlockComment = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      blankLines++;
      continue;
    }
    if (inBlockComment) {
      commentLines++;
      if (line.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }
    if (line.startsWith('/*')) {
      commentLines++;
      if (!line.includes('*/')) {
        inBlockComment = true;
      }
      continue;
    }
    if (line.startsWith('//') || line.startsWith('#') || line.startsWith('--')) {
      commentLines++;
    }
  }

  const totalLines = lines.length;
  const codeLines = Math.max(0, totalLines - blankLines - commentLines);
  const branchCount = (code.match(/\b(if|else\s+if|elif|for|while|switch|case|catch|except|\?\s*[^:]+:)\b/g) ?? []).length;
  const estimatedComplexity: CodeMetrics['estimatedComplexity'] =
    branchCount > 14 || codeLines > 160 ? 'high' : branchCount > 5 || codeLines > 60 ? 'moderate' : 'low';

  return {
    totalLines,
    codeLines,
    blankLines,
    commentLines,
    detectedFunctions,
    estimatedComplexity,
  };
}

function analyzeTypeScriptOrJs(
  code: string,
  language: 'typescript' | 'javascript',
  filename?: string,
): { issues: CodeIssue[]; functions: FunctionSummary[] } {
  const issues: CodeIssue[] = [];
  const functions: FunctionSummary[] = [];
  const lines = code.split(/\r?\n/);
  const virtualName = filename || (language === 'typescript' ? 'input.tsx' : 'input.jsx');
  const scriptKind =
    language === 'typescript'
      ? virtualName.endsWith('.tsx')
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS
      : virtualName.endsWith('.jsx')
        ? ts.ScriptKind.JSX
        : ts.ScriptKind.JS;

  const sourceFile = ts.createSourceFile(
    virtualName,
    code,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  const parseDiagnostics = (sourceFile as ts.SourceFile & { parseDiagnostics?: ts.DiagnosticWithLocation[] })
    .parseDiagnostics ?? [];

  for (let i = 0; i < parseDiagnostics.length; i++) {
    const diag = parseDiagnostics[i];
    const start = diag.start ?? 0;
    const pos = sourceFile.getLineAndCharacterOfPosition(start);
    const message = ts.flattenDiagnosticMessageText(diag.messageText, ' ');
    const line = pos.line + 1;
    issues.push({
      id: `static-ts-syntax-${i + 1}`,
      title: `Syntax Error: ${message.slice(0, 64)}${message.length > 64 ? '...' : ''}`,
      severity: 'critical',
      category: 'syntax',
      source: 'static',
      line,
      column: pos.character + 1,
      description: message,
      whyItMatters: 'Syntax errors prevent the code from compiling or executing.',
      suggestedFix: `Check line ${line}, column ${pos.character + 1} for missing tokens, brackets, or malformed syntax.`,
      codeSnippet: getLineSnippet(lines, line),
    });
  }

  let issueSeq = 1;
  const pushStaticIssue = (
    node: ts.Node,
    partial: Omit<CodeIssue, 'id' | 'source' | 'line' | 'column' | 'codeSnippet'>,
  ) => {
    const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const line = pos.line + 1;
    issues.push({
      id: `static-ts-rule-${issueSeq++}`,
      source: 'static',
      line,
      column: pos.character + 1,
      codeSnippet: getLineSnippet(lines, line),
      ...partial,
    });
  };

  function visit(node: ts.Node) {
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node)
    ) {
      const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      let name = 'anonymous';
      if (ts.isFunctionDeclaration(node) && node.name) {
        name = node.name.text;
      } else if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) {
        name = node.name.text;
      } else if (
        (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
        ts.isVariableDeclaration(node.parent) &&
        ts.isIdentifier(node.parent.name)
      ) {
        name = node.parent.name.text;
      }
      const params = node.parameters.map((p) => p.getText(sourceFile)).join(', ');
      functions.push({
        name,
        role: name === 'main' ? 'Primary entry function' : 'Function / handler',
        line: pos.line + 1,
        inputs: params || 'none',
      });
    }

    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === 'eval') {
        pushStaticIssue(node, {
          title: 'Unsafe dynamic code execution via eval()',
          severity: 'critical',
          category: 'security',
          description: 'eval() executes arbitrary strings as code, exposing the app to code injection.',
          whyItMatters: 'Untrusted input reaching eval() leads to remote code execution or XSS.',
          suggestedFix: 'Replace eval() with safe expression parsing, property lookup, or JSON.parse().',
        });
      }
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      node.left.name.text === 'innerHTML'
    ) {
      pushStaticIssue(node, {
        title: 'Potential XSS risk assigning directly to innerHTML',
        severity: 'high',
        category: 'security',
        description: 'Direct innerHTML assignment with unescaped strings allows HTML/script injection.',
        whyItMatters: 'Attackers can inject <script> or event-handler payloads into the DOM.',
        suggestedFix: 'Use textContent, DOM element creation (createElement), or sanitize HTML first.',
      });
    }

    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken)
    ) {
      const rightText = node.right.getText(sourceFile);
      if (rightText !== 'null' && rightText !== 'undefined') {
        pushStaticIssue(node, {
          title: `Loose equality operator (${node.operatorToken.getText(sourceFile)})`,
          severity: 'low',
          category: 'flaw',
          description: 'Loose equality performs implicit type coercion which can produce unexpected truthy/falsy matches.',
          whyItMatters: 'Coercion bugs like "0" == false are hard to spot during debugging.',
          suggestedFix: 'Use strict equality (=== or !==).',
        });
      }
    }

    if (ts.isVariableDeclarationList(node) && (node.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0) {
      pushStaticIssue(node, {
        title: 'Legacy var declaration',
        severity: 'low',
        category: 'style',
        description: 'var is function-scoped and hoisted, which can leak loop or block variables.',
        whyItMatters: 'Block-scoped let/const prevents accidental variable hoisting bugs.',
        suggestedFix: 'Replace var with const (preferred) or let.',
      });
    }

    if (ts.isForStatement(node) && node.condition && ts.isBinaryExpression(node.condition)) {
      if (
        node.condition.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken &&
        ts.isPropertyAccessExpression(node.condition.right) &&
        node.condition.right.name.text === 'length'
      ) {
        pushStaticIssue(node, {
          title: 'Off-by-one loop condition (<= .length)',
          severity: 'high',
          category: 'bug',
          description: 'Looping while index <= array.length accesses array[array.length], which is undefined.',
          whyItMatters: 'Reading properties on undefined throws a TypeError at runtime.',
          suggestedFix: 'Change <= to < so iteration stops at array.length - 1.',
        });
      }
    }

    if (ts.isCatchClause(node) && node.block.statements.length === 0) {
      pushStaticIssue(node, {
        title: 'Empty catch block silently swallows errors',
        severity: 'medium',
        category: 'flaw',
        description: 'Errors thrown in the try block are caught and ignored without logging or recovery.',
        whyItMatters: 'Silent failures mask root causes and leave application state inconsistent.',
        suggestedFix: 'Log the error, surface feedback, or rethrow if the caller should handle it.',
      });
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return { issues, functions };
}

async function checkPythonAst(code: string): Promise<CodeIssue | null> {
  const script = [
    'import ast, json, sys',
    'src = sys.stdin.read()',
    'try:',
    '    ast.parse(src)',
    'except SyntaxError as e:',
    '    print(json.dumps({"line": e.lineno or 1, "offset": e.offset or 1, "msg": e.msg, "type": type(e).__name__}))',
  ].join('\n');

  const runCmd = async (cmd: string) => {
    const child = execFile(cmd, ['-c', script], { timeout: 3000 });
    return new Promise<string>((resolve, reject) => {
      let out = '';
      let err = '';
      child.stdout?.on('data', (d) => (out += String(d)));
      child.stderr?.on('data', (d) => (err += String(d)));
      child.on('error', reject);
      child.on('close', (exitCode) => {
        if (exitCode === 0) resolve(out.trim());
        else reject(new Error(err || `Exited with ${exitCode}`));
      });
      child.stdin?.write(code);
      child.stdin?.end();
    });
  };

  let output = '';
  try {
    output = await runCmd('py');
  } catch {
    try {
      output = await runCmd('python3');
    } catch {
      return null;
    }
  }

  if (!output) return null;
  try {
    const parsed = JSON.parse(output) as { line: number; offset: number; msg: string; type: string };
    const lines = code.split(/\r?\n/);
    return {
      id: 'static-py-ast-1',
      title: `${parsed.type}: ${parsed.msg}`,
      severity: 'critical',
      category: 'syntax',
      source: 'static',
      line: parsed.line,
      column: parsed.offset,
      description: `Python parser reported ${parsed.type} (${parsed.msg}) at line ${parsed.line}, column ${parsed.offset}.`,
      whyItMatters: 'Python cannot parse or execute the module until this syntax error is fixed.',
      suggestedFix: `Inspect line ${parsed.line} for missing colons (:), mismatched brackets, or invalid indentation.`,
      codeSnippet: getLineSnippet(lines, parsed.line),
    };
  } catch {
    return null;
  }
}

async function analyzePython(code: string): Promise<{ issues: CodeIssue[]; functions: FunctionSummary[] }> {
  const issues: CodeIssue[] = [];
  const functions: FunctionSummary[] = [];
  const lines = code.split(/\r?\n/);

  const astIssue = await checkPythonAst(code);
  if (astIssue) {
    issues.push(astIssue);
  }

  let seq = 1;
  lines.forEach((raw, idx) => {
    const lineNum = idx + 1;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const defMatch = trimmed.match(/^(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)?/);
    if (defMatch) {
      functions.push({
        name: defMatch[1],
        role: defMatch[1] === 'main' ? 'Primary entry function' : 'Python function',
        line: lineNum,
        inputs: defMatch[2]?.trim() || 'none',
      });

      if (!trimmed.endsWith(':') && !trimmed.includes('#') && !trimmed.endsWith('\\') && !astIssue) {
        issues.push({
          id: `static-py-colon-${seq++}`,
          title: `Missing colon ':' after def ${defMatch[1]}`,
          severity: 'critical',
          category: 'syntax',
          source: 'static',
          line: lineNum,
          description: 'Python function definitions must end with a colon (:).',
          whyItMatters: 'Python raises SyntaxError without the trailing colon.',
          suggestedFix: `Append ':' to the end of line ${lineNum}.`,
          codeSnippet: trimmed,
        });
      }

      if (/=\s*(\[\]|\{\}|\bset\(\))/.test(defMatch[2] ?? '')) {
        issues.push({
          id: `static-py-mutable-default-${seq++}`,
          title: `Mutable default argument in ${defMatch[1]}()`,
          severity: 'high',
          category: 'bug',
          source: 'static',
          line: lineNum,
          description: 'Using a mutable default ([] or {}) shares the same object across all function calls.',
          whyItMatters: 'State leaks unpredictably between invocations of the function.',
          suggestedFix: 'Default the parameter to None and initialize a fresh list/dict inside the function body.',
          codeSnippet: trimmed,
        });
      }
    }

    if (/f["'].*\b(SELECT|INSERT|UPDATE|DELETE)\b.*\{/i.test(trimmed) || /\.execute\(\s*f["']/.test(trimmed)) {
      issues.push({
        id: `static-py-sqli-${seq++}`,
        title: 'Potential SQL Injection via string interpolation',
        severity: 'critical',
        category: 'security',
        source: 'static',
        line: lineNum,
        description: 'SQL query is constructed using an f-string or string formatting instead of parameterized bindings.',
        whyItMatters: 'Malicious input can alter query structure and leak or corrupt database records.',
        suggestedFix: 'Use parameterized queries such as cursor.execute("... WHERE col = ?", (value,)).',
        codeSnippet: trimmed,
      });
    }

    if (/^\s*except\s*:\s*$/.test(raw)) {
      issues.push({
        id: `static-py-bare-except-${seq++}`,
        title: 'Bare except clause catches system-exiting exceptions',
        severity: 'medium',
        category: 'flaw',
        source: 'static',
        line: lineNum,
        description: 'A bare except: catches KeyboardInterrupt and SystemExit in addition to runtime errors.',
        whyItMatters: 'Makes debugging harder and can prevent clean shutdown.',
        suggestedFix: 'Catch a specific exception such as except Exception as exc:.',
        codeSnippet: trimmed,
      });
    }

    if (/\b(eval|exec)\s*\(/.test(trimmed)) {
      issues.push({
        id: `static-py-eval-${seq++}`,
        title: 'Dangerous use of eval()/exec()',
        severity: 'critical',
        category: 'security',
        source: 'static',
        line: lineNum,
        description: 'Dynamic code execution can run arbitrary Python payloads.',
        whyItMatters: 'Severe security risk if any user-controlled value reaches this call.',
        suggestedFix: 'Use ast.literal_eval() for literals or explicit parsing logic.',
        codeSnippet: trimmed,
      });
    }
  });

  return { issues, functions };
}

function analyzeDelimitersAndGenericSyntax(
  code: string,
  language: ConcreteLanguage,
): { issues: CodeIssue[]; functions: FunctionSummary[] } {
  const issues: CodeIssue[] = [];
  const functions: FunctionSummary[] = [];
  const lines = code.split(/\r?\n/);

  if (language === 'json') {
    try {
      JSON.parse(code);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON';
      const posMatch = msg.match(/position\s+(\d+)/i);
      let line = 1;
      let column = 1;
      if (posMatch) {
        const offset = Number(posMatch[1]);
        const prefix = code.slice(0, offset);
        const prefixLines = prefix.split(/\r?\n/);
        line = prefixLines.length;
        column = (prefixLines[prefixLines.length - 1]?.length ?? 0) + 1;
      }
      issues.push({
        id: 'static-json-syntax-1',
        title: 'Invalid JSON syntax',
        severity: 'critical',
        category: 'syntax',
        source: 'static',
        line,
        column,
        description: msg,
        whyItMatters: 'JSON parsers reject trailing commas, single quotes, and missing braces.',
        suggestedFix: `Fix JSON formatting around line ${line}, column ${column}.`,
        codeSnippet: getLineSnippet(lines, line),
      });
    }
    return { issues, functions };
  }

  // Track (), {}, [] while ignoring comments and strings
  const stack: Array<{ ch: string; line: number; col: number }> = [];
  const pairs: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
  const closingToOpening: Record<string, string> = { ')': '(', '}': '{', ']': '[' };

  let line = 1;
  let col = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;
  let seq = 1;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '\n') {
      line++;
      col = 0;
      inLineComment = false;
      continue;
    }
    col++;

    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
        col++;
      }
      continue;
    }

    const prev = code[i - 1];
    const escaped = prev === '\\' && code[i - 2] !== '\\';

    if (inSingle) {
      if (ch === "'" && !escaped) inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && !escaped) inDouble = false;
      continue;
    }
    if (inBacktick) {
      if (ch === '`' && !escaped) inBacktick = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      col++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      col++;
      continue;
    }
    if ((language === 'python' || language === 'sql') && ch === '#') {
      inLineComment = true;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`' && (language === 'javascript' || language === 'typescript' || language === 'go')) {
      inBacktick = true;
      continue;
    }

    if (pairs[ch]) {
      stack.push({ ch, line, col });
    } else if (closingToOpening[ch]) {
      const top = stack[stack.length - 1];
      if (!top) {
        issues.push({
          id: `static-delim-extra-${seq++}`,
          title: `Unexpected closing '${ch}'`,
          severity: 'critical',
          category: 'syntax',
          source: 'static',
          line,
          column: col,
          description: `Found closing '${ch}' without a matching '${closingToOpening[ch]}'.`,
          whyItMatters: 'Mismatched delimiters break compilation or parsing.',
          suggestedFix: `Remove the extra '${ch}' or add the missing '${closingToOpening[ch]}'.`,
          codeSnippet: getLineSnippet(lines, line),
        });
      } else if (top.ch !== closingToOpening[ch]) {
        issues.push({
          id: `static-delim-mismatch-${seq++}`,
          title: `Mismatched delimiter: expected '${pairs[top.ch]}' but found '${ch}'`,
          severity: 'critical',
          category: 'syntax',
          source: 'static',
          line,
          column: col,
          description: `'${top.ch}' opened on line ${top.line} was closed by '${ch}' on line ${line}.`,
          whyItMatters: 'Mismatched brackets prevent the parser from interpreting block boundaries.',
          suggestedFix: `Replace '${ch}' with '${pairs[top.ch]}' or close '${top.ch}' before line ${line}.`,
          codeSnippet: getLineSnippet(lines, line),
        });
        stack.pop();
      } else {
        stack.pop();
      }
    }
  }

  for (const unclosed of stack) {
    issues.push({
      id: `static-delim-unclosed-${seq++}`,
      title: `Missing closing '${pairs[unclosed.ch]}'`,
      severity: 'critical',
      category: 'syntax',
      source: 'static',
      line: unclosed.line,
      column: unclosed.col,
      description: `'${unclosed.ch}' opened at line ${unclosed.line}, column ${unclosed.col} is never closed.`,
      whyItMatters: 'Unclosed blocks or parentheses cause fatal syntax/parse errors.',
      suggestedFix: `Add the missing '${pairs[unclosed.ch]}' at the appropriate closing location.`,
      codeSnippet: getLineSnippet(lines, unclosed.line),
    });
  }

  // Language-specific function & flaw extraction for C/C++/Java/Go/Rust
  if (['c', 'cpp', 'java', 'go', 'rust'].includes(language)) {
    lines.forEach((raw, idx) => {
      const lineNum = idx + 1;
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('#')) {
        return;
      }

      const fnMatch =
        language === 'go'
          ? trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([a-zA-Z_]\w*)\s*\(([^)]*)\)/)
          : language === 'rust'
            ? trimmed.match(/^(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)/)
            : trimmed.match(/^(?:public|private|protected|static|\s)*[\w:<>*&\s]+\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)\s*(?:\{|$)/);

      if (fnMatch && !['if', 'for', 'while', 'switch', 'catch'].includes(fnMatch[1])) {
        functions.push({
          name: fnMatch[1],
          role: fnMatch[1] === 'main' ? 'Program entry point' : 'Function / method',
          line: lineNum,
          inputs: fnMatch[2]?.trim() || 'none',
        });
      }

      if (['c', 'cpp', 'java'].includes(language)) {
        const looksLikeStatement =
          /^(?:return\b|std::\w+|printf\s*\(|System\.out|int\s+|double\s+|float\s+|char\s+|bool\s+|auto\s+|String\s+|[\w.*>-]+\s*=[^=])/.test(
            trimmed,
          );
        const endsCleanly = /[;{}:,\\()]$/.test(trimmed);
        if (looksLikeStatement && !endsCleanly && !trimmed.includes('for (') && !trimmed.includes('if (')) {
          issues.push({
            id: `static-cstyle-semi-${seq++}`,
            title: 'Possible missing semicolon (;)',
            severity: 'critical',
            category: 'syntax',
            source: 'static',
            line: lineNum,
            description: `Statement on line ${lineNum} appears to be missing a terminating semicolon ';'.`,
            whyItMatters: 'Statements in C/C++/Java must end with a semicolon to compile.',
            suggestedFix: `Add ';' at the end of line ${lineNum}.`,
            codeSnippet: trimmed,
          });
        }
      }

      if ((language === 'c' || language === 'cpp') && /\bnew\s+\w+\s*\[/.test(trimmed) && !/\bdelete\s*\[/.test(code)) {
        issues.push({
          id: `static-cpp-leak-${seq++}`,
          title: 'Heap allocation with new[] without matching delete[]',
          severity: 'high',
          category: 'bug',
          source: 'static',
          line: lineNum,
          description: 'Memory allocated with new[] is never freed with delete[] in this snippet.',
          whyItMatters: 'Causes memory leaks and undermines RAII safety.',
          suggestedFix: 'Prefer std::vector or std::unique_ptr<T[]>, or call delete[] before returning.',
          codeSnippet: trimmed,
        });
      }

      if (/for\s*\([^;]*;\s*\w+\s*<=\s*(?:count|size|len|length|n)\s*;/.test(trimmed)) {
        issues.push({
          id: `static-cstyle-oob-${seq++}`,
          title: 'Potential off-by-one loop condition (<= bound)',
          severity: 'high',
          category: 'bug',
          source: 'static',
          line: lineNum,
          description: 'Looping with <= against a size/count variable commonly reads one element past the array end.',
          whyItMatters: 'Out-of-bounds access causes undefined behavior or crashes.',
          suggestedFix: 'Use < instead of <= when indexing 0-based arrays.',
          codeSnippet: trimmed,
        });
      }
    });
  }

  return { issues, functions };
}

function buildFallbackMainFunction(
  language: ConcreteLanguage,
  functions: FunctionSummary[],
  metrics: CodeMetrics,
): MainFunctionBreakdown {
  const mainFn =
    functions.find((f) => f.name === 'main') ??
    functions.find((f) => /^(calculate|process|run|init|app|handle|index)/i.test(f.name)) ??
    functions[0];

  if (!mainFn) {
    return {
      purposeSummary: `This ${language} snippet contains ${metrics.codeLines} executable lines of top-level logic without named function declarations.`,
      entryPointName: 'Top-level script',
      entryPointExplanation:
        'Execution runs sequentially from top to bottom. Enable Gemini AI review for a detailed semantic walkthrough.',
      inputs: ['Top-level variables or environment inputs'],
      outputs: ['Console output or evaluated expressions'],
      executionFlow: ['Runs top-level statements in file order.'],
      sideEffects: ['None statically detected (run AI review for deeper side-effect analysis).'],
      complexityNote: `Estimated structural complexity: ${metrics.estimatedComplexity}.`,
      keyFunctions: [],
    };
  }

  return {
    purposeSummary: `A ${language} module defining ${functions.length} function${functions.length === 1 ? '' : 's'}, centered around ${mainFn.name}().`,
    entryPointName: `${mainFn.name}(${mainFn.inputs === 'none' ? '' : mainFn.inputs ?? ''})`,
    entryPointExplanation: `${mainFn.name} appears to be the primary entry point (defined around line ${mainFn.line ?? 1}). Configure a Gemini API key for full AI semantic explanation of its logic.`,
    inputs: mainFn.inputs && mainFn.inputs !== 'none' ? mainFn.inputs.split(',').map((s) => s.trim()) : ['No explicit parameters'],
    outputs: ['Return value or side effects from entry point'],
    executionFlow: functions.slice(0, 5).map((f) => `Defines ${f.name}(${f.inputs ?? ''}) at line ${f.line ?? '?'}`),
    sideEffects: ['Run AI review to inspect I/O, network, and state mutations.'],
    complexityNote: `Estimated structural complexity: ${metrics.estimatedComplexity} across ${metrics.codeLines} lines of code.`,
    keyFunctions: functions,
  };
}

export function calculateHealthScore(issues: CodeIssue[]): number {
  const penalties: Record<IssueSeverity, number> = {
    critical: 22,
    high: 14,
    medium: 7,
    low: 3,
    info: 0,
  };
  const totalPenalty = issues.reduce((acc, issue) => acc + penalties[issue.severity], 0);
  return Math.max(5, Math.min(100, 100 - totalPenalty));
}

export async function runStaticAnalysis(
  code: string,
  requestedLanguage: SupportedLanguage,
  filename?: string,
): Promise<StaticAnalysisResult> {
  const detectedLanguage = detectLanguage(code, requestedLanguage, filename);
  let issues: CodeIssue[] = [];
  let functions: FunctionSummary[] = [];

  if (detectedLanguage === 'typescript' || detectedLanguage === 'javascript') {
    const res = analyzeTypeScriptOrJs(code, detectedLanguage, filename);
    issues = res.issues;
    functions = res.functions;
  } else if (detectedLanguage === 'python') {
    const res = await analyzePython(code);
    issues = res.issues;
    functions = res.functions;
    // Also run delimiter checker for unclosed parens/brackets if AST wasn't available or to give exact bracket info
    const delim = analyzeDelimitersAndGenericSyntax(code, 'python');
    for (const d of delim.issues) {
      if (!issues.some((existing) => existing.line === d.line && existing.category === 'syntax')) {
        issues.push(d);
      }
    }
  } else {
    const res = analyzeDelimitersAndGenericSyntax(code, detectedLanguage);
    issues = res.issues;
    functions = res.functions;
  }

  const metrics = computeMetrics(code, functions.length);
  const fallbackMainFunction = buildFallbackMainFunction(detectedLanguage, functions, metrics);

  return {
    detectedLanguage,
    issues,
    metrics,
    fallbackMainFunction,
  };
}
