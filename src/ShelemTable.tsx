import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { apply, bot, legal, pilePoints, start, type Action, type State } from '../shared/shelem';
import { winningPlay } from '../shared/rules';
import { SUITS, type Seat, type Suit } from '../shared/types';
import { Card } from './Card';
import { Icon } from './Icon';
import { Label } from './Label';
import { LanguageToggle, useLanguage } from './Language';
import { messages } from './messages';
import { shuffleDeck } from './shuffle';
import './shelem.css';

const names = ['You', 'Reza', 'Partner', 'Sara'];
const persianNames = ['شما', 'رضا', 'یار شما', 'سارا'];
const seats: Seat[] = [0, 1, 2, 3];
const symbols: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };

export function ShelemRules() {
  return (
    <ol>
      <li><Label text="Play one deal with the bot opposite you against two other bots. Each seat gets 12 cards. Four cards form the kitty."
        fa="در یک دست، با ربات روبه‌رو هم‌تیمی هستید و با دو ربات دیگر بازی می‌کنید. به هر نفر ۱۲ کارت می‌رسد و ۴ کارت روی زمین می‌ماند." /></li>
      <li><Label text="Bid how many points your team can take, from 100 to 165 in steps of five. Raise the highest bid or pass for the rest of the auction. If all four pass, you must take 100."
        fa="از ۱۰۰ تا ۱۶۵، پنج‌تا پنج‌تا امتیاز تیم‌تان را بخوانید. بیشتر از بالاترین پیشنهاد بخوانید یا تا پایان مزایده پاس بدهید. اگر همه پاس بدهند باید ۱۰۰ بگیرید." /></li>
      <li><Label text="The high bidder takes the kitty, buries any four cards for their team, chooses trump and leads. Play moves anticlockwise."
        fa="کسی که بالاترین عدد را خوانده چهار کارت زمین را برمی‌دارد، چهار کارت دلخواه را برای تیمش کنار می‌گذارد، حکم را انتخاب می‌کند و بازی را آغاز می‌کند. نوبت‌ها پادساعت‌گرد است." /></li>
      <li><Label text="Follow the first card’s suit if you can. Otherwise, play any card. Aces are high." /></li>
      <li><Label text="The highest trump wins. If no one plays trump, the highest card in the first suit wins. The winner leads next." /></li>
      <li><Label text="Each of the 12 tricks and the buried pile is worth 5. Add 5 per five and 10 per ten or ace. The deal totals 165."
        fa="هر یک از ۱۲ دور و دستهٔ کنار گذاشته‌شده ۵ امتیاز دارد. هر پنج ۵ و هر ده یا آس ۱۰ امتیاز دیگر دارد. جمع امتیازها ۱۶۵ است." /></li>
      <li><Label text="Each side keeps its points unless the bidding side misses its target. That side scores the negative of its bid. The higher score wins."
        fa="هر تیم امتیاز خود را می‌گیرد. اگر تیم حاکم به عدد خوانده‌شده نرسد، همان عدد را منفی می‌گیرد. تیمی که امتیاز بیشتری دارد برنده است." /></li>
    </ol>
  );
}

function ShelemGuide({ onPause }: { onPause: (paused: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  return (
    <>
      <button type="button" className="secondary" aria-haspopup="dialog" onClick={() => {
        dialog.current?.showModal();
        onPause(true);
      }}>
        <Icon name="book" /><Label text="Rules" fa="راهنما" />
      </button>
      <dialog className="rules" ref={dialog} aria-labelledby={title} onClose={() => onPause(false)}>
        <header>
          <h2 id={title}><Label text="Shelem rules" fa="قوانین شلم" /></h2>
          <LanguageToggle className="secondary" />
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
            <Icon name="close" /><span className="sr-only"><Label text="Close" /></span>
          </button>
        </header>
        <ShelemRules />
      </dialog>
    </>
  );
}

function BidControls({ min, onMove }: { min: number; onMove: (move: Action) => void }) {
  const { number } = useLanguage();
  const [value, setValue] = useState(min);
  return (
    <div className="local-actions sl-auction">
      <button type="button" className="secondary sl-step" disabled={value <= min} onClick={() => setValue(value - 5)}>
        <span aria-hidden="true">−</span><span className="sr-only"><Label text="Lower by 5" fa="۵ تا کمتر" /></span>
      </button>
      <button type="button" onClick={() => onMove({ type: 'bid', amount: value })}>
        <Label text={`Bid ${value}`} fa={`خواندن ${number(value)}`} />
      </button>
      <button type="button" className="secondary sl-step" disabled={value >= 165} onClick={() => setValue(value + 5)}>
        <span aria-hidden="true">+</span><span className="sr-only"><Label text="Raise by 5" fa="۵ تا بیشتر" /></span>
      </button>
      <button type="button" className="secondary" onClick={() => onMove({ type: 'pass' })}>
        <Label text="Pass" fa="پاس" />
      </button>
    </div>
  );
}

function SuitName({ suit }: { suit: Suit }) {
  return <><span className={`sl-suit sl-${suit}`} aria-hidden="true">{symbols[suit]}</span> <Label text={suit} /></>;
}

function Score({ game }: { game: State }) {
  const { number } = useLanguage();
  const totals = game.phase === 'done' ? game.scores : game.points;
  return (
    <section className="local-score sl-score">
      <span><Label text="Your team" /> <strong dir="ltr">{number(totals[0])}</strong></span>
      <span>
        {game.phase === 'bid' ? <Label text="High bid" fa="بالاترین پیشنهاد" /> : <Label text="Contract" fa="تعهد" />}
        <strong>{game.bid ? number(game.bid) : '—'}</strong>
        {game.trump && <span className="sl-trump"><SuitName suit={game.trump} /></span>}
      </span>
      <span><Label text="Opponents" /> <strong dir="ltr">{number(totals[1])}</strong></span>
    </section>
  );
}

function Felt({ game, reveal }: { game: State; reveal: boolean }) {
  const { number } = useLanguage();
  const plays = reveal || game.phase === 'done' ? game.lastTrick!.plays : game.trick;
  const leading = winningPlay(plays, game.trump);
  return (
    <div className="local-felt sl-felt">
      {seats.map(seat => (
        <div className={`sl-seat sl-pos-${seat}`} key={seat} data-active={game.phase !== 'done' && game.turn === seat}>
          {seat === game.declarer && <>
            <Icon name="crown" /><span className="sr-only"><Label text="Bidder" fa="حاکم" /></span>
          </>}
          <Label text={names[seat]} fa={persianNames[seat]} />
          {game.phase === 'bid' && game.passed[seat] && <small><Label text="Pass" fa="پاس" /></small>}
        </div>
      ))}
      <div className="sl-center">
        {plays.length ? plays.map(({ seat, card }) => (
          <div key={card.id} className={`sl-play sl-pos-${seat}`} data-winning={leading?.seat === seat}>
            <span className="sr-only"><Label text={names[seat]} fa={persianNames[seat]} /></span>
            <Card card={card} readonly />
          </div>
        )) : game.phase === 'play' ? (
          <div className="sl-round">
            <Label text="Trick" fa="دور" />
            <strong dir="ltr">{number(game.tricks[0] + game.tricks[1] + 1)} / {number(12)}</strong>
          </div>
        ) : (
          <div className="sl-kitty">
            <div aria-hidden="true"><i /><i /><i /><i /></div>
            {game.phase === 'bid'
              ? <Label text="Kitty" fa="زمین" />
              : <Label text="Bidder" fa="حاکم" />}
            {game.phase !== 'bid' && <Label text={names[game.declarer!]} fa={persianNames[game.declarer!]} />}
          </div>
        )}
      </div>
    </div>
  );
}

function Guidance({ game, reveal }: { game: State; reveal: boolean }) {
  const { number } = useLanguage();
  if (reveal) {
    const { winner, points } = game.lastTrick!;
    return <Label text={`${names[winner]} +${points} points`} fa={`${persianNames[winner]}، ${number(points)} امتیاز`} />;
  }
  if (game.turn !== 0) {
    const moves = {
      bid: ['bidding', 'در حال پیشنهاد'],
      bury: ['burying four cards', 'در حال کنار گذاشتن کارت‌ها'],
      trump: ['choosing trump', 'در حال انتخاب حکم'],
      play: ['playing', 'در حال بازی'],
      done: ['', ''],
    }[game.phase];
    return <Label text={`${names[game.turn]} · ${moves[0]}…`} fa={`${persianNames[game.turn]}، ${moves[1]}…`} />;
  }
  switch (game.phase) {
    case 'bid': return <Label text="Bid your team’s target out of 165 or pass." fa="امتیاز تیم‌تان را از ۱۶۵ بخوانید یا پاس بدهید." />;
    case 'bury': return <Label text="The kitty is in your hand. Select four cards to keep as points." fa="کارت‌های زمین به دست شما اضافه شد. چهار کارت برای امتیاز کنار بگذارید." />;
    case 'trump': return <Label text="Choose trump" />;
    case 'play': {
      const suit = game.trick[0]?.card.suit;
      if (!suit) return <Label text="Lead any card." fa="با هر کارتی شروع کنید." />;
      if (game.hands[0].some(card => card.suit === suit)) return <Label text={`Follow ${suit}.`} fa={`خال ${messages[suit]} را بازی کنید.`} />;
      return <Label text="Play any card." />;
    }
  }
}

function navigateCards(event: KeyboardEvent<HTMLDivElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const cards = Array.from(event.currentTarget.querySelectorAll('button:enabled'));
  const index = cards.indexOf(event.target as Element);
  if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : index + (event.key === 'ArrowLeft' ? -1 : 1);
  (cards[next] as HTMLButtonElement | undefined)?.focus();
}

function Results({ game, onReplay }: { game: State; onReplay: () => void }) {
  const { number } = useLanguage();
  const won = game.scores[0] > game.scores[1];
  const points = game.points[game.declarer! % 2];
  return (
    <section className="local-result sl-result" role="status">
      <h2>{won ? <Label text="Your team won" fa="تیم شما برد" /> : <Label text="Opponents won" fa="حریفان بردند" />}</h2>
      <p>
        <Label text={`${names[game.declarer!]} · ${points} of ${game.bid} · Contract ${points >= game.bid ? 'made' : 'missed'}`}
          fa={`${persianNames[game.declarer!]}، ${number(points)} از ${number(game.bid)}، ${points >= game.bid ? 'تعهد انجام شد' : 'تعهد انجام نشد'}`} />
      </p>
      <button type="button" onClick={onReplay}><Icon name="refresh" /><Label text="Play again" /></button>
    </section>
  );
}

interface Props {
  onLeave: () => void;
  onFinish: (scores: [number, number]) => void;
}

export function ShelemTable({ onLeave, onFinish }: Props) {
  const { language, fa, number, t } = useLanguage();
  const [game, setGame] = useState(() => start(shuffleDeck()));
  const [selected, setSelected] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [reveal, setReveal] = useState(false);
  const recorded = useRef(false);
  const active = game.turn === 0 && !reveal && game.phase !== 'done';
  const hand = [...game.hands[0]].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  const playable = new Set(active ? legal(game).flatMap(move => move.type === 'play' ? [move.cardId] : []) : []);

  const move = useCallback((action: Action) => {
    setReveal(game.trick.length === 3 && action.type === 'play');
    setGame(apply(game, action));
  }, [game]);

  useEffect(() => {
    if (paused) return;
    if (reveal) {
      const timer = window.setTimeout(() => setReveal(false), 1050);
      return () => window.clearTimeout(timer);
    }
    if (game.turn === 0 || game.phase === 'done') return;
    const timer = window.setTimeout(() => {
      move(bot(game));
    }, game.phase === 'bury' ? 220 : 650);
    return () => window.clearTimeout(timer);
  }, [game, move, reveal, paused]);

  useEffect(() => {
    if (game.phase === 'done' && !recorded.current) {
      recorded.current = true;
      onFinish(game.scores);
    }
  }, [game, onFinish]);

  function replay() {
    recorded.current = false;
    setGame(start(shuffleDeck()));
  }

  function bury() {
    const next = selected.reduce((state, cardId) => apply(state, { type: 'bury', cardId }), game);
    setSelected([]);
    setGame(next);
  }

  return (
    <main className="local-table sl-table" lang={language} dir={fa ? 'rtl' : 'ltr'}>
      <header className="local-heading">
        <button type="button" className="secondary" onClick={onLeave}><Label text="Lobby" fa="لابی" /></button>
        <h1><Label text="Shelem" fa="شلم" /></h1>
        <LanguageToggle className="secondary" />
        <ShelemGuide onPause={setPaused} />
      </header>
      <Score game={game} />
      <Felt game={game} reveal={reveal} />
      {game.phase === 'done' && !reveal ? <Results game={game} onReplay={replay} /> : (
        <>
          <p className="local-status" role="status"><Guidance game={game} reveal={reveal} /></p>
          {active && game.phase === 'bid' && <BidControls min={Math.max(100, game.bid + 5)} onMove={move} />}
          {active && game.phase === 'trump' && (
            <div className="local-actions sl-suits">
              {SUITS.map(suit => <button type="button" key={suit} onClick={() => move({ type: 'trump', suit })}>
                <SuitName suit={suit} />
              </button>)}
            </div>
          )}
          {active && game.phase === 'bury' && (
            <div className="local-actions sl-bury">
              <button type="button" disabled={selected.length !== 4} onClick={bury}>
                <Label text="Bury" fa="کنار گذاشتن" /> <bdi dir="ltr">{number(selected.length)} / {number(4)}</bdi>
              </button>
              {selected.length === 4 && <strong><bdi dir="ltr">+{number(pilePoints(hand.filter(card => selected.includes(card.id))))}</bdi> <Label text="points" /></strong>}
            </div>
          )}
          <div className="local-hand sl-hand" onKeyDown={navigateCards} role="group" aria-label={t('Your hand', 'کارت‌های شما')}>
            {hand.map(card => {
              if (!active || game.phase !== 'bury') return (
                <Card key={card.id} card={card} disabled={!playable.has(card.id)} onPlay={cardId => move({ type: 'play', cardId })} />
              );
              const chosen = selected.includes(card.id);
              return (
                <button type="button" className="sl-choice" key={card.id} data-card-id={card.id}
                  disabled={!chosen && selected.length === 4} aria-pressed={chosen}
                  onClick={() => setSelected(chosen ? selected.filter(id => id !== card.id) : [...selected, card.id])}>
                  <Card card={card} readonly />
                  {chosen && <Icon name="check" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
