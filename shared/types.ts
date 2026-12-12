export type SupportedLanguage =
  | 'auto'
  | 'typescript'
  | 'javascript'
  | 'python'
  | 'java'
  | 'cpp'
  | 'c'
  | 'go'
  | 'rust'
  | 'html'
  | 'css'
  | 'sql'
  | 'json';

export type GeminiModelId = 'gemini-3.8-flash' | 'gemini-3.1-pro-preview' | 'gemini-3.5-flash-lite';

export type IssueSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type IssueCategory =
  | 'syntax'
  | 'bug'
  | 'security'
  | 'flaw'
  | 'performance'
  | 'style';

export type IssueSource = 'static' | 'ai' | 'hybrid';

export interface CodeIssue {
  id: string;
  title: string;
  severity: IssueSeverity;
  category: IssueCategory;
  source: IssueSource;
  line: number;
  endLine?: number;
  column?: number;
  description: string;
  whyItMatters: string;
  suggestedFix: string;
  codeSnippet?: string;
}

export interface FunctionSummary {
  name: string;
  role: string;
  line?: number;
  inputs?: string;
  outputs?: string;
}

export interface MainFunctionBreakdown {
  purposeSummary: string;
  entryPointName: string;
  entryPointExplanation: string;
  inputs: string[];
  outputs: string[];
  executionFlow: string[];
  sideEffects: string[];
  complexityNote: string;
  keyFunctions: FunctionSummary[];
}

export interface CodeMetrics {
  totalLines: number;
  codeLines: number;
  blankLines: number;
  commentLines: number;
  detectedFunctions: number;
  estimatedComplexity: 'low' | 'moderate' | 'high';
}

export interface ReviewRequest {
  code: string;
  language: SupportedLanguage;
  filename?: string;
  model?: GeminiModelId;
  staticOnly?: boolean;
}

export interface ReviewReport {
  detectedLanguage: Exclude<SupportedLanguage, 'auto'>;
  healthScore: number;
  verdict: string;
  mode: 'hybrid' | 'static-only';
  modelUsed?: string;
  aiNotice?: string;
  metrics: CodeMetrics;
  issues: CodeIssue[];
  mainFunction: MainFunctionBreakdown;
  fixedCode: string;
  fixSummary: string[];
  reviewedAt: string;
}

export interface SampleSnippet {
  id: string;
  title: string;
  language: Exclude<SupportedLanguage, 'auto'>;
  filename: string;
  description: string;
  code: string;
}

export interface HealthResponse {
  status: 'ok';
  geminiConfigured: boolean;
  pythonAvailable: boolean;
  supportedModels: { id: GeminiModelId; label: string; description: string }[];
}
