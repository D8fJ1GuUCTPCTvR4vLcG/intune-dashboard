import type { de } from './de';

/** Forms by plural category. Which ones a language needs is up to Intl.PluralRules. */
export type PluralForms = { readonly other: string } & { readonly [C in Exclude<Intl.LDMLPluralRule, 'other'>]?: string };
export type Message = string | PluralForms;
export type MessageKey = keyof typeof de;

type Names<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}` ? Name | Names<Rest> : never;
/** Names of the parameters in a message, read from its text. */
export type ParamsOf<M> = M extends string ? Names<M> : M extends PluralForms ? 'count' | Names<Extract<M[keyof M], string>> : never;

/** Numbers are formatted. A Date stands for a calendar day in UTC. Other values are inserted as they are. */
export type Value = string | number | Date;
type ParamsFor<K extends MessageKey, V> = { [Name in ParamsOf<(typeof de)[K]>]: Name extends 'count' ? number : V };
export type Args<K extends MessageKey, V = Value> = [ParamsOf<(typeof de)[K]>] extends [never] ? [] : [params: ParamsFor<K, V>];

/** Keys of messages without parameters. */
export type PlainKey = { [K in MessageKey]: [ParamsOf<(typeof de)[K]>] extends [never] ? K : never }[MessageKey];

/** A message as data: the key and its parameters. The domain returns these instead of finished sentences. */
export type MessageRef = { [K in MessageKey]: readonly [key: K, ...params: Args<K>] }[MessageKey];

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Checked<M> = {
  [K in keyof M]: K extends MessageKey
    ? Same<ParamsOf<M[K]>, ParamsOf<(typeof de)[K]>> extends true
      ? M[K]
      : { error: 'This message needs exactly these parameters'; parameters: ParamsOf<(typeof de)[K]> }
    : { error: 'This key does not exist in de.ts' };
};

/** Defines a translation. The build fails on missing or unknown keys and on different parameters. */
export const translation = <const M extends Readonly<Record<MessageKey, Message>>>(messages: M & Checked<M>): Readonly<Record<MessageKey, Message>> => messages;
