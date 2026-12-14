// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

export const stripAnsi = (s: string) => s.replace(ANSI, '').replace(/\r/g, '');

/** パスの末尾 2 段だけ（長い絶対パスで作業場バーが膨らまないように） */
export function pathTail(path: string, n = 2): string {
  return path.split('/').filter(Boolean).slice(-n).join('/');
}

export function lastLines(text: string, n = 4): string[] {
  return stripAnsi(text).split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(-n);
}
