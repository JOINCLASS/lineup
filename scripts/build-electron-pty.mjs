// node-pty を Electron 向けにビルドする。node_modules は書き換えず、build/electron-native/ に複製してそこでビルドする
// （npm test が使う通常の Node 向け node-pty はそのまま）。dist:mac がこの結果をアプリに同梱する。
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { rebuild } from '@electron/rebuild';

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const stage = join(root, 'build', 'electron-native');
const electronVersion = require('electron/package.json').version;
const ptyVersion = JSON.parse(readFileSync(join(root, 'node_modules/node-pty/package.json'), 'utf8')).version;

rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'node_modules'), { recursive: true });
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'electron-native', private: true, dependencies: { 'node-pty': ptyVersion } }));
// 複製し、Node 向けのビルド成果物は持ち込まない
cpSync(join(root, 'node_modules/node-pty'), join(stage, 'node_modules/node-pty'), { recursive: true });
rmSync(join(stage, 'node_modules/node-pty/build'), { recursive: true, force: true });
rmSync(join(stage, 'node_modules/node-pty/prebuilds'), { recursive: true, force: true });

await rebuild({ buildPath: stage, electronVersion, onlyModules: ['node-pty'], force: true, arch: process.arch });
console.log(`node-pty を Electron ${electronVersion} 向けにビルドした: ${stage}`);
