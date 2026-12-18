import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef } from 'react';
import { buildXtermTheme, rootVars } from '../themes';
import { getResolvedTheme, useResolvedTheme } from '../theme';
import { bindTerminal, wsUrl } from '../terminalBinding';

/** path の WebSocket（/ws/terminal/:id または /ws/agent/:aid）に繋ぐ xterm。 */
export function XTerm({ path, token }: { path: string; token?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const resolved = useResolvedTheme();
  useEffect(() => {
    const term = new Terminal({ theme: buildXtermTheme(rootVars, getResolvedTheme()), fontSize: 13, cursorBlink: true });
    termRef.current = term;
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el.current!);
    fit.fit();
    const socket = new WebSocket(wsUrl(location, path, token));
    bindTerminal(socket as never, term);
    const ro = new ResizeObserver(() => fit.fit());
    ro.observe(el.current!);
    return () => {
      ro.disconnect();
      socket.close();
      termRef.current = null;
      term.dispose();
    };
  }, [path, token]);
  // 実効テーマが変わったら、再マウントせずに配色だけ差し替える
  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = buildXtermTheme(rootVars, resolved);
  }, [resolved]);
  return <div className="xterm-host" ref={el} />;
}
