import type { Card as CardType } from '../shared/types';
import { Card } from './Card';

export interface HandProps {
  cards: CardType[];
  legalCardIds: string[];
  canPlay: boolean;
  pending: boolean;
  onPlay: (cardId: string) => void;
}

export function Hand({ cards, legalCardIds, canPlay, pending, onPlay }: HandProps) {
  const legal = new Set(legalCardIds);

  return (
    <section className="hand" aria-labelledby="your-hand-title">
      <div className="hand-heading">
        <h2 id="your-hand-title">Your hand <span className="hand-count">{cards.length}</span></h2>
        <p className="hint">{canPlay && !pending ? 'Choose a highlighted card to play.' : cards.length ? 'Your cards are private.' : 'Waiting for the deal.'}</p>
      </div>
      <div className="card-grid">
        {cards.map((card) => (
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
