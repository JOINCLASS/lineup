import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Settings } from 'lucide-react';
import { IconButton } from '../src/web/components/IconButton';

const html = () => renderToStaticMarkup(createElement(IconButton, { label: '設定', icon: Settings, onClick: () => {} }));

describe('IconButton', () => {
  test('label から title と aria-label を設定する', () => {
    const h = html();
    expect(h).toContain('title="設定"');
    expect(h).toContain('aria-label="設定"');
  });
  test('アイコンは aria-hidden=true', () => {
    expect(html()).toMatch(/<svg[^>]*aria-hidden="true"/);
  });
  test('ネイティブ button なので Enter/Space で押せる', () => {
    const h = html();
    expect(h).toMatch(/^<button[^>]*type="button"/);
    expect(h).not.toContain('tabindex="-1"');
    expect(h).not.toContain('disabled');
  });
  test('package.json の dependencies に lucide-react がある', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.dependencies['lucide-react']).toBeTruthy();
  });
  test('styles.css の :root に --icon-size と --icon-stroke がある', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    const start = css.indexOf(':root');
    const root = css.slice(start, css.indexOf('}', start));
    expect(root).toContain('--icon-size');
    expect(root).toContain('--icon-stroke');
  });
});
