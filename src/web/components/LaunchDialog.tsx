import { useState } from 'react';
import type { AgentKind } from '../types';
import { Modal } from './Modal';
import { lastKind, orderKinds, saveKind } from '../launchState';

export function LaunchDialog({ kinds, onLaunch, onCancel }: { kinds: AgentKind[]; onLaunch: (kindId: string, prompt: string) => void; onCancel: () => void }) {
  const [kindId, setKindId] = useState(() => lastKind(kinds));
  const [prompt, setPrompt] = useState('');
  return (
    <Modal title="エージェントを起動" onClose={onCancel}>
      <form
        className="launch-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!kindId) return;
          saveKind(kindId);
          onLaunch(kindId, prompt);
        }}
      >
        <label>
          Agent
          <select value={kindId} onChange={(e) => setKindId(e.target.value)}>
            {orderKinds(kinds).map((k) => (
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
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>キャンセル</button>
          <button type="submit" className="primary" disabled={!kindId}>起動</button>
        </div>
      </form>
    </Modal>
  );
}
