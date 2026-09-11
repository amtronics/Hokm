const persian = {
  "Hokm": "\u062d\u06a9\u0645",
  "HOKM": "\u062d\u06a9\u0645",
  "Hokm table": "\u0645\u06cc\u0632 \u062d\u06a9\u0645",
  "Trump": "\u062d\u06a9\u0645",
  "Choose trump": "\u062d\u06a9\u0645 \u0631\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f",
  "Choose a seat": "\u0627\u0646\u062a\u062e\u0627\u0628 \u0635\u0646\u062f\u0644\u06cc",
  "Your team": "\u062a\u06cc\u0645 \u0634\u0645\u0627",
  "Opponents": "\u062d\u0631\u06cc\u0641\u0627\u0646",
  "Previous trick": "\u062f\u0633\u062a \u0642\u0628\u0644",
  "Current trick": "\u062f\u0633\u062a \u062c\u0627\u0631\u06cc",
  "Your hand": "\u06a9\u0627\u0631\u062a\u200c\u0647\u0627\u06cc \u0634\u0645\u0627",
  "Your turn": "\u0646\u0648\u0628\u062a \u0634\u0645\u0627",
  "Partner": "\u06cc\u0627\u0631 \u0634\u0645\u0627",
  "Hakem": "\u062d\u0627\u06a9\u0645",
  "points": "\u0627\u0645\u062a\u06cc\u0627\u0632",
  "tricks": "\u062f\u0633\u062a\u200c\u0647\u0627\u06cc \u0628\u0631\u062f\u0647",
  "Next hand": "\u062f\u0633\u062a \u0628\u0639\u062f",
  "Play again": "\u0628\u0627\u0632\u06cc \u062f\u0648\u0628\u0627\u0631\u0647",
  "spades": "\u067e\u06cc\u06a9",
  "hearts": "\u062f\u0644",
  "diamonds": "\u062e\u0634\u062a",
  "clubs": "\u06af\u0634\u0646\u06cc\u0632"
} as const;

export function Label({ text }: { text: keyof typeof persian }) {
  return <span className="bilingual">{text} <bdi className="persian" lang="fa" dir="rtl">{persian[text]}</bdi></span>;
}
