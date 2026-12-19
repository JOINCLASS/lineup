// FR-2: installId の生成・永続化
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { getInstallId } from '../src/server/installId';

const dir = () => join(mkdtempSync(join(tmpdir(), 'wb-iid-')), 'cfg');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('getInstallId', () => {
  test('無いとき UUID を生成してファイルに保存する', () => {
    const d = dir();
    const id = getInstallId(d);
    expect(id).toMatch(UUID);
    expect(readFileSync(join(d, 'install-id'), 'utf8').trim()).toBe(id);
  });
  test('2 回目は同じ値を返す', () => {
    const d = dir();
    expect(getInstallId(d)).toBe(getInstallId(d));
  });
  test('モジュール再読込でも同じ値を返す', async () => {
    const d = dir();
    const a = getInstallId(d);
    vi.resetModules();
    const m = await import('../src/server/installId');
    expect(m.getInstallId(d)).toBe(a);
  });
  test('既存ファイルは上書きしない', () => {
    const d = dir();
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'install-id'), 'existing-id\n');
    expect(getInstallId(d)).toBe('existing-id');
    expect(readFileSync(join(d, 'install-id'), 'utf8')).toBe('existing-id\n');
  });
});
