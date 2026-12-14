import type { Command, Snapshot } from './timer';

// Mensagens trocadas via relay. A TV é a dona do relógio; o relay só repassa.

/** Celular → relay → TV */
export interface CmdMsg {
  type: 'cmd';
  id: string; // para não aplicar duas vezes se for reenviado
  cmd: Command;
}

/** TV → relay → celulares (em toda mudança + heartbeat) */
export interface StateMsg {
  type: 'state';
  snap: Snapshot;
}

/** Relay → cliente, ao conectar */
export interface HelloMsg {
  type: 'hello';
  role: Role;
  tvOnline: boolean;
  snap: Snapshot | null;
}

/** Relay → celulares quando a TV entra/sai */
export interface PresenceMsg {
  type: 'presence';
  tvOnline: boolean;
  controllers: number;
  /** Nome de cada celular conectado (ex.: "iPhone", "Pixel 7"), para a TV mostrar. */
  names?: string[];
}

/** Celular → relay: nome do aparelho, mandado logo depois de conectar. */
export interface NameMsg {
  type: 'name';
  name: string;
}
export const MAX_NAME_LEN = 40;

/**
 * TV → relay: token do QR code atual. O link do QR é /#/c/CODIGO/TOKEN e o relay
 * só aceita celulares com o token vigente; quando a TV troca o token (a cada 24 h),
 * os celulares com o token antigo são desconectados com o erro 'expired'.
 */
export interface PairMsg {
  type: 'pair';
  token: string;
  exp: number; // ms epoch: quando a TV vai gerar um QR novo
}

export interface ErrorMsg {
  type: 'error';
  code: 'tv_offline' | 'bad_message' | 'forbidden' | 'expired';
}

export type Role = 'tv' | 'ctl';
export type ClientMsg = CmdMsg | StateMsg | PairMsg | NameMsg;
export type ServerMsg = HelloMsg | PresenceMsg | StateMsg | CmdMsg | ErrorMsg;

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
export const MAX_MSG_BYTES = 4096;
export const PAIR_TOKEN_RE = /^[a-z0-9]{16,64}$/;
/** Validade do QR code: depois disso a TV gera outro e os celulares precisam ler de novo. */
export const PAIR_TTL_MS = 24 * 60 * 60 * 1000;
