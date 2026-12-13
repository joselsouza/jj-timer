import type { ClientMsg, Role, ServerMsg } from '@jjt/core';
import { relayUrl } from './env';

// WebSocket com reconexão automática (backoff exponencial) e keepalive.

export type ConnStatus = 'connecting' | 'open' | 'closed';

export interface Conn {
  send(msg: ClientMsg): boolean;
  close(): void;
}

export function connect(
  code: string,
  role: Role,
  opts: { key?: string; token?: string; onMessage: (m: ServerMsg) => void; onStatus: (s: ConnStatus) => void },
): Conn {
  let ws: WebSocket | null = null;
  let delay = 1000;
  let stopped = false;
  let retry: number | undefined;

  const url =
    `${relayUrl()}/ws/${code}?role=${role}` +
    (opts.key ? `&key=${encodeURIComponent(opts.key)}` : '') +
    (opts.token ? `&t=${encodeURIComponent(opts.token)}` : '');

  const open = (): void => {
    if (stopped) return;
    opts.onStatus('connecting');
    try {
      ws = new WebSocket(url);
    } catch {
      schedule();
      return;
    }
    ws.onopen = () => {
      delay = 1000;
      opts.onStatus('open');
    };
    ws.onmessage = (ev) => {
      try {
        opts.onMessage(JSON.parse(String(ev.data)) as ServerMsg);
      } catch {
        /* mensagem inválida */
      }
    };
    ws.onclose = () => {
      ws = null;
      opts.onStatus('closed');
      schedule();
    };
    ws.onerror = () => ws?.close();
  };

  const schedule = (): void => {
    if (stopped) return;
    clearTimeout(retry);
    retry = window.setTimeout(open, delay);
    delay = Math.min(delay * 2, 15000);
  };

  // Ao voltar para a aba/acender a tela, reconecta na hora.
  const wake = (): void => {
    if (document.visibilityState === 'visible' && !ws) {
      delay = 1000;
      clearTimeout(retry);
      open();
    }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  open();

  return {
    send(msg) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      ws?.close();
    },
  };
}
