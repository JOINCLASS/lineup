import '../monacoSetup';
import DOMPurify from 'dompurify';
import { Code, Columns2, Eye } from 'lucide-react';
import * as monaco from 'monaco-editor';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { renderMarkdown } from '../markdown';
import { isMdToggleKey, loadMdMode, nextMdMode, resolveRepoPath, saveMdMode, type MdMode } from '../markdownViewState';
import type { CodeEditorComponent } from './SplitEditor';

const MODES: Array<{ id: MdMode; label: string; Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }> }> = [
  { id: 'source', label: 'ソース', Icon: Code },
  { id: 'preview', label: 'プレビュー', Icon: Eye },
  { id: 'split', label: '並べる', Icon: Columns2 },
];

// 画像が読み込めるまでの 1x1 の透明 GIF（外部へは何も取りに行かない）
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

interface Props {
  path: string;
  value: string;
  Editor: CodeEditorComponent;
  modelKey?: string;
  focused: boolean;
  onChange: (v: string) => void;
  onSave: () => void;
  line?: { path: string; n: number; seq: number };
  /** リポジトリ内の .md を Workspace で開く */
  onOpenFile?: (path: string) => void;
  /** リポジトリ内のテキストファイル（SVG 画像）を読む */
  readFile?: (path: string) => Promise<string>;
}

const monacoLang = (l: string): string | null => {
  const x = l.toLowerCase();
  const hit = monaco.languages.getLanguages().find((g) => g.id === x || g.aliases?.some((a) => a.toLowerCase() === x) || g.extensions?.includes(`.${x}`));
  return hit?.id ?? null;
};

export function MarkdownView({ path, value, Editor, modelKey, focused, onChange, onSave, line, onOpenFile, readFile }: Props) {
  const [mode, setMode] = useState<MdMode>(() => loadMdMode(path));
  const [images, setImages] = useState<Record<string, string>>({});
  const pv = useRef<HTMLDivElement>(null);
  useEffect(() => setMode(loadMdMode(path)), [path]);
  const choose = (m: MdMode) => {
    setMode(m);
    saveMdMode(path, m);
  };
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    if (!focused) return;
    const h = (e: KeyboardEvent) => {
      if (!isMdToggleKey(e)) return;
      e.preventDefault();
      e.stopPropagation();
      choose(nextMdMode(modeRef.current));
    };
    addEventListener('keydown', h, true);
    return () => removeEventListener('keydown', h, true);
  }, [focused, path]);

  const html = useMemo(() => {
    const raw = renderMarkdown(value, {
      resolveImage: (src) => {
        const p = resolveRepoPath(path, src);
        return p ? (images[p] ?? BLANK) : null;
      },
    });
    // 純関数の無害化に加えて、DOMPurify でもう一段かける（多重防御）
    return DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] });
  }, [value, path, images]);

  // 相対の SVG 画像だけ読み込む（リポジトリ内のテキストとして読み、data URL にする）
  useEffect(() => {
    if (mode === 'source' || !readFile) return;
    let dead = false;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const img of Array.from(doc.querySelectorAll('img[data-src]'))) {
      const p = resolveRepoPath(path, img.getAttribute('data-src') ?? '');
      if (!p || images[p] !== undefined || !/\.(svg|png|jpe?g|gif|webp)$/i.test(p)) continue;
      readFile(p)
        .then((body) => !dead && setImages((s) => ({ ...s, [p]: /\.svg$/i.test(p) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}` : body })))
        .catch(() => undefined);
    }
    return () => {
      dead = true;
    };
  }, [html, mode, path]);

  // コードブロックを Monaco の colorize で色付けする（Monaco の配色変数に従うのでライト・ダークにも追従する）
  useEffect(() => {
    const root = pv.current;
    if (!root || mode === 'source') return;
    let dead = false;
    for (const code of Array.from(root.querySelectorAll<HTMLElement>('pre code[data-lang]'))) {
      const lang = monacoLang(code.dataset.lang ?? '');
      if (!lang) continue;
      const text = code.textContent ?? '';
      void monaco.editor.colorize(text, lang, { tabSize: 2 }).then((h) => {
        if (!dead && code.isConnected && code.textContent === text) code.innerHTML = h.replace(/<br\s*\/?>/gi, '\n').replace(/\n$/, '').replace(/&nbsp;|&#160;| /g, ' ');
      }).catch(() => undefined);
    }
    return () => {
      dead = true;
    };
  }, [html, mode]);

  // 並べるとき、エディタの先頭行に近い見出しへプレビューを合わせる（見出し単位の近似）
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode !== 'split') return;
    const sync = (topLine: number) => {
      const root = pv.current;
      if (!root) return;
      let target: HTMLElement | null = null;
      for (const h of Array.from(root.querySelectorAll<HTMLElement>('[data-line]'))) if (Number(h.dataset.line) <= topLine) target = h;
      root.scrollTop = target ? target.offsetTop - root.offsetTop : 0;
    };
    let sub: monaco.IDisposable | undefined;
    // Monaco は遅れて載るので、見つかるまで少し待つ
    const timer = setInterval(() => {
      const ed = monaco.editor.getEditors().find((e) => view.current?.contains(e.getContainerDomNode()));
      if (!ed) return;
      clearInterval(timer);
      sub = ed.onDidScrollChange(() => sync(ed.getVisibleRanges()[0]?.startLineNumber ?? 1));
    }, 100);
    return () => {
      clearInterval(timer);
      sub?.dispose();
    };
  }, [mode]);

  // リンクのクリックは、プレビュー全体で一度だけ受ける（最新の処理を ref 経由で呼ぶ）
  const clickRef = useRef<(e: MouseEvent) => void>(() => undefined);
  useEffect(() => {
    const root = pv.current;
    if (!root) return;
    const h = (e: MouseEvent) => clickRef.current(e);
    root.addEventListener('click', h);
    return () => root.removeEventListener('click', h);
  }, [mode]);
  clickRef.current = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    const href = a.getAttribute('href') ?? '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return; // 外部 URL は target=_blank（既定ブラウザ）
    e.preventDefault();
    if (href.startsWith('#')) {
      const id = decodeURIComponent(href.slice(1));
      pv.current?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView();
      return;
    }
    const p = resolveRepoPath(path, href);
    if (p && onOpenFile) onOpenFile(p);
  };

  const editor = (
    <div className="md-source">
      <Editor path={path} modelKey={modelKey} value={value} onChange={(v) => { onChange(v); }} onSave={onSave} line={line} />
    </div>
  );
  const preview = (
    <div className="md-preview" ref={pv} data-testid="md-preview">
      <article className="md-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
  return (
    <div className={`md-view mode-${mode}`} ref={view}>
      <div className="md-bar" role="group" aria-label="表示の切替">
        {MODES.map(({ id, label, Icon }) => (
          <button key={id} type="button" className={`btn sm${mode === id ? ' on' : ''}`} aria-pressed={mode === id} onClick={() => choose(id)}>
            <Icon className="icon-sm" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="md-panes">
        {mode !== 'preview' && editor}
        {mode !== 'source' && preview}
      </div>
    </div>
  );
}
