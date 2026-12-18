import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadLastRepo, loadRecentRepos, saveLastRepo, settingsFile } from '../src/electron/lastRepo';
import { defaultPickerDir, findRepoRoot } from '../src/electron/repoPicker';
import { pickFreePort, RESERVED_PORTS } from '../src/electron/ports';
import { applyTheme, backgroundFor, loadTheme, saveTheme, THEME_BACKGROUND } from '../src/electron/theme';
import { notifyElectronTheme } from '../src/web/theme';
import { mergePaths, parseShellPath, resolveLoginPath } from '../src/electron/shellPath';

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'wb-electron-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('空き番号の選択', () => {
  it('実際に listen できる 127.0.0.1 の番号を返し、4317 と 4330 ではない', async () => {
    const port = await pickFreePort();
    expect(port).toBeGreaterThan(0);
    expect(RESERVED_PORTS).not.toContain(port);
    await new Promise<void>((resolve, reject) => {
      const s = createServer();
      s.once('error', reject);
      s.listen(port, '127.0.0.1', () => s.close(() => resolve()));
    });
  });

  it('予約済みの番号に当たったら選び直す', async () => {
    const seq = [4317, 4330, 51234];
    expect(await pickFreePort({ probe: async () => seq.shift()! })).toBe(51234);
  });

  it('選び直しても見つからなければ失敗する', async () => {
    await expect(pickFreePort({ probe: async () => 4330, attempts: 3 })).rejects.toThrow();
  });
});

describe('ログインシェルの PATH', () => {
  it('$SHELL -ilc で実行し、起動時の出力に紛れた PATH を目印から取り出す', async () => {
    const calls: Array<{ shell: string; args: string[] }> = [];
    const out = await resolveLoginPath({
      shell: '/bin/fakesh',
      currentPath: '/usr/bin:/bin',
      run: async (shell, args) => {
        calls.push({ shell, args });
        return `motd\n__WB_PATH_START__/opt/homebrew/bin:/Users/x/.local/bin:/usr/bin__WB_PATH_END__\n`;
      },
    });
    expect(calls[0].shell).toBe('/bin/fakesh');
    expect(calls[0].args[0]).toBe('-ilc');
    expect(out.split(delimiter)).toEqual(['/opt/homebrew/bin', '/Users/x/.local/bin', '/usr/bin', '/bin']);
  });

  it('シェルが失敗したら現在の PATH に主要な場所を足す', async () => {
    const out = await resolveLoginPath({
      currentPath: '/usr/bin:/bin',
      home: '/Users/x',
      run: async () => {
        throw new Error('timeout');
      },
    });
    const parts = out.split(delimiter);
    expect(parts.slice(0, 2)).toEqual(['/usr/bin', '/bin']);
    expect(parts).toContain('/opt/homebrew/bin');
    expect(parts).toContain('/Users/x/.local/bin');
  });

  it('目印が無い出力は無視し、PATH は重複なしで連結する', () => {
    expect(parseShellPath('no markers')).toBeUndefined();
    expect(mergePaths('/a:/b', '/b:/c')).toBe(['/a', '/b', '/c'].join(delimiter));
  });
});

describe('リポジトリのルート', () => {
  it('git rev-parse --show-toplevel の結果（改行を除く）を返す', async () => {
    expect(await findRepoRoot('/r/sub', async () => '/r\n')).toBe('/r');
  });

  it('git が失敗する（リポジトリでない）ときは undefined', async () => {
    expect(
      await findRepoRoot('/x', async () => {
        throw new Error('not a git repository');
      }),
    ).toBeUndefined();
  });

  it('本物の git で、サブフォルダからルートを求め、リポジトリでないフォルダは undefined', async () => {
    const base = realpathSync(tmp());
    const repo = join(base, 'repo');
    mkdirSync(join(repo, 'a', 'b'), { recursive: true });
    execFileSync('git', ['init', '-q', repo]);
    expect(await findRepoRoot(join(repo, 'a', 'b'))).toBe(repo);
    const plain = join(base, 'plain');
    mkdirSync(plain);
    expect(await findRepoRoot(plain)).toBeUndefined();
  });
});

describe('フォルダ選択の最初の場所', () => {
  it('最後に開いたリポジトリの親フォルダ', () => {
    const home = tmp();
    const repo = join(home, 'proj', 'r');
    mkdirSync(repo, { recursive: true });
    mkdirSync(join(home, 'workspace'));
    expect(defaultPickerDir({ lastRepo: repo, home })).toBe(join(home, 'proj'));
  });

  it('最後のリポジトリが無ければ ~/workspace', () => {
    const home = tmp();
    mkdirSync(join(home, 'workspace'));
    expect(defaultPickerDir({ home })).toBe(join(home, 'workspace'));
  });

  it('~/workspace も無ければホーム（親が消えていても同じ）', () => {
    const home = tmp();
    expect(defaultPickerDir({ home })).toBe(home);
    expect(defaultPickerDir({ lastRepo: join(home, 'gone', 'r'), home })).toBe(home);
  });
});

describe('最後に開いたリポジトリ', () => {
  it('保存して読み込める', () => {
    const base = tmp();
    const repo = join(base, 'repo');
    mkdirSync(repo);
    const file = settingsFile(join(base, 'userData', 'nested'));
    expect(loadLastRepo(file)).toBeUndefined();
    saveLastRepo(file, repo);
    expect(loadLastRepo(file)).toBe(repo);
  });

  it('壊れたファイルや、消えたフォルダは未保存として扱う', () => {
    const base = tmp();
    const file = settingsFile(base);
    writeFileSync(file, '{broken');
    expect(loadLastRepo(file)).toBeUndefined();
    saveLastRepo(file, join(base, 'gone'));
    expect(loadLastRepo(file)).toBeUndefined();
  });

  it('最近のリポジトリは新しい順・重複なし・消えたフォルダを除いて最大8件', () => {
    const base = tmp();
    const file = settingsFile(base);
    const dirs = Array.from({ length: 10 }, (_, i) => join(base, `r${i}`));
    for (const d of dirs) mkdirSync(d);
    expect(loadRecentRepos(file)).toEqual([]);
    for (const d of dirs) saveLastRepo(file, d);
    saveLastRepo(file, dirs[5]);
    rmSync(dirs[8], { recursive: true });
    expect(loadRecentRepos(file)).toEqual([dirs[5], dirs[9], dirs[7], dirs[6], dirs[4], dirs[3], dirs[2]]);
    expect(loadLastRepo(file)).toBe(dirs[5]);
  });
});

describe('テーマの同期（nativeTheme・窓の背景色）', () => {
  // 本物の nativeTheme と同じく、shouldUseDarkColors は themeSource に追従する（system のときだけ OS の配色）
  const mocks = (osDark = true) => {
    const native = {
      themeSource: 'system' as 'system' | 'light' | 'dark',
      get shouldUseDarkColors() { return this.themeSource === 'system' ? osDark : this.themeSource === 'dark'; },
    };
    const win = { calls: [] as string[], setBackgroundColor(c: string) { this.calls.push(c); }, isDestroyed: () => false };
    return { native, win };
  };

  it('theme:set で nativeTheme.themeSource が設定値になる', () => {
    for (const t of ['system', 'light', 'dark'] as const) {
      const { native, win } = mocks();
      applyTheme(t, { nativeTheme: native, win });
      expect(native.themeSource).toBe(t);
    }
  });

  it('setBackgroundColor がテーマ別の値で呼ばれ、themeSource と一致する', () => {
    const { native, win } = mocks();
    applyTheme('light', { nativeTheme: native, win });
    expect(native.themeSource).toBe('light');
    applyTheme('dark', { nativeTheme: native, win });
    expect(native.themeSource).toBe('dark');
    expect(win.calls).toEqual([THEME_BACKGROUND.light, THEME_BACKGROUND.dark]);
    expect(THEME_BACKGROUND.light).not.toBe(THEME_BACKGROUND.dark);
  });

  it('OS がダークのとき、Light から System に戻すと背景も dark になる', () => {
    const { native, win } = mocks(true);
    applyTheme('light', { nativeTheme: native, win });
    applyTheme('system', { nativeTheme: native, win });
    expect(win.calls).toEqual([THEME_BACKGROUND.light, THEME_BACKGROUND.dark]);
  });

  it('不正な値は system 扱い', () => {
    const { native, win } = mocks(false);
    applyTheme('bogus', { nativeTheme: native, win });
    expect(native.themeSource).toBe('system');
    expect(win.calls).toEqual([THEME_BACKGROUND.light]);
  });

  it('起動時の backgroundColor は保存テーマに応じる。保存値が無ければ OS の配色', () => {
    const file = settingsFile(tmp());
    expect(loadTheme(file)).toBe('system');
    expect(backgroundFor(loadTheme(file), true)).toBe(THEME_BACKGROUND.dark);
    expect(backgroundFor(loadTheme(file), false)).toBe(THEME_BACKGROUND.light);
    saveTheme(file, 'light');
    expect(backgroundFor(loadTheme(file), true)).toBe(THEME_BACKGROUND.light);
    saveTheme(file, 'dark');
    expect(backgroundFor(loadTheme(file), false)).toBe(THEME_BACKGROUND.dark);
  });

  it('テーマの保存は最後に開いたリポジトリを消さず、逆も同じ', () => {
    const base = tmp();
    const repo = join(base, 'repo');
    mkdirSync(repo);
    const file = settingsFile(base);
    saveLastRepo(file, repo);
    saveTheme(file, 'dark');
    expect(loadLastRepo(file)).toBe(repo);
    saveLastRepo(file, repo);
    expect(loadTheme(file)).toBe('dark');
  });

  it('Electron API が無い Web 単体では通知が無視されエラーにならない', () => {
    expect(() => notifyElectronTheme('dark')).not.toThrow();
    const calls: string[] = [];
    (globalThis as { lineupElectron?: unknown }).lineupElectron = { setTheme: (t: string) => calls.push(t) };
    notifyElectronTheme('light');
    delete (globalThis as { lineupElectron?: unknown }).lineupElectron;
    expect(calls).toEqual(['light']);
  });
});

describe('resolveLoginPath（本物のシェル）', () => {
  it('ログインシェルの PATH をそのまま取り出す（目印が変数名に連結されて空にならない）', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'lineup-shell-')));
    const bin = join(home, 'my-bin');
    mkdirSync(bin);
    writeFileSync(join(home, '.profile'), `export PATH="${bin}:$PATH"\n`);
    const got = await resolveLoginPath({ shell: '/bin/sh', currentPath: '/usr/bin:/bin', home, run: (shell, args, timeoutMs) =>
      Promise.resolve(execFileSync(shell, args, { timeout: timeoutMs, encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin', ENV: join(home, '.profile') } })) });
    expect(got.split(delimiter)).toContain(bin);
    rmSync(home, { recursive: true, force: true });
  });
});
