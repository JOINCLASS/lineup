import { useEffect, useState } from 'react';
import { subscribeConfirm, type ConfirmRequest } from '../confirmState';
import { ConfirmDialog } from './ConfirmDialog';

/** アプリに 1 つ置く。askConfirm の要求を ConfirmDialog で出す */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => subscribeConfirm(setReq), []);
  if (!req) return null;
  return <ConfirmDialog title={req.title} message={req.message} confirmLabel={req.confirmLabel} danger={req.danger} extraLabel={req.extraLabel} onResult={(ok) => { req.resolve(ok); setReq(null); }} />;
}
