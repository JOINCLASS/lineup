// Monaco を CDN から読まず、ビルドに同梱する（オフラインで動く）
import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import { createGetWorker } from './monacoWorkers';
import { buildMonacoTheme, rootVars, THEME_NAME } from './themes';

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker: createGetWorker({ editor: EditorWorker, ts: TsWorker, json: JsonWorker, css: CssWorker, html: HtmlWorker }),
};
loader.config({ monaco });
// 配色は色変数から生成する（vs-dark・既定の差分色をそのまま使わない）
monaco.editor.defineTheme(THEME_NAME, buildMonacoTheme(rootVars));
