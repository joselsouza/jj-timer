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
}

export interface ErrorMsg {
  type: 'error';
  code: 'tv_offline' | 'bad_message' | 'forbidden';
}

export type Role = 'tv' | 'ctl';
export type ClientMsg = CmdMsg | StateMsg;
export type ServerMsg = HelloMsg | PresenceMsg | StateMsg | CmdMsg | ErrorMsg;

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
export const MAX_MSG_BYTES = 4096;
