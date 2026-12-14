import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef } from 'react';
import { buildXtermTheme, rootVars } from '../themes';
import { bindTerminal, wsUrl } from '../terminalBinding';

/** path の WebSocket（/ws/terminal/:id または /ws/agent/:aid）に繋ぐ xterm。 */
export function XTerm({ path, token }: { path: string; token?: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const term = new Terminal({ theme: buildXtermTheme(rootVars), fontSize: 13, cursorBlink: true });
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
      term.dispose();
    };
  }, [path, token]);
  return <div className="xterm-host" ref={el} />;
}
