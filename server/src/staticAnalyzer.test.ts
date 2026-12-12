import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLanguage, runStaticAnalysis } from './staticAnalyzer.js';

test('detectLanguage identifies TypeScript, Python, and C++ snippets', () => {
  assert.equal(detectLanguage('interface User { id: string; }\nconst n: number = 1;', 'auto'), 'typescript');
  assert.equal(detectLanguage('def greet(name):\n    print(name)\n', 'auto'), 'python');
  assert.equal(detectLanguage('#include <iostream>\nint main() { std::cout << 1; }', 'auto'), 'cpp');
  assert.equal(detectLanguage('anything', 'auto', 'service.py'), 'python');
});

test('runStaticAnalysis catches TypeScript missing closing brace and off-by-one bug', async () => {
  const code = `
export function sumAll(nums: number[]) {
  let total = 0;
  for (let i = 0; i <= nums.length; i++) {
    total += nums[i];
  }
  return total;
`;
  const result = await runStaticAnalysis(code, 'typescript', 'sum.ts');
  assert.equal(result.detectedLanguage, 'typescript');
  assert.ok(result.issues.some((i) => i.category === 'syntax' && i.severity === 'critical'));
  assert.ok(result.issues.some((i) => i.category === 'bug' && i.title.includes('Off-by-one')));
  assert.equal(result.fallbackMainFunction.keyFunctions[0]?.name, 'sumAll');
});

test('runStaticAnalysis catches Python missing colon and SQL injection', async () => {
  const code = `
import sqlite3
def find_user(cursor, name)
    cursor.execute(f"SELECT * FROM users WHERE name = '{name}'")
`;
  const result = await runStaticAnalysis(code, 'python', 'users.py');
  assert.equal(result.detectedLanguage, 'python');
  assert.ok(result.issues.some((i) => i.category === 'syntax'));
  assert.ok(result.issues.some((i) => i.category === 'security'));
});

test('runStaticAnalysis catches C++ missing semicolon and unclosed brace', async () => {
  const code = `
#include <iostream>
int main() {
    int x = 5
    return 0;
`;
  const result = await runStaticAnalysis(code, 'cpp', 'main.cpp');
  assert.ok(result.issues.some((i) => i.title.includes('semicolon')));
  assert.ok(result.issues.some((i) => i.title.includes("Missing closing '}'")));
});
