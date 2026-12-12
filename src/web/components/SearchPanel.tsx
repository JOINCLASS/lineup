import { buildTargets, matchKey, type ReplaceFileResult, type ReplacePreview } from '../replaceState';
import { openHit, type SearchResponse } from '../searchState';

export function SearchPanel({ open = true, query, caseSensitive, result, error, onQuery, onCase, onSearch, onOpen, replaceTo, onReplaceTo, onPreview, onApply, onToggle, preview, selected, applyResults }: {
  open?: boolean;
  query: string;
  caseSensitive: boolean;
  result: SearchResponse | null;
  error?: string;
  onQuery: (q: string) => void;
  onCase: (v: boolean) => void;
  onSearch: () => void;
  onOpen: (path: string, line: number) => void;
  /** 一括置換（onReplaceTo を渡したときだけ置換 UI を出す） */
  replaceTo?: string;
  onReplaceTo?: (v: string) => void;
  onPreview?: () => void;
  onApply?: () => void;
  onToggle?: (key: string) => void;
  preview?: ReplacePreview | null;
  selected?: Set<string>;
  applyResults?: ReplaceFileResult[] | null;
}) {
  if (!open) return null;
  return (
    <section className="search-panel" aria-label="全体検索">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch();
        }}
      >
        <input id="search-input" type="search" placeholder="全体検索" value={query} onChange={(e) => onQuery(e.target.value)} />
        <label>
          <input type="checkbox" checked={caseSensitive} onChange={(e) => onCase(e.target.checked)} />
          大文字小文字を区別
        </label>
        <button type="submit" className="primary">検索</button>
      </form>
      {onReplaceTo && (
        <div className="replace-bar">
          <input type="text" aria-label="置換語" placeholder="置換語" value={replaceTo ?? ''} onChange={(e) => onReplaceTo(e.target.value)} />
          <button type="button" onClick={() => onPreview?.()}>
            プレビュー
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {result && (
        <>
          <p className="meta">{result.results.length} 件</p>
          {result.truncated && <p className="error">結果が上限を超えたため、一部のみ表示しています。</p>}
          <ul className="search-results">
            {result.results.map((h, i) => (
              <li key={`${h.file}:${h.line}:${i}`}>
                <button type="button" onClick={() => openHit(h, onOpen)}>
                  <span className="hit-file">{h.file}</span>:<span className="hit-line">{h.line}</span> <span className="hit-text">{h.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {preview && (
        <div className="replace-preview">
          {preview.truncated && <p className="error">プレビューが上限を超えたため、一部のみ表示しています。</p>}
          <ul>
            {preview.files.map((f) => (
              <li key={f.file}>
                <strong>{f.file}</strong>
                <ul>
                  {f.matches.map((m) => (
                    <li key={m.line}>
                      <label>
                        <input type="checkbox" checked={selected?.has(matchKey(f.file, m.line)) ?? false} onChange={() => onToggle?.(matchKey(f.file, m.line))} />
                        <span className="hit-line">{m.line}</span> <del>{m.before}</del> <ins>{m.after}</ins>
                      </label>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <button type="button" disabled={!selected || buildTargets(preview, selected).length === 0} onClick={() => onApply?.()}>
            適用
          </button>
        </div>
      )}
      {applyResults && (
        <ul className="replace-results" aria-label="置換結果">
          {applyResults.map((r) => (
            <li key={r.path} className={r.status === 200 ? 'ok' : 'error'}>
              {r.status === 200
                ? `${r.path}: ${r.replaced ?? 0} 行を置換しました`
                : r.status === 409
                  ? `${r.path}: 409 衝突（ファイルが変更されたため書き換えていません）`
                  : `${r.path}: 失敗（${r.status}）${r.error ?? ''}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
