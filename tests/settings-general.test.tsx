// T7: Settings › 一般の部品化・保存挙動・Agents 数の一本化
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TaskLimitView, ThemeSettingView } from '../src/web/components/SettingsScreen';
import { getResolvedTheme, getThemePref, parseTheme, setThemePref, subscribeTheme } from '../src/web/theme';
import { TokenPersistView } from '../src/web/components/ConfigTrustDialog';
import { agentsBadgeCount, createLatestGate, createLimitCommitter, parseMaxConcurrent } from '../src/web/settingsState';

const src = (p: string) => readFileSync(new URL(`../src/web/components/${p}`, import.meta.url), 'utf8');
const limitHtml = (error = '', value = '4') => renderToStaticMarkup(createElement(TaskLimitView, { value, error, onChange() {}, onCommit() {} }));
const tokenHtml = () => renderToStaticMarkup(createElement(TokenPersistView, { persistToken: true, onChange() {} }));

describe('部品と行', () => {
  test('数値欄と切替が設計の部品 class を持ち、素の input でない', () => {
    expect(limitHtml()).toMatch(/<input[^>]*class="[^"]*\bnum-field\b/);
    expect(limitHtml()).not.toMatch(/<input[^>]*type="number"/);
    expect(tokenHtml()).toMatch(/<button[^>]*class="[^"]*\bswitch\b/);
    expect(tokenHtml()).not.toContain('type="checkbox"');
  });
  test('ラベル・説明が左で操作が右の行', () => {
    expect(limitHtml()).toMatch(/class="set-row"[^>]*><div><div class="t">(?:<label[^>]*>)?[^<]*同時実行上限[\s\S]*<div class="d">[\s\S]*<div class="ctl[^"]*">[\s\S]*<input/);
    expect(tokenHtml()).toMatch(/class="set-row"[^>]*><div><div class="t">トークンを保存する[\s\S]*<div class="ctl">[\s\S]*class="switch/);
  });
  test('エラーは欄の下に出る', () => {
    const h = limitHtml('1〜16 で入力してください', '17');
    expect(h.indexOf('<input')).toBeLessThan(h.indexOf('1〜16 で入力してください'));
  });
});

describe('保存の挙動', () => {
  const make = () => {
    const sent: number[] = [];
    const resolvers: Array<(n: number) => void> = [];
    const applied: number[] = [];
    const errors: string[] = [];
    const c = createLimitCommitter({
      save: (n) => { sent.push(n); return new Promise<number>((r) => resolvers.push(r)); },
      onSaved: (n) => applied.push(n),
      onError: (m) => errors.push(m),
    });
    return { c, sent, resolvers, applied, errors };
  };
  test('1 打鍵ごとには保存要求が出ない', () => {
    const { sent } = make();
    expect(sent).toEqual([]);
    expect(src('SettingsScreen.tsx')).not.toMatch(/onChange=\{[^}]*saveMaxConcurrent/);
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  test('Enter とフォーカス外れで保存される（続けて確定しても1つずつ順に送る）', async () => {
    const { c, sent, resolvers } = make();
    c.commit('8');
    c.commit('3');
    await tick();
    expect(sent).toEqual([8]); // 前の保存が終わるまで次を送らない（サーバーで書き込みの順が入れ替わらない）
    resolvers[0](8);
    await tick();
    expect(sent).toEqual([8, 3]);
    expect(src('SettingsScreen.tsx')).toMatch(/onBlur/);
    expect(src('SettingsScreen.tsx')).toMatch(/Enter/);
  });
  test.each(['0', '17', '', '  ', 'abc', '2.5'])('%j は保存されず理由が出る', (v) => {
    const { c, sent, errors } = make();
    c.commit(v);
    expect(sent).toEqual([]);
    expect(errors.at(-1)).toBeTruthy();
    expect(parseMaxConcurrent(v).ok).toBe(false);
  });
  test('1 と 16 は通る', () => {
    expect(parseMaxConcurrent('1')).toEqual({ ok: true, value: 1 });
    expect(parseMaxConcurrent('16')).toEqual({ ok: true, value: 16 });
  });
  test('保存応答の順序が逆転しても最新の要求の結果だけが反映される', async () => {
    const { c, resolvers, applied } = make();
    c.commit('5');
    c.commit('6');
    await tick();
    resolvers[0](5);
    await tick();
    expect(applied).toEqual([]); // 古い要求の結果は反映しない
    resolvers[1](6);
    await tick();
    expect(applied).toEqual([6]);
  });
  test('ゲートは最新の番号だけ通す', () => {
    const g = createLatestGate();
    const a = g.next();
    const b = g.next();
    expect(g.isLatest(a)).toBe(false);
    expect(g.isLatest(b)).toBe(true);
  });
});

describe('Agents 数の取得一本化', () => {
  test('agentsStatus の呼び出しは Settings 側の 1 か所だけ', () => {
    expect(src('SettingsScreen.tsx').match(/agentsStatus\(/g)).toHaveLength(1);
    expect(src('AgentsScreen.tsx')).not.toMatch(/agentsStatus\(/);
  });
  test('Agents の変更後に丸の数が親の状態から更新される', () => {
    expect(src('AgentsScreen.tsx')).toMatch(/onAgentsChange/);
    expect(agentsBadgeCount([{ status: 'login-required' }, { status: 'ready' as never }])).toBe(1);
  });
});

// 第5版L T1: 外観（System / Light / Dark）
describe('外観の設定', () => {
  const themeHtml = (value: 'system' | 'light' | 'dark' = 'system') => renderToStaticMarkup(createElement(ThemeSettingView, { value, onChange() {} }));
  test('3 択（System / Light / Dark）に Monitor / Sun / Moon のアイコンが付き、見出しは「外観」', () => {
    const h = themeHtml();
    for (const l of ['System', 'Light', 'Dark']) expect(h).toMatch(new RegExp(`<button[^>]*><svg[^>]*>[\\s\\S]*?</svg>${l}</button>`));
    expect(h).toContain('lucide-monitor');
    expect(h).toContain('lucide-sun');
    expect(h).toContain('lucide-moon');
    expect(src('SettingsScreen.tsx')).toMatch(/title="外観"/);
  });
  test('選択中の項目が押された状態になる', () => {
    expect(themeHtml('light')).toMatch(/aria-pressed="true"[^>]*><svg[^>]*>[\s\S]*?<\/svg>Light/);
  });
});

describe('theme.ts', () => {
  const store = new Map<string, string>();
  let light = false;
  const changes: Array<() => void> = [];
  beforeEach(() => {
    store.clear();
    light = false;
    changes.length = 0;
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    vi.stubGlobal('matchMedia', () => ({ get matches() { return light; }, addEventListener: (_: string, f: () => void) => changes.push(f), removeEventListener() {} }));
    vi.stubGlobal('document', { documentElement: { setAttribute() {}, style: {} } });
  });
  afterEach(() => vi.unstubAllGlobals());
  test('theme 未設定は System として扱い、OS に従う', () => {
    expect(getThemePref()).toBe('system');
    expect(getResolvedTheme()).toBe('dark');
    light = true;
    expect(getResolvedTheme()).toBe('light');
    expect(parseTheme('bogus')).toBe('system');
  });
  test('変更・OS の切替が購読に届き、保存値が OS より優先される', () => {
    let n = 0;
    const un = subscribeTheme(() => n++);
    setThemePref('light');
    expect(n).toBe(1);
    expect(getResolvedTheme()).toBe('light');
    setThemePref('dark');
    light = true;
    expect(getResolvedTheme()).toBe('dark');
    setThemePref('system');
    light = false;
    changes.forEach((f) => f());
    expect(n).toBe(4);
    expect(getResolvedTheme()).toBe('dark');
    un();
  });
});

describe('第5版Q4 T2: Settings › タスクの文言', () => {
  test('バッククォートが無い', async () => {
    const { TasksSection } = await import('../src/web/components/SettingsScreen');
    const h = renderToStaticMarkup(createElement(TasksSection, { api: { taskOptions: () => new Promise(() => {}) } as never }));
    expect(h).toContain('検証コマンド');
    expect(h).not.toContain('taskKinds');
    expect(h).not.toContain('`');
  });
});
