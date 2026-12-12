import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadConfig } from '../src/server/config';
import { ConfigTrust } from '../src/server/configTrust';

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
