import { openHit, type SearchResponse } from '../searchState';

export function SearchPanel({ open = true, query, caseSensitive, result, error, onQuery, onCase, onSearch, onOpen }: {
  open?: boolean;
  query: string;
  caseSensitive: boolean;
  result: SearchResponse | null;
  error?: string;
  onQuery: (q: string) => void;
  onCase: (v: boolean) => void;
  onSearch: () => void;
  onOpen: (path: string, line: number) => void;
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
        <button type="submit">検索</button>
      </form>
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
    </section>
  );
}
