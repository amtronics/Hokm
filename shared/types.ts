export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export type Suit = typeof SUITS[number];
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;
export type RoomVisibility = 'public' | 'private';
export interface PublicTableSummary {
  code: string;
  hostName: string | null;
  occupiedSeats: number;
  reconnectingSeats: number;
}
export interface Card { id: string; suit: Suit; rank: number }
export interface PlayedCard { seat: Seat; card: Card }
export type GamePhase = 'trump' | 'playing' | 'handEnd' | 'matchEnd';
export interface GameState {
  phase: GamePhase; hands: Card[][]; deck: Card[]; hakem: Seat; turn: Seat;
  /** Accepted public plays in chronological order, including the current trick. */
  playedCards: PlayedCard[];
  trump: Suit | null; trick: PlayedCard[]; lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  tricks: [number, number]; scores: [number, number]; handNumber: number;
  handWinner: Team | null; handPoints: number; winner: Team | null;
}
export interface PlayerView {
  /** Present only for a bot that inherited a departed human seat. */
  replacedPlayerName?: string;
  id: string; name: string; seat: Seat; kind: 'human' | 'bot'; connected: boolean; ready: boolean; cardCount: number;
}
export interface GameView extends Omit<GameState, 'hands' | 'deck'> { hand: Card[]; legalCardIds: string[] }
export interface RoomView {
  code: string; visibility: RoomVisibility; revision: number; selfId: string; selfSeat: Seat; hostId: string;
  players: PlayerView[]; game: GameView | null; pausedUntil: number | null; playPaused: boolean; endedReason: string | null;
}

/** A bot receives one private hand, legal moves and public game state only. */
export interface BotView { selfSeat: Seat; game: GameView }
