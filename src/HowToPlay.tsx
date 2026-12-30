import { useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Label } from './Label';
import { LanguageToggle } from './Language';

const rules = [
  'Sit opposite your partner. Each team needs seven tricks to win a hand.',
  'The Hakem looks at five cards, chooses a trump suit, then leads. Play moves anticlockwise.',
  'Follow the first card’s suit if you can. Otherwise, play any card. Aces are high.',
  'The highest trump wins. If no one plays trump, the highest card in the first suit wins. The winner leads next.',
  'Win a hand for one point. A 7–0 win earns two points for the Hakem’s team or three for their opponents. First to seven points wins the match.',
] as const;

export function HokmRules() {
  return <ol>{rules.map(rule => <li key={rule}><Label text={rule} /></li>)}</ol>;
}

export function HowToPlay() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();

  function showRules() {
    dialog.current?.showModal();
    setOpen(true);
  }

  return (
    <>
      <button className="secondary how-to" type="button" aria-haspopup="dialog" onClick={showRules}>
        <Icon name="book" /><Label text="How to play" />
      </button>
      <dialog className="rules" ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}>
        <header>
          <h2 id={title}><Label text="How to play" /></h2>
          {open && <LanguageToggle />}
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
            <Icon name="close" /><span className="sr-only"><Label text="Close" /></span>
          </button>
        </header>
        <HokmRules />
      </dialog>
    </>
  );
}
