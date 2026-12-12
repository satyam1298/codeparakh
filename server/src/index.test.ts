import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from './index.js';

test('HTTP endpoints /api/health, /api/samples, and /api/review respond cleanly', async () => {
  const app = createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { status: string; supportedModels: unknown[] };
    assert.equal(health.status, 'ok');
    assert.ok(health.supportedModels.length >= 3);

    const samplesRes = await fetch(`${baseUrl}/api/samples`);
    assert.equal(samplesRes.status, 200);
    const samplesData = (await samplesRes.json()) as { samples: unknown[] };
    assert.ok(samplesData.samples.length >= 4);

    const reviewRes = await fetch(`${baseUrl}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'function main(x) {\n  return eval(x);\n',
        language: 'javascript',
        staticOnly: true,
      }),
    });
    assert.equal(reviewRes.status, 200);
    const report = (await reviewRes.json()) as {
      detectedLanguage: string;
      issues: Array<{ category: string }>;
      mainFunction: { entryPointName: string };
    };
    assert.equal(report.detectedLanguage, 'javascript');
    assert.ok(report.issues.some((i) => i.category === 'syntax'));
    assert.ok(report.issues.some((i) => i.category === 'security'));
    assert.ok(report.mainFunction.entryPointName.includes('main'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
