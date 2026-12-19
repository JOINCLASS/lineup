// T3: Agent の billing / plan の schema 検査と既定解決
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadTaskConfig, resolveBilling, validateBillingFields } from '../src/server/taskConfig';

const price = { input: 3, output: 15, currency: 'USD' };
function repoWith(models: unknown[]) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-billing-')));
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ models }));
  return repo;
}

describe('billing の既定解決', () => {
  test('単価あり・billing 省略で api', () => {
    expect(resolveBilling({ price })).toBe('api');
  });
  test('単価なし・billing 省略で subscription', () => {
    expect(resolveBilling({})).toBe('subscription');
  });
  test('明示指定の billing がそのまま採用される', () => {
    expect(resolveBilling({ billing: 'subscription', price })).toBe('subscription');
    expect(resolveBilling({ billing: 'api' })).toBe('api');
  });
});

describe('schema 検査', () => {
  test('不正な billing 値は拒否される', () => {
    expect(validateBillingFields({ billing: 'free' }).ok).toBe(false);
    expect(validateBillingFields({ billing: 1 }).ok).toBe(false);
    expect(validateBillingFields({ billing: 'api' }).ok).toBe(true);
  });
  test('plan は 1〜64 文字の文字列のみ', () => {
    expect(validateBillingFields({ plan: 'a' }).ok).toBe(true);
    expect(validateBillingFields({ plan: 'a'.repeat(64) }).ok).toBe(true);
    expect(validateBillingFields({ plan: '' }).ok).toBe(false);
    expect(validateBillingFields({ plan: 'a'.repeat(65) }).ok).toBe(false);
    expect(validateBillingFields({ plan: 3 }).ok).toBe(false);
  });
  test('設定読み込みで不正値は無視され警告が出る', () => {
    const c = loadTaskConfig(repoWith([{ agentKind: 'claude', model: 'opus', billing: 'free', plan: '' }]), true);
    expect(c.models[0].billing).toBeUndefined();
    expect(resolveBilling(c.models[0])).toBe('subscription');
    expect(c.models[0].plan).toBeUndefined();
    expect(c.warnings.length).toBeGreaterThan(0);
  });
  test('有効な billing / plan が読み込まれる', () => {
    const c = loadTaskConfig(repoWith([{ agentKind: 'claude', model: 'opus', billing: 'subscription', plan: 'Team', price }]), true);
    expect(c.models[0]).toMatchObject({ billing: 'subscription', plan: 'Team' });
  });
  test('billing なしの旧設定が従来どおり読める', () => {
    const c = loadTaskConfig(repoWith([{ agentKind: 'claude', model: 'opus', price }, { agentKind: 'codex', model: 'x' }]), true);
    expect(c.warnings).toEqual([]);
    expect(c.models.map((m) => resolveBilling(m))).toEqual(['api', 'subscription']);
    expect(c.models[0].plan).toBeUndefined();
  });
});
