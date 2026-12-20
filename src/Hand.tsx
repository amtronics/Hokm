import type { Card as CardType, Suit } from '../shared/types';
import { Card } from './Card';
import { Label } from './Label';
import { messages } from './messages';

const handSuitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };

export interface HandProps {
  cards: CardType[];
  ledSuit?: Suit;
  legalCardIds: string[];
  canPlay: boolean;
  pending: boolean;
  onPlay: (cardId: string) => void;
}

export function Hand({ cards, ledSuit, legalCardIds, canPlay, pending, onPlay }: HandProps) {
  const legal = new Set(legalCardIds);
  const sortedCards = [...cards].sort(
    (a, b) => handSuitOrder[a.suit] - handSuitOrder[b.suit] || b.rank - a.rank,
  );

  const mustFollow = ledSuit && cards.some(card => card.suit === ledSuit);

  return (
    <section className="hand" aria-labelledby="your-hand-title">
      <div className="hand-heading">
        <h2 id="your-hand-title"><Label text="Your hand" /></h2>
        <span className="hand-count">{cards.length}</span>
        <p className="hint">
          {canPlay && !pending
            ? mustFollow
              ? <Label text={`Follow ${ledSuit}.`} fa={`خال ${messages[ledSuit]} را بازی کنید.`} />
              : <Label text="Play any card." />
            : <Label text={cards.length ? 'Your cards are private.' : 'Waiting for the deal.'} />}
        </p>
      </div>
      <div className="card-grid">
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
