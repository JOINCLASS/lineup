import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import type { AgentKind } from '../types';
import type { ModelOption } from '../taskNewState';
import { allowsCliDefault, CLI_DEFAULT_MODEL_LABEL } from '../../shared/models';
import { AgentBadge } from './AgentBadge';
import { PENDING_TITLE } from './Composer';
import { Button } from './Button';
import { Kbd } from './Kbd';
import { Modal } from './Modal';
import { Select } from './Select';
import { lastKind, orderKinds, saveKind } from '../launchState';

/** 起動先の表示用。Workspace 名（フォルダ名）とブランチ */
export interface LaunchTarget { name: string; branch: string; isMain?: boolean }

export function LaunchDialog({ kinds, models = [], unapprovedAgents = [], target, onLaunch, onCancel }: {
  kinds: AgentKind[];
  models?: ModelOption[];
  /** 承認待ちで開始を断られる Agent の id（未導入と同じく無効にする） */
  unapprovedAgents?: string[];
  target?: LaunchTarget;
  onLaunch: (kindId: string, prompt: string, model?: string) => void;
  onCancel: () => void;
}) {
  const [kindId, setKindId] = useState(() => lastKind(kinds.filter((k) => !unapprovedAgents.includes(k.id))));
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState('');
  const formId = useId();
  const ordered = orderKinds(kinds);
  const usable = ordered.filter((k) => k.installed && !unapprovedAgents.includes(k.id));
  const options: ModelOption[] = (() => {
    const list = models.filter((m) => m.agentKind === kindId);
    return allowsCliDefault(kindId) ? [...list, { agentKind: kindId, model: '', label: CLI_DEFAULT_MODEL_LABEL }] : list;
  })();
  // Agent を変えたら、そのモデルの先頭を選び直す（空は CLI の既定）
  useEffect(() => {
    setModel((cur) => (options.some((m) => m.model === cur) ? cur : options[0]?.model ?? ''));
  }, [kindId, models]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = () => {
    if (!kindId || unapprovedAgents.includes(kindId)) return;
    saveKind(kindId);
    onLaunch(kindId, prompt, model || undefined);
  };
  /** ↑↓←→ で導入済みの Agent を移る（radiogroup の決まり。端でも回る）。選んだ方へフォーカスも移す */
  const onKindKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step || usable.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const i = usable.findIndex((k) => k.id === kindId);
    const next = usable[(i + step + usable.length) % usable.length].id;
    setKindId(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-kind="${next}"]`)?.focus();
  };
  return (
    <Modal
      title="Agent を起動"
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>キャンセル<Kbd>Esc</Kbd></Button>
          <Button variant="primary" type="submit" form={formId} disabled={!kindId || unapprovedAgents.includes(kindId)}>起動<span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span></Button>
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
        {target && (
          <p className="launch-target" data-testid="launch-target" style={{ margin: 0, fontSize: 'var(--text-sm)', color: target.isMain ? 'var(--status-attention)' : 'var(--text-secondary)' }}>
            {target.name} · {target.branch} で起動します（タスクにはならず Stats に数えません）
          </p>
        )}
        <div className="launch-head">Agent</div>
        <div className="launch-kinds" role="radiogroup" aria-label="Agent" onKeyDown={onKindKey}>
          {ordered.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              data-kind={k.id}
              aria-checked={k.id === kindId}
              tabIndex={k.id === kindId ? 0 : -1}
              disabled={!k.installed}
              aria-disabled={!k.installed || unapprovedAgents.includes(k.id) || undefined}
              title={unapprovedAgents.includes(k.id) ? PENDING_TITLE : undefined}
              className={`launch-kind${k.id === kindId ? ' on' : ''}`}
              onClick={() => { if (!unapprovedAgents.includes(k.id)) setKindId(k.id); }}
            >
              <AgentBadge kind={k.id} />
              <span className="name">{k.label}</span>
              {!k.installed && <span className="pill muted">未導入</span>}
              {k.installed && k.id === kindId && <Check className="icon-sm" aria-hidden="true" />}
              {k.installed && unapprovedAgents.includes(k.id) && <span className="badge warn">承認待ち</span>}
            </button>
          ))}
        </div>
        <div className="launch-head">モデル</div>
        <Select label="モデル" value={model} options={options.map((m) => ({ value: m.model, label: m.billing === 'subscription' ? `${m.label} · 定額` : m.label }))} onChange={setModel} disabled={options.length === 0} />
        <label className="launch-head" htmlFor={`${formId}-prompt`}>最初の指示（任意）</label>
        <textarea
          id={`${formId}-prompt`}
          className="launch-prompt"
          placeholder="何をさせるか（空でも起動できます）"
          value={prompt}
          rows={3}
          style={{ resize: 'none' }}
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
