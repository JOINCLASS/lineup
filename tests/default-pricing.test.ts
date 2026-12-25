// T1: 既定単価表と費用解決関数
import { describe, expect, test } from 'vitest';
import { resolveModelPrice } from '../src/shared/defaultPricing';

describe('既定単価', () => {
  test.each([
    ['claude', 'claude-opus-4-5'], ['claude', 'claude-sonnet-4-5'], ['claude', 'claude-haiku-4-5'],
    ['claude', 'opus'], ['codex', 'gpt-5'], ['codex', 'gpt-5-codex'], ['gemini', 'gemini-2.5-pro'], ['gemini', 'gemini-2.5-flash'],
  ])('%s %s は既定に解決される', (agentKind, model) => {
    const r = resolveModelPrice({ agentKind, model });
    expect(r.source).toBe('default');
    expect(r.price?.input).toBeGreaterThan(0);
    expect(r.price?.currency).toBe('USD');
  });
  test('設定に単価があれば設定が優先される', () => {
    const price = { input: 1, output: 2, currency: 'USD' };
    const r = resolveModelPrice({ agentKind: 'claude', model: 'claude-opus-4-5' }, { agentKind: 'claude', model: 'claude-opus-4-5', price });
    expect(r).toMatchObject({ source: 'config', price });
  });
  test('未知のモデルは不明', () => {
    expect(resolveModelPrice({ agentKind: 'claude', model: 'mystery' })).toMatchObject({ source: 'unknown', price: null });
    expect(resolveModelPrice({ agentKind: 'codex', model: undefined })).toMatchObject({ source: 'unknown' });
  });
  test('Claude 定額プランは API 換算参考', () => {
    const r = resolveModelPrice({ agentKind: 'claude', model: 'claude-sonnet-4-5' }, { agentKind: 'claude', model: 'claude-sonnet-4-5', billing: 'subscription', plan: 'Max' });
    expect(r.source).toBe('api-reference');
    expect(r.price).not.toBeNull();
  });
  test('既存の設定書式（price・billing・plan）がそのまま読める', () => {
    const r = resolveModelPrice({ agentKind: 'codex', model: 'x' }, { agentKind: 'codex', model: 'x', billing: 'api', price: { input: 3, output: 15, cacheRead: 0.3, currency: 'USD' } });
    expect(r.source).toBe('config');
    expect(r.price?.cacheRead).toBe(0.3);
  });
});
