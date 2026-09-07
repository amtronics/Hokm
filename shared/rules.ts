import { SUITS, type Card, type GameState, type PlayedCard, type Seat, type Suit, type Team } from './types';
export function createDeck(): Card[] {
 return SUITS.flatMap(suit => Array.from({ length: 13 }, (_, i) => ({ id: suit + '-' + (i + 2), suit, rank: i + 2 })));
}
const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
const teamOf = (seat: Seat): Team => (seat % 2) as Team;
function assertDeck(deck: Card[]) {
 const expected = new Set(createDeck().map(c => c.id));
 if (deck.length !== 52 || new Set(deck.map(c => c.id)).size !== 52 || deck.some(c => !expected.has(c.id) || c.id !== c.suit + '-' + c.rank)) throw new Error('A complete, unique 52-card deck is required.');
}
export function newGame(deck: Card[], hakem: Seat): GameState {
 assertDeck(deck);
 if (![0,1,2,3].includes(hakem)) throw new Error('Invalid Hakem.');
 const hands: Card[][] = [[],[],[],[]];
 hands[hakem] = deck.slice(0, 5).map(c => ({ ...c }));
 return { phase: 'trump', hands, deck: deck.slice(5).map(c => ({ ...c })), hakem, turn: hakem, trump: null,
  playedCards: [], trick: [], lastTrick: null, tricks: [0,0], scores: [0,0], handNumber: 1, handWinner: null, handPoints: 0, winner: null };
}
export function chooseTrump(state: GameState, seat: Seat, suit: Suit): GameState {
 if (state.phase !== 'trump' || seat !== state.hakem) throw new Error('Only Hakem may choose trump at the start of a hand.');
 if (!SUITS.includes(suit)) throw new Error('Invalid trump suit.');
 const result = structuredClone(state);
 let offset = 0;
 const deal = (target: Seat, count: number) => { result.hands[target].push(...result.deck.slice(offset, offset + count)); offset += count; };
 for (let i=1; i<4; i++) deal(((seat+i)%4) as Seat, 5);
 for (let round=0; round<2; round++) for (let i=0;i<4;i++) deal(((seat+i)%4) as Seat, 4);
 result.deck = []; result.trump = suit; result.phase = 'playing';
 return result;
}
export function legalCards(state: GameState, seat: Seat): Card[] {
 if (state.phase !== 'playing' || state.turn !== seat) return [];
 const hand = state.hands[seat];
 const led = state.trick[0]?.card.suit;
 const following = hand.filter(c => c.suit === led);
 return following.length ? following : hand;
}
export function playCard(state: GameState, seat: Seat, id: string): GameState {
 if (state.phase !== 'playing') throw new Error('This hand is not accepting cards.');
 if (state.turn !== seat) throw new Error('It is not your turn.');
 const card = state.hands[seat].find(c => c.id === id);
 if (!card) throw new Error('That card is not in your hand.');
 if (!legalCards(state,seat).some(c => c.id === id)) throw new Error('You must follow the led suit.');
 const result = structuredClone(state);
 result.hands[seat] = result.hands[seat].filter(c => c.id !== id);
 result.trick.push({seat,card:{...card}});
 result.playedCards.push({seat,card:{...card}});
 result.turn = nextSeat(seat);
 if (result.trick.length < 4) return result;
 const best = winningPlay(result.trick,result.trump)!;
 const winner = teamOf(best.seat);
 result.tricks[winner]++;
 result.lastTrick = { plays: result.trick, winner: best.seat };
 result.trick = []; result.turn = best.seat;
 if (result.tricks[winner] === 7) {
  const swept = result.tricks[(1-winner) as Team] === 0;
  result.handPoints = swept ? (winner === teamOf(result.hakem) ? 2 : 3) : 1;
  result.handWinner = winner; result.scores[winner] += result.handPoints;
  result.phase = result.scores[winner] >= 7 ? 'matchEnd' : 'handEnd';
  if (result.phase === 'matchEnd') result.winner = winner;
 }
 return result;
}
export function nextHand(state: GameState, deck: Card[]): GameState {
 if (state.phase !== 'handEnd' || state.handWinner === null) throw new Error('The current hand must finish first.');
 const hakem = teamOf(state.hakem) === state.handWinner ? state.hakem : nextSeat(state.hakem);
 const result = newGame(deck,hakem);
 result.scores = [...state.scores]; result.handNumber = state.handNumber + 1;
 return result;
}

/** The same trick comparison is used by the rules and bot tactics. */
export function winningPlay(plays: readonly PlayedCard[], trump: Suit | null): PlayedCard | null {
 let best=plays[0];
 if(!best) return null;
 for(const play of plays.slice(1)) {
  if((play.card.suit===best.card.suit && play.card.rank>best.card.rank) ||
     (play.card.suit===trump && best.card.suit!==trump)) best=play;
 }
 return best;
}
