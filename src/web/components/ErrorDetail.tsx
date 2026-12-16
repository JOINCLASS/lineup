import { summarizeError } from '../toastState';

/** 失敗の要約と、折りたたんだ生の文（git の実エラーなど）。詳細は展開して読む */
export function ErrorDetail({ error }: { error: unknown }) {
  const { message, detail } = summarizeError(error);
  return (
    <>
      <div className="tt">{message}</div>
      {detail && (
        <div className="td">
          <details>
            <summary>詳細を表示</summary>
            <pre>{detail}</pre>
          </details>
        </div>
      )}
    </>
  );
}
