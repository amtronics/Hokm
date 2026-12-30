import { useEffect, useId, useRef, useState } from 'react';
import { apply, bot, breakdown, legal, start, type Action, type State } from '../shared/pasur';
import type { Card as PlayingCard } from '../shared/types';
import { Card, cardName, cardRank, persianCardName } from './Card';
import { Icon } from './Icon';
import { Label, LabeledValue } from './Label';
import { LanguageToggle, useLanguage } from './Language';
import { shuffleDeck } from './shuffle';
import './pasur.css';

export function PasurRules() {
  return (
    <ol>
      <li><Label text="Play against one bot. You lead. Each of you gets four cards at a time, six times. Four cards start face up on the table. Opening jacks are replaced."
        fa="شما در برابر یک ربات بازی می‌کنید و نفر اول هستید. شش بار به هر نفر چهار کارت می‌رسد. ابتدا چهار کارت روی زمین است و سربازهای روی زمین عوض می‌شوند." /></li>
      <li><Label text="Play any card from your hand. A number card takes one set that adds up to 11 with it. An ace counts as 1. For example, a 7 can take a 4 or a 3 and an ace."
        fa="هر کارتی از دستتان را می‌توانید بازی کنید. با کارت عددی یک دسته کارت از زمین بردارید تا جمعشان با کارت شما ۱۱ شود. آس یک است. مثلاً با ۷، یک ۴ یا یک ۳ و یک آس بردارید." /></li>
      <li><Label text="A king takes one king, a queen one queen. A jack takes every ace, number card and jack on the table."
        fa="شاه یک شاه و بی‌بی یک بی‌بی برمی‌دارد. سرباز همهٔ آس‌ها، کارت‌های عددی و سربازهای روی زمین را برمی‌دارد." /></li>
      <li><Label text="If your card can capture, it must. Choose between sets when prompted. A card that cannot capture stays on the table. The last player to capture gets all remaining cards."
        fa="اگر با کارت انتخابی بتوانید کارتی بردارید، باید این کار را بکنید. اگر چند راه دارید یکی را انتخاب کنید. در غیر این صورت کارت روی زمین می‌ماند. کارت‌های باقی‌مانده به آخرین کسی می‌رسد که کارت برداشته است." /></li>
      <li><Label text="Each captured ace or jack scores 1 point. The two of clubs scores 2, the ten of diamonds 3, and collecting at least seven clubs earns 7."
        fa="هر آس یا سرباز یک امتیاز، دو گشنیز ۲ امتیاز و ده خشت ۳ امتیاز دارد. با جمع کردن دست‌کم هفت گشنیز، ۷ امتیاز می‌گیرید." /></li>
      <li><Label text="Clearing the table earns a sur worth 5 points, except with a jack or on the very last play. The higher score after one full deck wins."
        fa="خالی کردن زمین یک سور و ۵ امتیاز دارد، مگر با سرباز یا در آخرین حرکت بازی. پس از پایان یک دستهٔ کامل، امتیاز بیشتر برنده است." /></li>
    </ol>
  );
}

const symbols = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };

function CardsText({ cards }: { cards: PlayingCard[] }) {
  const { fa } = useLanguage();
  return (
    <span className="pasur-symbols">
      <span aria-hidden="true" dir="ltr">
        {cards.map(card => <bdi key={card.id} dir="ltr">{cardRank(card.rank, fa)}{symbols[card.suit]}</bdi>)}
      </span>
      <span className="sr-only">
        <Label text={cards.map(cardName).join(', ')} fa={cards.map(persianCardName).join('، ')} />
      </span>
    </span>
  );
}

interface Move {
  card: PlayingCard;
  taken: PlayingCard[];
  sur: boolean;
}
interface Deal {
  state: State;
  yours?: Move;
  theirs?: Move;
}

function freshDeal(): Deal {
  return { state: start(shuffleDeck()) };
}

function play({ state, yours }: Deal, action: Action): Deal {
  const next = apply(state, action);
  const move = {
    card: state.hands[state.turn].find(card => card.id === action.cardId)!,
    taken: state.table.filter(card => action.take.includes(card.id)),
    sur: next.surs[state.turn] > state.surs[state.turn],
  };
  return state.turn === 0 ? { state: next, yours: move } : { state: next, yours, theirs: move };
}

function LastMove({ move, human }: { move: Move; human?: boolean }) {
  return (
    <div className="pasur-move">
      {human ? <Label text="You" fa="شما" /> : <Label text="Bot" fa="ربات" />}
      <CardsText cards={[move.card]} />
      {move.taken.length > 0
        ? <><Label text="took" fa="برداشت" /><CardsText cards={move.taken} /></>
        : <Label text="laid down" fa="روی زمین" />}
      {move.sur && <strong><Label text="Sur +5" fa="سور ۵+" /></strong>}
    </div>
  );
}

function ScoreDetails({ state }: { state: State }) {
  const { number } = useLanguage();
  const [you, bot] = state.captured.map((cards, seat) => breakdown(cards, state.surs[seat]));
  return (
    <table className="pasur-breakdown">
      <thead><tr>
        <th scope="col"><Label text="points" /></th>
        <th scope="col"><Label text="You" fa="شما" /></th>
        <th scope="col"><Label text="Bot" fa="ربات" /></th>
      </tr></thead>
      <tbody>
        <tr><th scope="row"><Label text="Aces & jacks" fa="آس و سرباز" /></th><td>{number(you.acesAndJacks)}</td><td>{number(bot.acesAndJacks)}</td></tr>
        <tr><th scope="row"><Label text="2♣" fa="دو گشنیز" /></th><td>{number(you.twoClubs)}</td><td>{number(bot.twoClubs)}</td></tr>
        <tr><th scope="row"><Label text="10♦" fa="ده خشت" /></th><td>{number(you.tenDiamonds)}</td><td>{number(bot.tenDiamonds)}</td></tr>
        <tr><th scope="row"><Label text="7+ clubs" fa="هفت گشنیز یا بیشتر" /></th><td>{number(you.majority)}</td><td>{number(bot.majority)}</td></tr>
        <tr><th scope="row"><Label text="Surs" fa="سورها" /></th><td>{number(you.sweeps)}</td><td>{number(bot.sweeps)}</td></tr>
      </tbody>
      <tfoot><tr><th scope="row"><Label text="Total" fa="مجموع" /></th><td>{number(state.scores[0])}</td><td>{number(state.scores[1])}</td></tr></tfoot>
    </table>
  );
}

interface Props {
  onLeave: () => void;
  onFinish: (scores: [number, number]) => void;
}

export function PasurTable({ onLeave, onFinish }: Props) {
  const { language, fa, number, t } = useLanguage();
  const [deal, setDeal] = useState(freshDeal);
  const { state, yours, theirs } = deal;
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const reported = useRef(false);
  const done = state.phase === 'done';
  const waiting = state.turn === 1 && !done;
  const moves = waiting ? [] : legal(state);
  const choices = moves.filter(move => move.cardId === selected);
  const targets = moves.filter(move => move.cardId === (selected || preview)).flatMap(move => move.take);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setDeal(play(deal, bot(state))), 950);
    return () => window.clearTimeout(timer);
  }, [deal, state, waiting]);

  useEffect(() => {
    if (!done || reported.current) return;
    reported.current = true;
    onFinish(state.scores);
  }, [done, state.scores, onFinish]);

  function commit(move: Action) {
    setSelected('');
    setPreview('');
    setDeal(play(deal, move));
  }

  function selectCard(cardId: string) {
    const options = moves.filter(move => move.cardId === cardId);
    if (options.length === 1) commit(options[0]);
    else setSelected(selected === cardId ? '' : cardId);
  }

  return (
    <main className="local-table pasur" lang={language} dir={fa ? 'rtl' : 'ltr'}>
      <header className="local-heading">
        <button type="button" className="secondary" onClick={onLeave}><Label text="Leave" fa="خروج" /></button>
        <h1><Label text="Pasur" fa="پاسور" /></h1>
        <LanguageToggle className="secondary" />
        <button type="button" className="secondary" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
          <Icon name="book" /><Label text="Rules" fa="قوانین" />
        </button>
      </header>
      <dialog className="rules" ref={dialog} aria-labelledby={title}>
        <header>
          <h2 id={title}><Label text="Pasur" fa="پاسور" /></h2>
          <LanguageToggle className="secondary" />
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
            <Icon name="close" /><span className="sr-only"><Label text="Close" /></span>
          </button>
        </header>
        <PasurRules />
      </dialog>

      {done ? (
        <section className="local-result" role="status">
          <h2>{state.scores[0] === state.scores[1] ? <Label text="Draw" fa="مساوی" />
            : state.scores[0] > state.scores[1] ? <Label text="You win!" fa="شما بردید!" />
              : <Label text="Bot wins" fa="ربات برنده شد" />}</h2>
          <ScoreDetails state={state} />
          <button type="button" onClick={() => { reported.current = false; setDeal(freshDeal()); }}>
            <Icon name="refresh" /><Label text="Play again" />
          </button>
        </section>
      ) : (
        <>
          <div className="local-score pasur-score">
            {[0, 1].map(seat => (
              <div className="pasur-player" key={seat} data-active={seat === state.turn}>
                <strong>{seat === 0 ? <Label text="You" fa="شما" /> : <Label text="Bot" fa="ربات" />}</strong>
                <b>{number(state.scores[seat])}</b>
                <small>{number(state.captured[seat].filter(card => card.suit === 'clubs').length)} ♣&ensp;·&ensp;
                  <LabeledValue text="Surs" fa="سور" value={state.surs[seat]} />
                </small>
              </div>
            ))}
            <div className="pasur-round"><Label text="Round" fa="دست" /><b dir="ltr">{number(6 - state.deck.length / 8)} / {number(6)}</b></div>
          </div>

          <section className="local-felt pasur-felt" aria-label={t('Table', 'زمین')}>
            <div className="pasur-backs" aria-hidden="true">{state.hands[1].map((_, i) => <span key={i} />)}</div>
            <div className="pasur-board">
              {state.table.map(card => (
                <span className="pasur-slot" key={card.id} data-highlight={targets.includes(card.id)}>
                  <Card card={card} readonly />
                </span>
              ))}
              {!state.table.length && <Label text="Table cleared" fa="زمین خالی شد" />}
            </div>
          </section>

          <p className="local-status" role="status">
            {waiting ? <Label text="Bot’s turn…" fa="نوبت ربات…" />
              : selected ? <Label text="Choose a set below your hand" fa="یک دسته از گزینه‌های زیر دستتان را انتخاب کنید" />
                : <Label text="Play a card · Make 11 to capture" fa="یک کارت بازی کنید · برای برداشتن کارت، ۱۱ بسازید" />}
          </p>

          <div className="local-hand" role="group" aria-label={t('Your hand', 'کارت‌های شما')}>
            {state.hands[0].map(card => {
              const options = moves.filter(move => move.cardId === card.id);
              return (
                <div className="pasur-option" key={card.id} data-selected={selected === card.id}
                  onMouseEnter={() => setPreview(card.id)} onMouseLeave={() => setPreview('')}
                  onFocus={() => setPreview(card.id)} onBlur={() => setPreview('')}>
                  <Card card={card} disabled={waiting} onPlay={selectCard} />
                  {!waiting && (options.length > 1 ? <Label text="Choose" fa="انتخاب" />
                    : options[0].take.length ? <Label text="Take" fa="برداشت" />
                      : <Label text="Lay" fa="بگذار" />)}
                </div>
              );
            })}
          </div>
          {selected && (
            <div className="local-actions pasur-choices">
              {choices.map(move => (
                <button type="button" key={move.take.join(',')} onClick={() => commit(move)}>
                  <Label text="Take" fa="برداشت" />
                  <CardsText cards={state.table.filter(card => move.take.includes(card.id))} />
                </button>
              ))}
              <button type="button" className="secondary" onClick={() => setSelected('')}><Label text="Cancel" fa="لغو" /></button>
            </div>
          )}
        </>
      )}
      <div className="pasur-recap" aria-live="polite">
        {yours && <LastMove move={yours} human />}
        {theirs && <LastMove move={theirs} />}
      </div>
    </main>
  );
}
