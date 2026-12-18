// テスト全体の前に一度だけ動く。
// 前回の実行が途中で強制終了されると（検証の時間切れ等で SIGKILL）、e2e が起動した headless Chrome が親を失って残り、
// 次の実行を遅くする（12/18 に 24 個残り、全件が 369 秒にふくらんだ）。
// Playwright が一時プロファイルで起動した headless Chrome のうち、親が既にいない（ppid 1）ものだけを止める。
import { execFileSync } from 'node:child_process';

export function orphanTestChromes(ps: string): number[] {
  return ps
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m && m[2] === '1' && /(Google Chrome|chromium)/i.test(m[3]!.split(' --')[0]!) && /--headless/.test(m[3]!) && /playwright_chromiumdev_profile-/.test(m[3]!))
    .map((m) => Number(m[1]));
}

export default function setup(): void {
  if (process.platform === 'win32') return;
  let ps = '';
  try {
    ps = execFileSync('ps', ['-Ao', 'pid,ppid,args'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return;
  }
  for (const pid of orphanTestChromes(ps)) {
    try {
      process.kill(pid);
    } catch {
      /* 既に終了 */
    }
  }
}
