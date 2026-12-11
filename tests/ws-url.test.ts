import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withToken, wsUrl } from '../src/shared/ws-url';
import { wsUrl as webWsUrl } from '../src/web/terminalBinding';

const http = { protocol: 'http:', host: 'h:1' };

describe('wsUrl', () => {
  it('token 付きで ? が 1 つだけ', () => {
    expect(wsUrl(http, '/ws/terminal/w1', 'abc').split('?').length).toBe(2);
  });
  it('既存クエリがあっても ? が二重にならない', () => {
    const u = wsUrl(http, '/ws/x?a=1', 'abc');
    expect(u.split('?').length).toBe(2);
    expect(new URL(u).searchParams.get('a')).toBe('1');
    expect(new URL(u).searchParams.get('token')).toBe('abc');
  });
  it('http は ws、https は wss', () => {
    expect(wsUrl(http, '/p')).toBe('ws://h:1/p');
    expect(wsUrl({ protocol: 'https:', host: 'h' }, '/p')).toBe('wss://h/p');
  });
  it('特殊文字がエンコードされる', () => {
    const u = wsUrl(http, '/p', 'a&b=c#d?e f');
    expect(new URL(u).searchParams.get('token')).toBe('a&b=c#d?e f');
    expect(u).not.toContain('#');
  });
  it('web と electron(server) 側が同じ関数・同じ結果', () => {
    expect(webWsUrl).toBe(wsUrl);
    expect(new URL(withToken('http://127.0.0.1:1/', 'a b&c')).searchParams.get('token')).toBe('a b&c');
    expect(withToken('http://127.0.0.1:1/?x=1', 't').split('?').length).toBe(2);
  });
  it('electron/main.ts と web が shared/ws-url を参照し、独自の組み立てを持たない', () => {
    const electron = readFileSync('src/electron/main.ts', 'utf8');
    const web = readFileSync('src/web/terminalBinding.ts', 'utf8');
    expect(electron).toContain("from '../shared/ws-url'");
    expect(web).toContain("from '../shared/ws-url'");
    expect(electron).not.toContain('?token=');
  });
  it('electron が使う withToken の結果', () => {
    expect(withToken('http://127.0.0.1:5', 'k')).toBe('http://127.0.0.1:5/?token=k');
  });
});
