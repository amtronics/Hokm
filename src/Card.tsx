import type { Card as CardType, Suit } from '../shared/types';
import { useId } from 'react';
import { AccessibleLabel } from './Label';
import { messages } from './messages';

const suitSymbols: Record<Suit, string> = {
  clubs: '\u2663',
  diamonds: '\u2666',
  hearts: '\u2665',
  spades: '\u2660',
};

const rankLabels: Record<number, string> = {
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const rankNames: Record<number, string> = {
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

export function cardName(card: CardType): string {
  return `${rankNames[card.rank] ?? card.rank} of ${card.suit}`;
}

export function persianCardName(card: CardType): string {
  const ranks: Record<number, string> = { 11: 'سرباز', 12: 'بی‌بی', 13: 'شاه', 14: 'آس' };
  return `${ranks[card.rank] ?? card.rank} ${messages[card.suit]}`;
}

export interface CardProps {
  card: CardType;
  disabled?: boolean;
  onPlay?: (cardId: string) => void;
  readonly?: boolean;
}

export function Card({ card, disabled = false, onPlay, readonly = false }: CardProps) {
  const nameId = useId();
  const content = (
    <>
      <AccessibleLabel id={nameId} en={readonly ? cardName(card) : `Play ${cardName(card)}`} fa={readonly ? persianCardName(card) : `بازی با ${persianCardName(card)}`} />
      <span className="card-corner" aria-hidden="true"><span className="card-rank">{rankLabels[card.rank] ?? card.rank}</span><span>{suitSymbols[card.suit]}</span></span>
      <span aria-hidden="true" className="card-suit">{suitSymbols[card.suit]}</span>
      <span className="card-corner card-corner--bottom" aria-hidden="true"><span className="card-rank">{rankLabels[card.rank] ?? card.rank}</span><span>{suitSymbols[card.suit]}</span></span>
    </>
  );

  if (readonly) {
    return <span role="img" className={`card card--readonly card--${card.suit}`} aria-labelledby={nameId}>{content}</span>;
  }

  return (
    <button
      type="button"
      className={`card card--${card.suit}`}
      aria-labelledby={nameId}
      data-card-id={card.id}
      disabled={disabled}
      onClick={() => onPlay?.(card.id)}
    >
      {content}
    </button>
  );
}
