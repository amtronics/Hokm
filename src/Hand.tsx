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
      <h2 id="your-hand-title">Your hand</h2>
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
