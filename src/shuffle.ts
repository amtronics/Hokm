import { createDeck } from '../shared/rules';

/** Fresh deck for the free, local tables. Online Hokm shuffles on the server. */
export function shuffleDeck() {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const at = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[at]] = [deck[at], deck[i]];
  }
  return deck;
}
