import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import type { GeminiModelId, HealthResponse, ReviewRequest, SupportedLanguage } from '../../shared/types.js';
import { runHybridCodeReview, SUPPORTED_MODELS } from './geminiReviewer.js';
import { SAMPLE_SNIPPETS } from './samples.js';
import { isPythonAvailable, runStaticAnalysis } from './staticAnalyzer.js';

const MAX_CODE_CHARS = 120_000;
const VALID_MODELS = new Set<GeminiModelId>(SUPPORTED_MODELS.map((m) => m.id));

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim());
    const pythonAvailable = await isPythonAvailable();
    const payload: HealthResponse = {
      status: 'ok',
      geminiConfigured,
      pythonAvailable,
      supportedModels: SUPPORTED_MODELS,
    };
    res.json(payload);
  });

  app.get('/api/samples', (_req, res) => {
    res.json({ samples: SAMPLE_SNIPPETS });
  });

  app.post('/api/review', async (req, res) => {
    try {
      const body = req.body as Partial<ReviewRequest> | undefined;
      if (!body || typeof body.code !== 'string' || body.code.trim().length === 0) {
        res.status(400).json({ error: 'Please provide non-empty source code to review.' });
        return;
      }

      if (body.code.length > MAX_CODE_CHARS) {
        res.status(400).json({
          error: `Code exceeds maximum allowed length (${MAX_CODE_CHARS.toLocaleString()} characters).`,
        });
        return;
      }

      const language: SupportedLanguage = body.language ?? 'auto';
      const requestedModel: GeminiModelId =
        body.model && VALID_MODELS.has(body.model) ? body.model : 'gemini-3.5-flash-lite';
      const headerKey = typeof req.headers['x-gemini-api-key'] === 'string'
        ? req.headers['x-gemini-api-key'].trim()
        : undefined;

      const staticResult = await runStaticAnalysis(body.code, language, body.filename);
      const report = await runHybridCodeReview({
        code: body.code,
        filename: body.filename,
        model: requestedModel,
        apiKey: headerKey,
        staticOnly: Boolean(body.staticOnly),
        staticResult,
      });

      res.json(report);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected error while reviewing code.';
      const status = /api key|unauthorized|permission|401|403/i.test(message) ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidateDistDirs = [
    path.resolve(__dirname, '../../dist/client'),
    path.resolve(__dirname, '../../../../dist/client'),
    path.resolve(process.cwd(), 'dist/client'),
  ];
  const clientDistDir = candidateDistDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
  if (clientDistDir) {
    app.use(express.static(clientDistDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  app.listen(port, () => {
    console.log(`CodeParakh API server listening on http://localhost:${port}`);
  });
}
