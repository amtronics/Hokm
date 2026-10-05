import type { Card as CardType, Suit } from '../shared/types';
import { Card } from './Card';
import { Label } from './Label';

const handSuitOrder: Record<Suit, number> = { clubs: 0, diamonds: 1, spades: 2, hearts: 3 };

export interface HandProps {
  cards: CardType[];
  legalCardIds: string[];
  canPlay: boolean;
  pending: boolean;
  onPlay: (cardId: string) => void;
}

export function Hand({ cards, legalCardIds, canPlay, pending, onPlay }: HandProps) {
  const legal = new Set(legalCardIds);
  const sortedCards = [...cards].sort(
    (a, b) => handSuitOrder[a.suit] - handSuitOrder[b.suit] || b.rank - a.rank,
  );

  return (
    <section className="hand" aria-labelledby="your-hand-title">
      <div className="hand-heading">
        <h2 id="your-hand-title"><Label text="Your hand" /></h2>
        <span className="hand-count">{cards.length}</span>
        <p className="hint"><Label text={canPlay && !pending ? 'Choose a highlighted card to play.' : cards.length ? 'Your cards are private.' : 'Waiting for the deal.'} /></p>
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
