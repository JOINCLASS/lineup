import { useState } from 'react';
import type { AgentKind } from '../types';
import { Modal } from './Modal';
import { Select } from './Select';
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
          <Select value={kindId} onChange={setKindId} options={orderKinds(kinds).map((k) => ({ value: k.id, label: `${k.label}${k.installed ? '' : '（未導入）'}`, disabled: !k.installed }))} />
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
