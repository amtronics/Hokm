import type { KeyboardEvent } from 'react';
import type { Card as CardType, Suit } from '../shared/types';
import { Card } from './Card';
import { Label } from './Label';
import { messages } from './messages';
import { useLanguage } from './Language';

const handSuitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };

function navigateHand(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { key, currentTarget, target } = event;
  if (!(target instanceof HTMLButtonElement) || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;

  // Follow the rendered suit order and skip every card the server has disabled.
  const playable = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>('button[data-card-id]:enabled'));
  const index = playable.indexOf(target);
  if (index < 0) return;
  event.preventDefault();
  const next = key === 'Home' ? 0 : key === 'End' ? playable.length - 1 : index + (key === 'ArrowLeft' ? -1 : 1);
  playable[next]?.focus();
}

export interface HandProps {
  cards: CardType[];
  ledSuit?: Suit;
  legalCardIds: string[];
  canPlay: boolean;
  pending: boolean;
  onPlay: (cardId: string) => void;
}

export function Hand({ cards, ledSuit, legalCardIds, canPlay, pending, onPlay }: HandProps) {
  const { number } = useLanguage();
  const legal = new Set(legalCardIds);
  const sortedCards = [...cards].sort(
    (a, b) => handSuitOrder[a.suit] - handSuitOrder[b.suit] || b.rank - a.rank,
  );

  const mustFollow = ledSuit && cards.some(card => card.suit === ledSuit);

  return (
    <section className="hand" aria-labelledby="your-hand-title">
      <div className="hand-heading">
        <h2 id="your-hand-title"><Label text="Your hand" /></h2>
        <span className="hand-count">{number(cards.length)}</span>
        <p className="hint">
          {canPlay && !pending
            ? mustFollow
              ? <Label text={`Follow ${ledSuit}.`} fa={`خال ${messages[ledSuit]} را بازی کنید.`} />
              : <Label text="Play any card." />
            : <Label text={cards.length ? 'Your cards are private.' : 'Waiting for the deal.'} />}
        </p>
      </div>
      <div className="card-grid" dir="ltr" onKeyDown={navigateHand}>
        {sortedCards.map((card) => (
          <Card
            key={card.id}
            card={card}
            disabled={!canPlay || pending || !legal.has(card.id)}
            onPlay={onPlay}
          />
        ))}
      </div>
    </section>
  );
}
