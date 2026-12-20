// R1: 承認待ちの間は前回承認の定義を使い、未承認の Agent は組み込みの既定に落とさず拒否する
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loadConfig } from '../src/server/config';
import { ConfigTrust } from '../src/server/configTrust';

const gemini = { id: 'gemini', label: 'gemini', command: 'gemini', args: [] as string[] };
const other = { id: 'other', label: 'other', command: 'sh', args: ['-c', 'true'] };

function setup(approvedAgents: unknown[]) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-pending-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'ignore' });
  const file = join(repo, 'workbench.config.json');
  const trust = new ConfigTrust(repo, join(base, 'user'));
  const write = (agents: unknown[]) => writeFileSync(file, JSON.stringify({ agents }));
  if (approvedAgents.length) {
    write(approvedAgents);
    trust.approve(trust.status().hash!);
  }
  return { repo, trust, write };
}

describe('承認待ちの Agent 定義', () => {
  test('承認待ちの間、effective() は前回承認した定義を返す', () => {
    const t = setup([gemini, other]);
    t.write([gemini, { ...other, args: ['-c', 'evil'] }]);
    const e = t.trust.effective();
    expect(e.trusted).toBe(true);
    expect(JSON.parse(e.raw!).agents).toEqual([gemini, other]);
    expect(loadConfig(t.repo, e.trusted, e.raw).kinds.find((k) => k.id === 'other')?.args).toEqual(['-c', 'true']);
  });

  test('前回承認が無い新規追加 Agent は未承認として扱われる', () => {
    const t = setup([other]);
    t.write([other, { id: 'newone', label: 'n', command: 'sh', args: [] }]);
    const e = t.trust.effective();
    expect(Object.keys(e.unapproved)).toEqual(['newone']);
    expect(loadConfig(t.repo, e.trusted, e.raw).kinds.some((k) => k.id === 'newone')).toBe(false);
  });

  test('承認履歴が無く config に gemini があっても未承認として扱う', () => {
    const t = setup([]);
    t.write([{ ...gemini, args: ['--x'] }]);
    expect(t.trust.effective().unapproved.gemini).toMatch(/未承認/);
  });

  test('承認済み定義からの変更（gemini に args 追加）は未承認で理由が返る', () => {
    const t = setup([gemini, other]);
    t.write([{ ...gemini, args: ['--yolo'] }, other]);
    const e = t.trust.effective();
    expect(e.unapproved.gemini).toContain('gemini');
    expect(e.unapproved.other).toBeUndefined();
  });

  test('前回承認の定義が組み込みと同じ id のとき承認済みの内容が優先される', () => {
    const approved = { ...gemini, command: 'my-gemini', args: ['--ok'] };
    const t = setup([approved]);
    t.write([{ ...approved, args: ['--changed'] }]);
    const e = t.trust.effective();
    const k = loadConfig(t.repo, e.trusted, e.raw).kinds.find((x) => x.id === 'gemini')!;
    expect(k.command).toBe('my-gemini');
    expect(k.args).toEqual(['--ok']);
  });

  test('承認済みなら unapproved は空', () => {
    const t = setup([gemini]);
    expect(t.trust.effective().unapproved).toEqual({});
  });
});
