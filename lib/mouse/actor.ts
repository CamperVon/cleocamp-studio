/**
 * Who a chat turn is for, so what Mouse writes carries their name. The tools
 * are called with their input only; this is how a stock entry knows it was
 * Jane's and not Brandon's, and how a second person logging the same pickup
 * can be told who got there first. Null when nobody says (the shared
 * password, the nightly pass).
 */
import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * The outside assistant doing the work, when it is one (lib/core/write.ts).
 * `owned`: it belongs to one person (ApiClient.personId), so what it writes is
 * never filed under a person's name, not even its owner's (Brandon, 26 Dec
 * 2026: "as coming from Cleo's Muse, not Cleo herself or Poke").
 */
export type Via = { name: string; owned: boolean }

const store = new AsyncLocalStorage<{ personId: string | null; via: Via | null }>()

export function asPerson<T>(personId: string | null, fn: () => Promise<T>, via: Via | null = null): Promise<T> {
  return store.run({ personId, via }, fn)
}

/** Who the work is for: the speaker, or whoever approved an assistant's change. */
export function currentActor(): string | null {
  return store.getStore()?.personId ?? null
}

/** Whose name goes on a record as its author. Null when a person's own assistant wrote it: the text says so instead. */
export function currentAuthor(): string | null {
  const s = store.getStore()
  return s?.via?.owned ? null : s?.personId ?? null
}

/** The text with the assistant that wrote it named at the end; unchanged when a person or Mouse did. */
export function signed(text: string): string
export function signed(text: string | null): string | null
export function signed(text: string | null): string | null {
  const via = store.getStore()?.via
  if (!via) return text
  return [text, `[from ${via.name}]`].filter(Boolean).join(' ')
}
