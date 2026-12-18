import { expect, it } from 'vitest';
import { orphanTestChromes } from './globalSetup';

it('親のいない Playwright の headless Chrome だけを止める対象にする', () => {
  const ps = [
    '  PID  PPID ARGS',
    ' 4998     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless --user-data-dir=/var/folders/x/playwright_chromiumdev_profile-abc',
    ' 5000  4321 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless --user-data-dir=/var/folders/x/playwright_chromiumdev_profile-def',
    ' 5001     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --user-data-dir=/Users/me/Library/Caches/ms-playwright-mcp/mcp-chrome',
    ' 5002     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ' 5003     1 /usr/bin/node --headless playwright_chromiumdev_profile-x',
  ].join('\n');
  expect(orphanTestChromes(ps)).toEqual([4998]);
});
