import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_KIND_DEFAULTS } from '../src/server/agentKinds';
import { judgeOutput } from '../src/server/agentJudge';
import { extractVersion } from '../src/server/agentDetect';
import { shortVersion } from '../src/web/components/AgentsView';

const kind = (id: string) => AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;

describe('実機録音の判定', () => {
  const raw = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
  it('claude の信頼確認', () => {
    const r = judgeOutput(kind('claude'), raw('real-claude-trust-dialog.ansi'), { quietMs: 0 });
    expect(r.status).toBe('needs-attention');
    expect(r.attentionReason).toBeTruthy();
  });
  it('gemini の認証失敗＋信頼確認', () => {
    // 録音の末尾は /quit 後の要約なので、/quit の直前（確認画面が出ている時点）までを入力にする
    const all = raw('real-gemini-auth-failed-and-trust.ansi');
    const atDialog = all.slice(0, all.indexOf('> /quit'));
    expect(judgeOutput(kind('gemini'), atDialog, { quietMs: 0 }).status).toBe('needs-attention');
  });
  it('claude の応答後は ? for shortcuts が無くても idle', () => {
    expect(judgeOutput(kind('claude'), raw('real-claude-arg-idle.ansi'), { quietMs: 2000 }).status).toBe('idle');
  });
});

describe('ツール実行の許可確認（作り物 fixture）', () => {
  const raw = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
  for (const [id, f] of [['claude', 'fake-claude-permission.txt'], ['gemini', 'fake-gemini-permission.txt'], ['codex', 'fake-codex-permission.txt']]) {
    it(id + ' の許可確認は needs-attention と理由つき', () => {
      const r = judgeOutput(kind(id), raw(f), { quietMs: 0 });
      expect(r.status).toBe('needs-attention');
      expect(r.attentionReason).toContain('ツール実行の許可待ち');
    });
  }
  it('通常の入力待ちは従来どおり idle', () => {
    expect(judgeOutput(kind('claude'), '? for shortcuts', { quietMs: 3000 }).status).toBe('idle');
    expect(judgeOutput(kind('gemini'), 'Type your message', { quietMs: 3000 }).status).toBe('idle');
  });
  it('README に作り物である旨が書かれている', () => {
    expect(readFileSync(join(__dirname, 'fixtures', 'README.md'), 'utf8')).toContain('作り物');
  });
});

describe('ollama --version の出力から版を取り出す', () => {
  const raw = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
  it('サーバー未起動: 警告行を版にせず client version の行を取る', () => {
    const v = extractVersion(raw('real-ollama-version-no-server.txt'));
    expect(v).toBe('client version is 0.13.5');
    expect(shortVersion(v)).toBe('0.13.5');
  });
  it('サーバー起動中: ollama version の行を取る', () => {
    expect(extractVersion(raw('real-ollama-version-running.txt'))).toBe('ollama version is 0.13.5');
  });
  it('版が無い（警告だけ）は null で、画面は警告を出さない', () => {
    const v = extractVersion(raw('real-ollama-version-warning-only.txt'));
    expect(v).toBeNull();
    expect(shortVersion(raw('real-ollama-version-warning-only.txt'))).toBeNull();
  });
  it('他の CLI の版は従来どおり最初の行', () => {
    expect(extractVersion('2.1.332 (Claude Code)\n')).toBe('2.1.332 (Claude Code)');
    expect(extractVersion('')).toBeNull();
  });
});

describe('fixtures/README.md と README.md の記述', () => {
  const doc = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
  it('録った日付・CLI の版・置換項目が書かれている', () => {
    const t = doc('tests/fixtures/README.md');
    expect(t).toContain('2026-12-12');
    expect(t).toContain('2.1.332');
    expect(t).toContain('0.28.0');
    expect(t).toMatch(/置換/);
    expect(t).toMatch(/パス/);
    expect(t).toMatch(/ID/);
  });
  it('README に信頼の確認と gemini の認証が書かれている', () => {
    const t = doc('README.ja.md');
    expect(t).toMatch(/信頼の確認/);
    expect(t).toMatch(/端末で Yes/);
    expect(t).toMatch(/gemini[^\n]*認証/);
  });
  it('実機と違う作り物 fixture に依存しない（削除済み）', () => {
    for (const n of ['claude-ready', 'claude-idle', 'claude-busy', 'gemini-ready', 'gemini-idle', 'gemini-busy']) {
      expect(existsSync(join(__dirname, 'fixtures', n + '.txt'))).toBe(false);
    }
  });
});
