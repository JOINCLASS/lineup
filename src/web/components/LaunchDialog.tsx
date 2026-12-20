import { useId, useState } from 'react';
import type { AgentKind } from '../types';
import { AgentBadge } from './AgentBadge';
import { Button } from './Button';
import { Kbd } from './Kbd';
import { Modal } from './Modal';
import { lastKind, orderKinds, saveKind } from '../launchState';

export function LaunchDialog({ kinds, onLaunch, onCancel }: { kinds: AgentKind[]; onLaunch: (kindId: string, prompt: string) => void; onCancel: () => void }) {
  const [kindId, setKindId] = useState(() => lastKind(kinds));
  const [prompt, setPrompt] = useState('');
  const formId = useId();
  const submit = () => {
    if (!kindId) return;
    saveKind(kindId);
    onLaunch(kindId, prompt);
  };
  return (
    <Modal
      title="Agent を起動"
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>キャンセル<Kbd>Esc</Kbd></Button>
          <Button variant="primary" type="submit" form={formId} disabled={!kindId}>起動<span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span></Button>
        </>
      }
    >
      <form
        id={formId}
        className="launch-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="launch-head">Agent</div>
        <div className="launch-kinds" role="radiogroup" aria-label="Agent">
          {orderKinds(kinds).map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === kindId}
              disabled={!k.installed}
              className={`launch-kind${k.id === kindId ? ' on' : ''}`}
              onClick={() => setKindId(k.id)}
            >
              <AgentBadge kind={k.id} />
              <span className="name">{k.label}</span>
              {!k.installed && <span className="badge warn">未導入</span>}
            </button>
          ))}
        </div>
        <label className="launch-head" htmlFor={`${formId}-prompt`}>最初の指示（任意）</label>
        <textarea
          id={`${formId}-prompt`}
          className="launch-prompt"
          placeholder="何をさせるか（空でも起動できます）"
          value={prompt}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
      </form>
    </Modal>
  );
}
