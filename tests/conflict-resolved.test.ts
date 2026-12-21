// 競合の解消判定: ファイル内に競合マーカーが残っていれば解消済みと見なさない
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { hasConflictMarkers } from '../src/shared/conflictMarkers';
import { conflictMarkerFiles } from '../src/server/conflictMarkers';

const dir = mkdtempSync(join(tmpdir(), 'wb-conflict-resolved-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('hasConflictMarkers', () => {
  test('マーカーが残っていれば解消済みと判定されない', () => {
    expect(hasConflictMarkers('a\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\n')).toBe(true);
    expect(hasConflictMarkers('a\n>>>>>>> main\n')).toBe(true);
    expect(hasConflictMarkers('a\n=======\nb\n')).toBe(true);
  });
  test('マーカーが無ければ解消済みと判定される', () => {
    expect(hasConflictMarkers('one\nresolved\nthree\n')).toBe(false);
    expect(hasConflictMarkers('a = "<<<<<<<"\n  ======= indented\n')).toBe(false);
  });
});

describe('conflictMarkerFiles', () => {
  test('マーカーの残るファイルだけを返す。無いファイル・作業場の外は無視する', () => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'bad.txt'), 'x\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n');
    writeFileSync(join(dir, 'sub', 'ok.txt'), 'fine\n');
    expect(conflictMarkerFiles(dir, ['bad.txt', 'sub/ok.txt', 'gone.txt', '../etc/passwd'])).toEqual(['bad.txt']);
  });
});
