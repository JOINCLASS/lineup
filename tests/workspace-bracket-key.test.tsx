import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { appKey, sidebarToggles } from '../src/web/appKeys';

const key = { key: '[', metaKey: false, ctrlKey: false, shiftKey: false };
const css = readFileSync('src/web/styles.css', 'utf8');

describe('1200px 以上の [（r12 D1 / N166）', () => {
  test('1200px 以上では [ で sideOpen を立てない', () => {
    expect(sidebarToggles(1440)).toBe(false);
    expect(sidebarToggles(1280)).toBe(false);
    expect(sidebarToggles(1200)).toBe(false);
  });
  test('1200px 未満は従来どおり開閉する', () => {
    expect(sidebarToggles(1199)).toBe(true);
    expect(sidebarToggles(1024)).toBe(true);
    expect(appKey(key, false)).toBe('sidebar');
  });
  test('幕は既定で非表示で、1199px 以下の media の中だけ出る', () => {
    expect(css).toMatch(/^\.side-scrim \{ display: none; \}/m);
    expect(css).toMatch(/@media \(max-width: 1199px\) \{\n  \.app\.side-open[^\n]*\n  \.side-scrim \{ display: block/);
  });
});
