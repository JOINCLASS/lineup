import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_KIND_DEFAULTS } from '../src/server/agentKinds';
import { stripAnsi } from '../src/server/agents';

const load = (name: string) => stripAnsi(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));
const kind = (id: string) => AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;
const re = (src: string | undefined) => new RegExp(src ?? '(?!)');
import { judgeOutput } from '../src/server/agentJudge';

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

describe('実出力 fixture に対する判定', () => {
  it('claude の ready fixture が readyPattern に一致する', () => {
    expect(re(kind('claude').readyPattern).test(load('claude-ready.txt'))).toBe(true);
  });
  it('claude の idle fixture が idlePattern に一致する', () => {
    expect(re(kind('claude').idlePattern).test(load('claude-idle.txt'))).toBe(true);
  });
  it('gemini の ready fixture が readyPattern に一致する', () => {
    expect(re(kind('gemini').readyPattern).test(load('gemini-ready.txt'))).toBe(true);
  });
  it('gemini の idle fixture が idlePattern に一致する', () => {
    expect(re(kind('gemini').idlePattern).test(load('gemini-idle.txt'))).toBe(true);
  });
  it('処理中を示す出力は idlePattern に一致しない', () => {
    expect(re(kind('claude').idlePattern).test(load('claude-busy.txt'))).toBe(false);
    expect(re(kind('gemini').idlePattern).test(load('gemini-busy.txt'))).toBe(false);
  });
});
