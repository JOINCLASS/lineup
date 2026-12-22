import { KeyCaps } from './KeyCaps';

/** キーの表（? の一覧と Settings › キーで共通）。キーの列は内容の幅 */
export function KeyTable({ rows }: { rows: Array<{ label: string; keys: string[] }> }) {
  return (
    <table className="key-table">
      <tbody>
        {rows.map((s) => (
          <tr key={s.label}>
            <td className="key-col"><KeyCaps keys={s.keys} /></td>
            <td>{s.label}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
