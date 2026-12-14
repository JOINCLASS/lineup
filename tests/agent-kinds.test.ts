import { describe, expect, test } from 'vitest';
import { AGENT_KIND_DEFAULTS, PROMPT_MODES, defaultPromptMode, validateKindSettings } from '../src/server/agentKinds';
import { loadConfig } from '../src/server/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgeOutput, TAIL_CHARS } from '../src/server/agentJudge';
import { stripAnsi } from '../src/server/agents';
import { AGENT_STATUSES } from '../src/shared/agentStatus';
import { inferKind } from '../src/web/composeState';

const fx = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
const kindOf = (id: string) => AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;

describe('judgeOutput（純粋な判定）', () => {
  test('共有型に needs-attention がある', () => {
    expect(AGENT_STATUSES).toContain('needs-attention');
  });
  test('claude の信頼確認は needs-attention と理由文', () => {
    const r = judgeOutput(kindOf('claude'), fx('real-claude-trust-dialog.ansi'), { quietMs: 0 });
    expect(r.status).toBe('needs-attention');
    expect(r.attentionReason).toMatch(/claude/);
  });
  test('gemini の認証選択・信頼確認はどちらも needs-attention', () => {
    const k = kindOf('gemini');
    const all = fx('real-gemini-auth-failed-and-trust.ansi');
    const whole = all.slice(0, all.indexOf('> /quit')); // 録音末尾は /quit 後の要約
    expect(judgeOutput(k, whole, { quietMs: 0 }).status).toBe('needs-attention');
    const authOnly = whole.slice(0, whole.indexOf('Do you trust this folder'));
    const r = judgeOutput(k, authOnly, { quietMs: 0 });
    expect(r.status).toBe('needs-attention');
    expect(r.attentionReason).toMatch(/認証/);
  });
  test('claude の処理中（esc to interrupt が末尾）は busy で入力待ちにならない', () => {
    const raw = fx('real-claude-arg-idle.ansi');
    const busyPart = raw.slice(0, raw.indexOf('Stop'));
    expect(stripAnsi(busyPart)).toMatch(/interrupt/);
    expect(judgeOutput(kindOf('claude'), busyPart, { quietMs: 10_000 }).status).toBe('running');
  });
  test('busyPattern が消え静穏秒数が経つと ? for shortcuts が無くても idle', () => {
    const k = kindOf('claude');
    const text = '⏺ PONG\n❯ \n';
    expect(judgeOutput(k, text, { quietMs: 1000 }).status).toBe('running');
    expect(judgeOutput(k, text, { quietMs: (k.quietSeconds ?? 2) * 1000 }).status).toBe('idle');
  });
  test('gemini は esc to cancel で busy / idle が決まる', () => {
    const k = kindOf('gemini');
    expect(judgeOutput(k, 'Thinking… (esc to cancel, 3s)', { quietMs: 60_000 }).status).toBe('running');
    expect(judgeOutput(k, 'done\n> ', { quietMs: 2000 }).status).toBe('idle');
  });
  test('確認画面の後に通常画面が続くと needs-attention でなくなる', () => {
    const after = fx('real-claude-trust-dialog.ansi') + '\n\n\n' + 'x'.repeat(TAIL_CHARS + 10) + '\n❯ \n';
    expect(judgeOutput(kindOf('claude'), after, { quietMs: 3000 }).status).toBe('idle');
  });
  test('attention と busy が両方一致したら attention を優先する', () => {
    const r = judgeOutput(kindOf('claude'), 'Quick safety check: Is this a project you created\nesc to interrupt', { quietMs: 0 });
    expect(r.status).toBe('needs-attention');
  });
  test('末尾だけで決まる（長大な入力の先頭の確認画面は無視される）', () => {
    const big = fx('real-claude-trust-dialog.ansi') + 'a'.repeat(1_000_000);
    expect(judgeOutput(kindOf('claude'), big, { quietMs: 5000 }).status).toBe('idle');
    const bigBusy = 'x'.repeat(1_000_000) + 'esc to interrupt';
    expect(judgeOutput(kindOf('claude'), bigBusy, { quietMs: 5000 }).status).toBe('running');
  });
});

describe('agent kinds 既定値表', () => {
  test('全 AgentKind が有効な promptMode を持つ', () => {
    expect(AGENT_KIND_DEFAULTS.length).toBeGreaterThan(0);
    for (const k of AGENT_KIND_DEFAULTS) expect(PROMPT_MODES).toContain(k.promptMode);
    const { kinds } = loadConfig('/nonexistent-repo-for-test');
    for (const k of kinds) expect(PROMPT_MODES).toContain(k.promptMode);
  });
  test('未知の promptMode を拒否する', () => {
    const r = validateKindSettings({ promptMode: 'bogus' });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/promptMode/);
    expect(validateKindSettings({ promptMode: 'ready' }).ok).toBe(true);
  });
  test('不正な正規表現の readyPattern を拒否する', () => {
    const r = validateKindSettings({ readyPattern: '(' });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/readyPattern/);
    expect(validateKindSettings({ readyPattern: '>\\s*$', idlePattern: '(' }).ok).toBe(false);
    expect(validateKindSettings({ readyPattern: '>\\s*$' }).ok).toBe(true);
  });
  test('擬似エージェント種別の既定は immediate である', () => {
    expect(defaultPromptMode('fake')).toBe('immediate');
    expect(defaultPromptMode('some-custom-pseudo')).toBe('immediate');
  });
});

describe('種類の推定（inferKind・日英）', () => {
  test('「確かめて」があっても不具合修正を優先する', () => {
    expect(inferKind('ログインのバグを直して、動作を確かめて')).toBe('不具合修正');
  });
  test('バグ／直して／不具合は不具合修正', () => {
    expect(inferKind('バグを直して')).toBe('不具合修正');
    expect(inferKind('ログインの不具合')).toBe('不具合修正');
  });
  test('「テストも足す」は不具合修正・機能追加側になる', () => {
    expect(inferKind('ログインのバグを直してテストも足す')).toBe('不具合修正');
    expect(inferKind('検索機能を追加してテストも足す')).toBe('機能追加');
  });
  test('英語: fix the login bug and verify は不具合修正', () => {
    expect(inferKind('fix the login bug and verify')).toBe('不具合修正');
  });
  test('英語: add a feature and tests は機能追加', () => {
    expect(inferKind('add a feature and tests')).toBe('機能追加');
  });
  test('調査のみの文は調査のまま', () => {
    expect(inferKind('ログイン処理の仕組みを調べて')).toBe('調査');
    expect(inferKind('なぜ遅いのか確かめて')).toBe('調査');
    expect(inferKind('investigate why the build is slow')).toBe('調査');
  });
});
