import { GoogleGenAI } from '@google/genai';
import type {
  CodeIssue,
  GeminiModelId,
  IssueCategory,
  IssueSeverity,
  MainFunctionBreakdown,
  ReviewReport,
} from '../../shared/types.js';
import { calculateHealthScore, type StaticAnalysisResult } from './staticAnalyzer.js';

export const SUPPORTED_MODELS: { id: GeminiModelId; label: string; description: string }[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Fast)',
    description: 'Fastest code review & highest Free Tier quota (~1-3s)',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Balanced reasoning for deeper bugs (20 req/day on Free Tier)',
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro',
    description: 'Deepest reasoning for complex architecture and subtle concurrency flaws',
  },
];

const VALID_SEVERITIES = new Set<IssueSeverity>(['critical', 'high', 'medium', 'low', 'info']);
const VALID_CATEGORIES = new Set<IssueCategory>([
  'syntax',
  'bug',
  'security',
  'flaw',
  'performance',
  'style',
]);

const SEVERITY_RANK: Record<IssueSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export interface GeminiRawReview {
  verdict: string;
  issues: Array<{
    title: string;
    severity: IssueSeverity;
    category: IssueCategory;
    line: number;
    endLine?: number;
    description: string;
    whyItMatters: string;
    suggestedFix: string;
    codeSnippet?: string;
  }>;
  mainFunction: MainFunctionBreakdown;
  fixedCode: string;
  fixSummary: string[];
}

const REVIEW_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['verdict', 'issues', 'mainFunction', 'fixedCode', 'fixSummary'],
  properties: {
    verdict: {
      type: 'string',
      description: 'Concise 1-sentence overall verdict on code correctness and quality.',
    },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'title',
          'severity',
          'category',
          'line',
          'description',
          'whyItMatters',
          'suggestedFix',
        ],
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] },
          category: {
            type: 'string',
            enum: ['syntax', 'bug', 'security', 'flaw', 'performance', 'style'],
          },
          line: { type: 'integer', minimum: 1 },
          endLine: { type: 'integer', minimum: 1 },
          description: { type: 'string' },
          whyItMatters: { type: 'string' },
          suggestedFix: { type: 'string' },
          codeSnippet: { type: 'string' },
        },
      },
    },
    mainFunction: {
      type: 'object',
      required: [
        'purposeSummary',
        'entryPointName',
        'entryPointExplanation',
        'inputs',
        'outputs',
        'executionFlow',
        'sideEffects',
        'complexityNote',
        'keyFunctions',
      ],
      properties: {
        purposeSummary: { type: 'string' },
        entryPointName: { type: 'string' },
        entryPointExplanation: { type: 'string' },
        inputs: { type: 'array', items: { type: 'string' } },
        outputs: { type: 'array', items: { type: 'string' } },
        executionFlow: { type: 'array', items: { type: 'string' } },
        sideEffects: { type: 'array', items: { type: 'string' } },
        complexityNote: { type: 'string' },
        keyFunctions: {
          type: 'array',
          items: {
            type: 'object',
            required: ['name', 'role'],
            properties: {
              name: { type: 'string' },
              role: { type: 'string' },
              line: { type: 'integer' },
              inputs: { type: 'string' },
              outputs: { type: 'string' },
            },
          },
        },
      },
    },
    fixedCode: {
      type: 'string',
      description: 'Complete corrected code with all syntax errors, bugs, and security flaws resolved.',
    },
    fixSummary: {
      type: 'array',
      items: { type: 'string' },
    },
  },
};

function formatNumberedCode(code: string): string {
  return code
    .split(/\r?\n/)
    .map((line, i) => `${i + 1}: ${line}`)
    .join('\n');
}

export function parseReviewJson(rawText: string): GeminiRawReview {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unfenced) as GeminiRawReview;
}

export function mergeIssues(staticIssues: CodeIssue[], aiRawIssues: GeminiRawReview['issues'], totalLines: number): CodeIssue[] {
  const merged: CodeIssue[] = staticIssues.map((issue) => ({ ...issue }));

  aiRawIssues.forEach((item, index) => {
    const line = Math.max(1, Math.min(totalLines, Math.round(item.line || 1)));
    const severity: IssueSeverity = VALID_SEVERITIES.has(item.severity) ? item.severity : 'medium';
    const category: IssueCategory = VALID_CATEGORIES.has(item.category) ? item.category : 'bug';

    const existingMatch = merged.find(
      (s) =>
        Math.abs(s.line - line) <= 1 &&
        (s.category === category ||
          (s.category === 'syntax' && category === 'syntax') ||
          s.title.toLowerCase().includes(item.title.toLowerCase().slice(0, 14))),
    );

    if (existingMatch) {
      existingMatch.source = 'hybrid';
      if (item.description && item.description.length > existingMatch.description.length) {
        existingMatch.description = item.description;
      }
      if (item.suggestedFix && item.suggestedFix.length > existingMatch.suggestedFix.length) {
        existingMatch.suggestedFix = item.suggestedFix;
      }
      return;
    }

    merged.push({
      id: `ai-issue-${index + 1}`,
      title: item.title || 'Code issue',
      severity,
      category,
      source: 'ai',
      line,
      endLine: item.endLine ? Math.max(line, Math.min(totalLines, item.endLine)) : undefined,
      description: item.description || '',
      whyItMatters: item.whyItMatters || 'May cause unexpected runtime behavior or maintenance issues.',
      suggestedFix: item.suggestedFix || 'Review and refactor this section.',
      codeSnippet: item.codeSnippet,
    });
  });

  merged.sort((a, b) => {
    const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.line - b.line;
  });

  return merged;
}

function buildStaticOnlyReport(
  code: string,
  staticResult: StaticAnalysisResult,
  verdict: string,
  aiNotice: string,
): ReviewReport {
  const issues = [...staticResult.issues].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.line - b.line,
  );
  return {
    detectedLanguage: staticResult.detectedLanguage,
    healthScore: calculateHealthScore(issues),
    verdict,
    mode: 'static-only',
    aiNotice,
    metrics: staticResult.metrics,
    issues,
    mainFunction: staticResult.fallbackMainFunction,
    fixedCode: code,
    fixSummary: [],
    reviewedAt: new Date().toISOString(),
  };
}

export async function runHybridCodeReview(params: {
  code: string;
  filename?: string;
  model: GeminiModelId;
  apiKey?: string;
  staticOnly?: boolean;
  staticResult: StaticAnalysisResult;
}): Promise<ReviewReport> {
  const { code, filename, model, apiKey, staticOnly, staticResult } = params;
  const resolvedKey = (apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();

  if (staticOnly || !resolvedKey) {
    const issueCount = staticResult.issues.length;
    const verdict =
      issueCount === 0
        ? 'No static syntax errors detected. Run AI review for deep logic, bug, and security analysis.'
        : `Detected ${issueCount} static issue${issueCount === 1 ? '' : 's'} (including syntax/structural checks).`;
    const aiNotice = staticOnly
      ? 'Static-only mode enabled: syntax, delimiter, and local AST rules ran without calling Gemini.'
      : 'GEMINI_API_KEY is not configured yet. Showing local static/AST analysis — add your key in Settings or .env to unlock full Gemini bug detection, main-function explanation, and auto-fix.';

    return buildStaticOnlyReport(code, staticResult, verdict, aiNotice);
  }

  const client = new GoogleGenAI({ apiKey: resolvedKey });
  const totalLines = staticResult.metrics.totalLines;

  const staticContext =
    staticResult.issues.length > 0
      ? staticResult.issues
          .map((i) => `- Line ${i.line} [${i.severity}/${i.category}]: ${i.title} — ${i.description}`)
          .join('\n')
      : 'None detected by local parser.';

  const systemInstruction = `You are CodeParakh, an expert principal software engineer and security code reviewer.
Analyze the provided source code carefully for:
1. Missing syntax (unclosed braces/parens/quotes, missing semicolons/colons, malformed statements).
2. Runtime bugs (null/undefined dereference, off-by-one loops, unhandled async promises/missing await, type mismatches, resource/memory leaks, division by zero).
3. Security flaws (SQL injection, XSS/innerHTML, eval/exec, hardcoded secrets, unsafe deserialization).
4. Design & logic flaws (mutable default args, race conditions, silent catch blocks, unreachable code).
5. Code main function & purpose explanation: clearly explain what the code does overall, what the main/entry function does, its inputs, outputs, step-by-step execution flow, side effects, and complexity.
6. Provide complete corrected fixedCode with all syntax errors, bugs, and security flaws resolved while preserving intended behavior.

Always cite exact 1-based line numbers matching the numbered listing. Be accurate, concrete, and avoid false positives.`;

  const prompt = [
    `Language: ${staticResult.detectedLanguage}`,
    filename ? `Filename: ${filename}` : null,
    '',
    'Preliminary local static/AST findings (verify and expand upon these):',
    staticContext,
    '',
    'Numbered source code:',
    '```',
    formatNumberedCode(code),
    '```',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const callModel = async (targetModel: GeminiModelId) => {
    const interaction = await client.interactions.create(
      {
        model: targetModel,
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: targetModel === 'gemini-3.1-pro-preview' ? 'medium' : 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: REVIEW_RESPONSE_SCHEMA,
        },
      },
      {
        timeout_ms: 22_000,
        retries: { strategy: 'none' },
      },
    );

    if (!interaction.output_text) {
      throw new Error('Gemini returned an empty response.');
    }
    return parseReviewJson(interaction.output_text);
  };

  let activeModel: GeminiModelId = model;
  let aiNotice: string | undefined;
  let parsed: GeminiRawReview;

  try {
    parsed = await callModel(activeModel);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/api key|unauthorized|permission|401|403/i.test(msg)) {
      throw err;
    }

    let fallbackErrorMsg = msg;
    if (activeModel !== 'gemini-3.5-flash-lite') {
      try {
        activeModel = 'gemini-3.5-flash-lite';
        parsed = await callModel(activeModel);
        aiNotice = `${model} was rate-limited or timed out; completed review automatically using ${activeModel}.`;
        const mergedIssues = mergeIssues(staticResult.issues, parsed.issues ?? [], totalLines);
        return {
          detectedLanguage: staticResult.detectedLanguage,
          healthScore: calculateHealthScore(mergedIssues),
          verdict: parsed.verdict || 'Code review completed.',
          mode: 'hybrid',
          modelUsed: activeModel,
          aiNotice,
          metrics: staticResult.metrics,
          issues: mergedIssues,
          mainFunction: parsed.mainFunction ?? staticResult.fallbackMainFunction,
          fixedCode: parsed.fixedCode || code,
          fixSummary: Array.isArray(parsed.fixSummary) ? parsed.fixSummary : [],
          reviewedAt: new Date().toISOString(),
        };
      } catch (fallbackErr) {
        fallbackErrorMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      }
    }

    const issueCount = staticResult.issues.length;
    const verdict =
      issueCount === 0
        ? 'AI rate limit/timeout reached; no static syntax errors detected.'
        : `AI unavailable (${fallbackErrorMsg.slice(0, 90)}); showing ${issueCount} static issue${issueCount === 1 ? '' : 's'}.`;
    return buildStaticOnlyReport(
      code,
      staticResult,
      verdict,
      `Gemini API temporarily unavailable (${fallbackErrorMsg}). Showing local static/AST results.`,
    );
  }

  const mergedIssues = mergeIssues(staticResult.issues, parsed.issues ?? [], totalLines);
  const healthScore = calculateHealthScore(mergedIssues);

  return {
    detectedLanguage: staticResult.detectedLanguage,
    healthScore,
    verdict: parsed.verdict || 'Code review completed.',
    mode: 'hybrid',
    modelUsed: activeModel,
    aiNotice,
    metrics: staticResult.metrics,
    issues: mergedIssues,
    mainFunction: parsed.mainFunction ?? staticResult.fallbackMainFunction,
    fixedCode: parsed.fixedCode || code,
    fixSummary: Array.isArray(parsed.fixSummary) ? parsed.fixSummary : [],
    reviewedAt: new Date().toISOString(),
  };
}
