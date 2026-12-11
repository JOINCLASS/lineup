import { expect, test } from 'vitest';
import { health } from '../src/server/health';

test('health', () => {
  expect(health()).toEqual({ ok: true });
});
