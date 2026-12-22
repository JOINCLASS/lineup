import { useEffect, useState } from 'react';
import { subscribeConfirm, type ConfirmRequest } from '../confirmState';
import { ConfirmDialog } from './ConfirmDialog';

/** アプリに 1 つ置く。askConfirm の要求を ConfirmDialog で出す */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  const [choice, setChoice] = useState<string | undefined>();
  useEffect(() => subscribeConfirm((r) => { setChoice(r.choice); setReq(r); }), []);
  if (!req) return null;
  return (
    <ConfirmDialog
      title={req.title} message={req.message} confirmLabel={req.confirmLabel} danger={req.danger} extraLabel={req.extraLabel} single={req.single}
      choices={req.choices} choice={choice} onChoice={setChoice}
      onResult={(ok) => { if (ok === true && choice !== undefined) req.onChoice?.(choice); req.resolve(ok); setReq(null); }}
    />
  );
}
