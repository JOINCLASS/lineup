import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadConfig } from '../src/server/config';
import { ConfigTrust } from '../src/server/configTrust';
import { judgeOutput } from '../src/server/agentJudge';

function setup(agents: unknown[]) {
  const repo = mkdtempSync(join(tmpdir(), 'ovr-repo-'));
  const dir = mkdtempSync(join(tmpdir(), 'ovr-cfg-'));
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents }));
  const trust = new ConfigTrust(repo, dir);
  return { repo, trust };
}
const entry = (o: object) => ({ id: 'claude', command: 'claude', ...o });
const claude = (repo: string, trusted: boolean) => loadConfig(repo, trusted);
const kind = (r: ReturnType<typeof loadConfig>) => r.kinds.find((k) => k.id === 'claude')!;

describe('設定ファイルによる promptMode・readyPattern の上書き', () => {
  test('承認済み設定の promptMode 上書きが反映される', () => {
    const { repo, trust } = setup([entry({ promptMode: 'ready' })]);
    expect(trust.approve(trust.status().hash!)).toBe(true);
    expect(kind(claude(repo, trust.status().approved)).promptMode).toBe('ready');
  });
  test('承認済み設定の readyPattern 上書きが反映される', () => {
    const { repo, trust } = setup([entry({ readyPattern: 'READY>' })]);
    trust.approve(trust.status().hash!);
    expect(kind(claude(repo, trust.status().approved)).readyPattern).toBe('READY>');
  });
  test('未承認の設定では上書きが反映されない', () => {
    const { repo, trust } = setup([entry({ promptMode: 'ready', readyPattern: 'READY>' })]);
    const st = trust.status();
    expect(st.approved).toBe(false);
    const k = kind(claude(repo, st.approved));
    expect(k.promptMode).toBe('arg');
    expect(k.readyPattern).toBe('\\? for shortcuts');
  });
  test('未知の promptMode は拒否され既定値になり理由が示される', () => {
    const { repo, trust } = setup([entry({ promptMode: 'bogus' })]);
    trust.approve(trust.status().hash!);
    const r = claude(repo, trust.status().approved);
    expect(kind(r).promptMode).toBe('arg');
    expect(r.warnings.join()).toMatch(/promptMode/);
  });
  test('不正な正規表現は拒否され既定値になり理由が示される', () => {
    const { repo, trust } = setup([entry({ readyPattern: '(' })]);
    trust.approve(trust.status().hash!);
    const r = claude(repo, trust.status().approved);
    expect(kind(r).readyPattern).toBe('\\? for shortcuts');
    expect(r.warnings.join()).toMatch(/readyPattern/);
  });
});

describe('busyPattern・attentionPattern・静穏秒数の上書き', () => {
  const q = (ms: number) => ({ quietMs: ms });
  test('承認済みの busyPattern 上書きが判定に反映される', () => {
    const { repo, trust } = setup([entry({ busyPattern: 'WORKING' })]);
    trust.approve(trust.status().hash!);
    const k = kind(claude(repo, trust.status().approved));
    expect(k.busyPattern).toBe('WORKING');
    expect(judgeOutput(k, 'WORKING', q(0)).status).toBe('running');
    expect(judgeOutput(k, 'esc to interrupt', q(10_000)).status).toBe('idle');
  });
  test('承認済みの attentionPattern 上書きが判定に反映される', () => {
    const { repo, trust } = setup([entry({ attentionPattern: 'NEED-HUMAN' })]);
    trust.approve(trust.status().hash!);
    const k = kind(claude(repo, trust.status().approved));
    expect(judgeOutput(k, 'NEED-HUMAN', q(0)).status).toBe('needs-attention');
    expect(judgeOutput(k, 'Quick safety check', q(10_000)).status).toBe('idle');
  });
  test('未承認では上書きされず既定値のまま判定される', () => {
    const { repo, trust } = setup([entry({ busyPattern: 'WORKING', attentionPattern: 'NEED-HUMAN', quietSeconds: 99 })]);
    const k = kind(claude(repo, trust.status().approved));
    expect(judgeOutput(k, 'NEED-HUMAN', q(0)).status).not.toBe('needs-attention');
    expect(judgeOutput(k, 'esc to interrupt', q(10_000)).status).toBe('running');
    expect(judgeOutput(k, 'x', q(2500)).status).toBe('idle');
  });
  test('静穏秒数を設定で変更できる', () => {
    const { repo, trust } = setup([entry({ quietSeconds: 10 })]);
    trust.approve(trust.status().hash!);
    const k = kind(claude(repo, trust.status().approved));
    expect(judgeOutput(k, 'x', q(5000)).status).toBe('running');
    expect(judgeOutput(k, 'x', q(10_000)).status).toBe('idle');
  });
  test('不正な正規表現の上書きは無視され既定値に戻り理由が示される', () => {
    const { repo, trust } = setup([entry({ busyPattern: '(', attentionPattern: '[', quietSeconds: -1 })]);
    trust.approve(trust.status().hash!);
    const r = claude(repo, trust.status().approved);
    expect(kind(r).busyPattern).toBe('esc\\s*to\\s*interrupt');
    expect(judgeOutput(kind(r), 'Quick safety check', q(0)).status).toBe('needs-attention');
    expect(kind(r).quietSeconds).toBeUndefined();
    expect(r.warnings.join()).toMatch(/busyPattern/);
    expect(r.warnings.join()).toMatch(/attentionPattern/);
  });
});
