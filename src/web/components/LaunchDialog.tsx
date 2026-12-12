import { useState } from 'react';
import type { AgentKind } from '../types';

export function LaunchDialog({ kinds, onLaunch, onCancel }: { kinds: AgentKind[]; onLaunch: (kindId: string, prompt: string) => void; onCancel: () => void }) {
  const [kindId, setKindId] = useState(kinds.find((k) => k.installed)?.id ?? '');
  const [prompt, setPrompt] = useState('');
  return (
    <form
      className="launch-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        if (kindId) onLaunch(kindId, prompt);
      }}
    >
      <label>
        種別
        <select value={kindId} onChange={(e) => setKindId(e.target.value)}>
          {kinds.map((k) => (
            <option key={k.id} value={k.id} disabled={!k.installed}>
              {k.label}
              {k.installed ? '' : '（未導入）'}
            </option>
          ))}
        </select>
      </label>
      <label>
        最初の指示（任意）
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} />
      </label>
      <div>
        <button type="submit" className="primary" disabled={!kindId}>起動</button>{' '}
        <button type="button" onClick={onCancel}>キャンセル</button>
      </div>
    </form>
  );
}
