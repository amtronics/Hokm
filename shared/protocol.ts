import { z } from 'zod';
import type { PublicTableSummary, RoomVisibility, RoomView } from './types';
const envelope = { requestId: z.string().uuid(), revision: z.number().int().nonnegative() };
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), ready: z.boolean(), ...envelope }).strict(),
  z.object({ type: z.literal('seat'), seat: z.number().int().min(0).max(3), ...envelope }).strict(),
  z.object({ type: z.literal('start'), withBots: z.boolean().optional(), ...envelope }).strict(),
  z.object({ type: z.literal('trump'), suit: z.enum(['clubs','diamonds','hearts','spades']), ...envelope }).strict(),
  z.object({ type: z.literal('play'), cardId: z.string().min(1).max(24), ...envelope }).strict(),
  z.object({ type: z.literal('next'), ...envelope }).strict(),
  z.object({ type: z.literal('rematch'), ...envelope }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
export type Action = Command extends infer C ? C extends Command ? Omit<C, 'requestId' | 'revision'> : never : never;
export const nameSchema = z.string().trim().min(1).max(24);
export const createSchema = z.object({
  name: nameSchema,
  visibility: z.enum(['public', 'private']).optional(),
}).strict();
export const joinSchema = z.object({
  name: nameSchema,
  code: z.string().regex(/^[A-Z2-9]{6}$/),
}).strict();
export const discoveryRequestSchema = z.object({}).strict();
export interface Credentials { code: string; token: string }
export type Reply = { ok: true; credentials?: Credentials; state?: RoomView; reconnect?: boolean } | { ok: false; error: string };
export type TablesReply =
 | { ok: true; tables: PublicTableSummary[] }
 | { ok: false; error: string };
export type EmptyReply = { ok: true } | { ok: false; error: string };
export interface ServerEvents {
 state: (state: RoomView) => void;
 replaced: () => void;
 tables: (tables: PublicTableSummary[]) => void;
}
export interface ClientEvents {
  create: (input: { name: string; visibility?: RoomVisibility }, ack: (reply: Reply) => void) => void;
  join: (input: { name: string; code: string }, ack: (reply: Reply) => void) => void;
  resume: (input: Credentials, ack: (reply: Reply) => void) => void;
  resumeBrowser: (input: Record<string, never>, ack: (reply: Reply) => void) => void;
  command: (input: Command, ack: (reply: Reply) => void) => void;
  leave: (ack: (reply: Reply) => void) => void;
  watchTables: (input: Record<string, never>, ack: (reply: TablesReply) => void) => void;
  unwatchTables: (input: Record<string, never>, ack: (reply: EmptyReply) => void) => void;
}
