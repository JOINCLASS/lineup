#!/usr/bin/env node
// 偽の LLM 審査 CLI。呼ばれた印を REVIEW_MARK のファイルに残し、点数を出力する。
import { appendFileSync } from 'node:fs';
if (process.env.REVIEW_MARK) appendFileSync(process.env.REVIEW_MARK, 'called\n');
process.stdin.resume();
process.stdin.on('data', () => {});
process.stdin.on('end', () => console.log('SCORE: 85\nlooks good'));
