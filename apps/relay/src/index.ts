import { DurableObject } from 'cloudflare:workers';
import { MAX_MSG_BYTES, MAX_NAME_LEN, PAIR_TOKEN_RE, ROOM_RE, type ClientMsg, type Role, type ServerMsg, type Snapshot } from '@jjt/core';

// Relay "burro": uma sala (Durable Object) por TV. Não conta tempo, só repassa
// comandos do celular para a TV e o estado da TV para os celulares.
// Usa a API de WebSocket com hibernação: sala ociosa não gasta CPU.

interface Env {
  ROOM: DurableObjectNamespace<Room>;
}

const ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000; // sala esquecida após 30 dias sem TV

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok');

    const m = url.pathname.match(/^\/ws\/([A-Z0-9]{6})$/);
    if (!m || !ROOM_RE.test(m[1])) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });

    const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
    return stub.fetch(req);
  },
} satisfies ExportedHandler<Env>;

interface TvAttachment {
  snap: Snapshot | null;
}
interface CtlAttachment {
  token: string;
  name?: string;
}

/** Celular com QR vencido: abre e fecha na hora com o motivo (o navegador não lê o status HTTP). */
function rejectExpired(): Response {
  const pair = new WebSocketPair();
  const server = pair[1];
  server.accept();
  server.send(JSON.stringify({ type: 'error', code: 'expired' } satisfies ServerMsg));
  server.close(4001, 'expired');
  return new Response(null, { status: 101, webSocket: pair[0] });
}

export class Room extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const role = url.searchParams.get('role') as Role | null;
    if (role !== 'tv' && role !== 'ctl') return new Response('bad role', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    if (role === 'tv') {
      // A primeira TV que abre a sala grava sua chave; só ela pode voltar a ser a TV.
      const key = url.searchParams.get('key') ?? '';
      if (key.length < 16) return new Response('bad key', { status: 400 });
      const stored = await this.ctx.storage.get<string>('tvKey');
      if (stored && stored !== key) return new Response('forbidden', { status: 403 });
      if (!stored) await this.ctx.storage.put('tvKey', key);
      // Uma TV por sala: a nova conexão substitui a antiga (ex.: TV reiniciou).
      for (const old of this.ctx.getWebSockets('tv')) old.close(4000, 'replaced');
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
    }

    // Celular: precisa do token do QR code atual. Sala sem token gravado = TV com
    // versão antiga do app (sem expiração): aceita para não quebrar quem não atualizou.
    const token = url.searchParams.get('t') ?? '';
    if (role === 'ctl') {
      const current = await this.ctx.storage.get<string>('pairToken');
      if (current && token !== current) return rejectExpired();
    }

    this.ctx.acceptWebSocket(server, [role]);
    if (role === 'tv') server.serializeAttachment({ snap: null } satisfies TvAttachment);
    else server.serializeAttachment({ token } satisfies CtlAttachment);

    const tv = role === 'ctl' ? this.liveTv() : undefined;
    this.send(server, {
      type: 'hello',
      role,
      tvOnline: role === 'tv' || !!tv,
      snap: tv ? (tv.deserializeAttachment() as TvAttachment).snap : null,
    });
    this.broadcastPresence();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const size = typeof raw === 'string' ? raw.length : raw.byteLength;
    if (size > MAX_MSG_BYTES || typeof raw !== 'string') return this.send(ws, { type: 'error', code: 'bad_message' });

    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.send(ws, { type: 'error', code: 'bad_message' });
    }
    const role = this.ctx.getTags(ws)[0] as Role;

    if (role === 'ctl' && msg.type === 'cmd') {
      const tv = this.liveTv();
      if (!tv) return this.send(ws, { type: 'error', code: 'tv_offline' });
      this.send(tv, { type: 'cmd', id: String(msg.id).slice(0, 64), cmd: msg.cmd });
      return;
    }

    if (role === 'ctl' && msg.type === 'name') {
      const name = String(msg.name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, MAX_NAME_LEN);
      const att = (ws.deserializeAttachment() as CtlAttachment | null) ?? { token: '' };
      ws.serializeAttachment({ ...att, name } satisfies CtlAttachment);
      this.broadcastPresence();
      return;
    }

    if (role === 'tv' && msg.type === 'pair') {
      if (typeof msg.token !== 'string' || !PAIR_TOKEN_RE.test(msg.token)) return this.send(ws, { type: 'error', code: 'bad_message' });
      const current = await this.ctx.storage.get<string>('pairToken');
      if (msg.token === current) return;
      await this.ctx.storage.put('pairToken', msg.token);
      // QR novo: derruba quem entrou pelo QR anterior.
      for (const c of this.ctx.getWebSockets('ctl')) {
        if ((c.deserializeAttachment() as CtlAttachment | null)?.token === msg.token) continue;
        this.send(c, { type: 'error', code: 'expired' });
        try {
          c.close(4001, 'expired');
        } catch {
          /* já fechado */
        }
      }
      this.broadcastPresence();
      return;
    }

    if (role === 'tv' && msg.type === 'state') {
      ws.serializeAttachment({ snap: msg.snap } satisfies TvAttachment);
      const out = JSON.stringify({ type: 'state', snap: msg.snap } satisfies ServerMsg);
      for (const c of this.ctx.getWebSockets('ctl')) this.trySend(c, out);
      return;
    }

    this.send(ws, { type: 'error', code: 'bad_message' });
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, 'bye');
    } catch {
      /* já fechado */
    }
    this.broadcastPresence(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcastPresence(ws);
  }

  async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      return;
    }
    await this.ctx.storage.deleteAll();
  }

  private open(ws: WebSocket, exclude?: WebSocket | null): boolean {
    return ws !== exclude && ws.readyState === WebSocket.OPEN;
  }

  private liveTv(exclude?: WebSocket | null): WebSocket | undefined {
    return this.ctx.getWebSockets('tv').find((w) => this.open(w, exclude));
  }

  private broadcastPresence(exclude?: WebSocket): void {
    const ctls = this.ctx.getWebSockets('ctl').filter((w) => this.open(w, exclude));
    const msg = JSON.stringify({
      type: 'presence',
      tvOnline: !!this.liveTv(exclude),
      controllers: ctls.length,
      names: ctls.map((w) => (w.deserializeAttachment() as CtlAttachment | null)?.name || 'Celular'),
    } satisfies ServerMsg);
    for (const w of this.ctx.getWebSockets()) if (this.open(w, exclude)) this.trySend(w, msg);
  }

  private send(ws: WebSocket, msg: ServerMsg): void {
    this.trySend(ws, JSON.stringify(msg));
  }

  private trySend(ws: WebSocket, data: string): void {
    try {
      ws.send(data);
    } catch {
      /* socket caiu; o close handler cuida */
    }
  }
}
