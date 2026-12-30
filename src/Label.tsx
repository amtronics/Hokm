import { useLanguage } from './Language';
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

export function Label({ text, fa: translation }: LabelProps) {
  const { language, fa } = useLanguage();
  return <span className="bilingual">
    <bdi className={fa ? 'persian' : undefined} lang={language} dir={fa ? 'rtl' : 'ltr'}>
      {fa ? translation ?? messages[text as MessageKey] : text}
    </bdi>
  </span>;
}

/** Localize quantities while keeping string identifiers intact. */
export function LabeledValue({ value, ...label }: LabelProps & { value: string | number }) {
  const { number } = useLanguage();
  return <span className="labeled-value"><Label {...label} /> <bdi className="labeled-value-content" dir="ltr">{typeof value === 'number' ? number(value) : value}</bdi></span>;
}

const unknownError = messages['Unable to complete that action.'];

export function translateMessage(text: string): string | undefined {
  if (Object.hasOwn(messages, text)) return messages[text as MessageKey];
  const restored = /^Could not restore room ([A-Z2-9]{6}): (.+)$/.exec(text);
  if (restored) return `بازیابی اتاق ${isolate(restored[1])} ممکن نشد: ${translateMessage(restored[2]) ?? unknownError}`;
  const copied = /^Room code ([A-Z2-9]{6}) copied\.$/.exec(text);
  if (copied) return `کد اتاق ${isolate(copied[1])} کپی شد.`;
  const invite = /^Invite link for room ([A-Z2-9]{6}) copied\.$/.exec(text);
  if (invite) return `پیوند دعوت اتاق ${isolate(invite[1])} کپی شد.`;
  const copyFailed = /^Could not copy automatically\. Room code: ([A-Z2-9]{6})$/.exec(text);
  if (copyFailed) return `کپی خودکار ممکن نشد. کد اتاق: ${isolate(copyFailed[1])}`;
  return undefined;
}

/** Never insert an untranslated server error into a Persian sentence. */
export function Message({ text }: { text: string }) {
  return <Label text={text} fa={translateMessage(text) ?? unknownError} />;
}
