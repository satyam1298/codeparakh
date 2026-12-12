import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeIssues, parseReviewJson, runHybridCodeReview } from './geminiReviewer.js';
import { runStaticAnalysis } from './staticAnalyzer.js';

test('parseReviewJson strips markdown fences and parses structured review payload', () => {
  const raw = '```json\n{"verdict":"Needs fixes","issues":[],"mainFunction":{"purposeSummary":"Test","entryPointName":"main","entryPointExplanation":"Runs","inputs":[],"outputs":[],"executionFlow":[],"sideEffects":[],"complexityNote":"O(1)","keyFunctions":[]},"fixedCode":"const x = 1;","fixSummary":["Done"]}\n```';
  const parsed = parseReviewJson(raw);
  assert.equal(parsed.verdict, 'Needs fixes');
  assert.equal(parsed.fixedCode, 'const x = 1;');
});

test('mergeIssues deduplicates matching line/category issues as hybrid and sorts by severity', () => {
  const staticIssues = [
    {
      id: 's1',
      title: 'Missing brace',
      severity: 'critical' as const,
      category: 'syntax' as const,
      source: 'static' as const,
      line: 10,
      description: 'Expected }',
      whyItMatters: 'Syntax error',
      suggestedFix: 'Add }',
    },
  ];
  const merged = mergeIssues(
    staticIssues,
    [
      {
        title: 'Unclosed function brace',
        severity: 'critical',
        category: 'syntax',
        line: 10,
        description: 'The function block opened on line 1 is missing its closing brace.',
        whyItMatters: 'Prevents compilation.',
        suggestedFix: 'Add closing brace on line 10.',
      },
      {
        title: 'Unused variable',
        severity: 'low',
        category: 'style',
        line: 3,
        description: 'Unused temp variable.',
        whyItMatters: 'Clutters code.',
        suggestedFix: 'Remove temp.',
      },
    ],
    12,
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].source, 'hybrid');
  assert.equal(merged[1].severity, 'low');
});

test('runHybridCodeReview falls back gracefully to static-only mode when no API key exists', async () => {
  const code = 'function main() {\n  return eval("1+1");\n';
  const staticResult = await runStaticAnalysis(code, 'javascript');
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  try {
    const report = await runHybridCodeReview({
      code,
      model: 'gemini-3.8-flash',
      staticOnly: false,
      staticResult,
    });
    assert.equal(report.mode, 'static-only');
    assert.ok(report.aiNotice?.includes('GEMINI_API_KEY'));
    assert.ok(report.issues.length >= 2);
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
  }
});
