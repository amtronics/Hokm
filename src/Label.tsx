import { messages, type MessageKey } from './messages';

type LabelProps = { separator?: string } & (
  | { text: MessageKey; fa?: never }
  | { text: string; fa: string }
);

/** Isolate user content and identifiers inside mixed-direction sentences. */
export function isolate(value: string | number): string {
  return `\u2068${value}\u2069`;
}

export function AccessibleLabel({ id, en, fa }: { id: string; en: string; fa: string }) {
  return <span id={id} className="sr-only"><Label text={en} fa={fa} /></span>;
}

export function Label({ text, fa, separator = ' ' }: LabelProps) {
  return <span className="bilingual"><bdi lang="en" dir="ltr">{text}</bdi>{separator}<bdi className="persian" lang="fa" dir="rtl">{fa ?? messages[text as MessageKey]}</bdi></span>;
}

/** Translate the label while displaying a shared number or identifier only once. */
export function LabeledValue({ value, ...label }: LabelProps & { value: string | number }) {
  return <span className="labeled-value"><Label {...label} /> <bdi className="labeled-value-content" dir="auto">{value}</bdi></span>;
}

export function translateMessage(text: string): string | undefined {
  if (Object.hasOwn(messages, text)) return messages[text as MessageKey];
  const restored = /^Could not restore room ([A-Z2-9]{6}): (.+)$/.exec(text);
  if (restored) return `بازیابی اتاق ${isolate(restored[1])} ممکن نشد: ${translateMessage(restored[2]) ?? restored[2]}`;
  const copied = /^Room code ([A-Z2-9]{6}) copied\.$/.exec(text);
  if (copied) return `کد اتاق ${isolate(copied[1])} کپی شد.`;
  const invite = /^Invite link for room ([A-Z2-9]{6}) copied\.$/.exec(text);
  if (invite) return `پیوند دعوت اتاق ${isolate(invite[1])} کپی شد.`;
  const copyFailed = /^Could not copy automatically\. Room code: ([A-Z2-9]{6})$/.exec(text);
  if (copyFailed) return `کپی خودکار ممکن نشد. کد اتاق: ${isolate(copyFailed[1])}`;
  return undefined;
}

/** Translate known messages at presentation; preserve unknown server details. */
export function Message({ text }: { text: string }) {
  const fa = translateMessage(text);
  return fa ? <Label text={text} fa={fa} /> : <bdi dir="auto">{text}</bdi>;
}
