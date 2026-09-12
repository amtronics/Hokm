import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Card as CardType, PublicTableSummary, RoomView } from '../shared/types';
import { App, ConnectionStatus, inviteCodeFromSearch } from '../src/App';
import { Card } from '../src/Card';
import { Hand } from '../src/Hand';
import { Lobby } from '../src/Lobby';
import { PlayerSeat } from '../src/PlayerSeat';
import { filterPublicTables, PublicTables } from '../src/PublicTables';
import { Table } from '../src/Table';

const aceOfSpades: CardType = { id: 'spades-14', suit: 'spades', rank: 14 };

const room = (overrides: Partial<RoomView> = {}): RoomView => ({
  code: 'ABC234',
  visibility: 'private',
  revision: 4,
  selfId: 'player-1',
  selfSeat: 0,
  hostId: 'player-1',
  players: [
    { id: 'player-1', name: 'Amin', seat: 0, kind: 'human', connected: true, ready: true, cardCount: 13 },
    { id: 'player-2', name: 'Bea', seat: 1, kind: 'human', connected: true, ready: true, cardCount: 13 },
    { id: 'player-3', name: 'Cy', seat: 2, kind: 'human', connected: true, ready: true, cardCount: 13 },
    { id: 'player-4', name: 'Dee', seat: 3, kind: 'human', connected: true, ready: true, cardCount: 13 },
  ],
  playPaused: false,
  game: null,
  pausedUntil: null,
  endedReason: null,
  ...overrides,
});

describe('Card', () => {
  it('renders a text card with an accessible play label and test id', () => {
    const html = renderToStaticMarkup(createElement(Card, { card: aceOfSpades, disabled: false, onPlay: () => undefined }));

    expect(html).toContain('data-card-id="spades-14"');
    expect(html).toContain('aria-label="Play Ace of spades"');
    expect(html).toContain('A');
    expect(html).toContain(String.fromCodePoint(0x2660));
    expect(html).not.toContain('<img');
  });
});

describe('App', () => {
  it('renders accessible create and join controls on the home screen', () => {
    const html = renderToStaticMarkup(createElement(App));
    const entryStart = html.indexOf('<div class="entry-forms">');
    const publicTablesStart = html.indexOf('<section class="public-tables"');
    const entryMarkup = html.slice(entryStart, publicTablesStart);

    expect(html).toContain('Public');
    expect(html).toContain('Private');
    expect(html).toContain('Available public tables');
    expect(html).toContain('Browse public tables, create a room, or join friends with a code or invite link.');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="code"');
    expect(html).toContain('>Create room</button>');
    expect(html).toContain('>Join room</button>');
    expect(html).toContain('aria-live="polite"');
    expect(entryMarkup.lastIndexOf('class="status-region"')).toBeGreaterThan(entryMarkup.lastIndexOf('>Join room</button>'));
  });

  it('offers an explicit retry when connection or resume is stuck', () => {
    const html = renderToStaticMarkup(createElement(ConnectionStatus, {
      error: 'Could not restore the room.',
      notice: null,
      connection: 'disconnected',
      onRetry: () => undefined,
    }));

    expect(html).toContain('>Retry connection</button>');
    expect(html).toContain('Game actions are disabled while reconnecting.');
  });

  it('parses only valid six-character invite codes', () => {
    expect(inviteCodeFromSearch('?room=abc234')).toBe('ABC234');
    expect(inviteCodeFromSearch('?room=ABC10Z')).toBe('');
    expect(inviteCodeFromSearch('?other=ABC234')).toBe('');
  });
});

describe('PublicTables', () => {
  const callbacks = {
    onJoin: () => undefined,
    onRefresh: () => undefined,
  };

  it('renders available, reconnecting, empty and failed public-table states', () => {
    const available = renderToStaticMarkup(createElement(PublicTables, {
      tables: [{ code: 'ABC234', hostName: 'Amin', occupiedSeats: 2, reconnectingSeats: 1 }],
      loading: false, error: null, disabled: false,
      ...callbacks,
    }));
    expect(available).toContain('Amin');
    expect(available).toContain('2 of 4 seats');
    expect(available).toContain('1 reconnecting');
    expect(available).toContain('aria-label="Join public table ABC234 hosted by Amin"');

    const empty = renderToStaticMarkup(createElement(PublicTables, {
      tables: [], loading: false, error: null, disabled: false,
      ...callbacks,
    }));
    expect(empty).toContain('No public tables are waiting');
    expect(empty).not.toContain('>Create a public table</button>');

    const failed = renderToStaticMarkup(createElement(PublicTables, {
      tables: [], loading: false, error: 'Could not load public tables. Try again.', disabled: false,
      ...callbacks,
    }));
    expect(failed).toContain('>Try again</button>');
  });

  it('renders only the first 20 matching tables initially and offers more', () => {
    const tables: PublicTableSummary[] = Array.from({ length: 21 }, (_, index) => ({
      code: `ABC${String(index).padStart(3, '0')}`,
      hostName: `Host ${index + 1}`,
      occupiedSeats: 1,
      reconnectingSeats: 0,
    }));

    const html = renderToStaticMarkup(createElement(PublicTables, {
      tables, loading: false, error: null, disabled: false,
      ...callbacks,
    }));

    expect(html.match(/aria-label="Join public table/g)).toHaveLength(20);
    expect(html).toContain('Host 20');
    expect(html).not.toContain('Host 21');
    expect(html).toContain('Showing 20 of 21 matching tables');
    expect(html).toContain('>Show more</button>');
  });

  it('filters tables by host name or room code without case sensitivity', () => {
    const tables: PublicTableSummary[] = [
      { code: 'ABC234', hostName: 'Amin', occupiedSeats: 3, reconnectingSeats: 0 },
      { code: 'XYZ567', hostName: 'Bea', occupiedSeats: 2, reconnectingSeats: 0 },
      { code: 'QRS789', hostName: null, occupiedSeats: 1, reconnectingSeats: 1 },
    ];

    expect(filterPublicTables(tables, ' AMI ')).toEqual([tables[0]]);
    expect(filterPublicTables(tables, 'xyz')).toEqual([tables[1]]);
    expect(filterPublicTables(tables, 'missing')).toEqual([]);
  });
});

describe('Hand', () => {
  it('renders suits in clubs, diamonds, spades, hearts order with descending ranks without changing the input', () => {
    const cards: CardType[] = [
      { id: 'hearts-14', suit: 'hearts', rank: 14 },
      { id: 'clubs-2', suit: 'clubs', rank: 2 },
      { id: 'spades-10', suit: 'spades', rank: 10 },
      { id: 'diamonds-3', suit: 'diamonds', rank: 3 },
      { id: 'clubs-12', suit: 'clubs', rank: 12 },
      { id: 'clubs-14', suit: 'clubs', rank: 14 },
      { id: 'hearts-2', suit: 'hearts', rank: 2 },
      { id: 'clubs-10', suit: 'clubs', rank: 10 },
      { id: 'diamonds-13', suit: 'diamonds', rank: 13 },
      { id: 'clubs-11', suit: 'clubs', rank: 11 },
      { id: 'spades-14', suit: 'spades', rank: 14 },
      { id: 'clubs-13', suit: 'clubs', rank: 13 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 },
    ];
    const original = cards.map(card => ({ ...card }));
    const html = renderToStaticMarkup(createElement(Hand, {
      cards, legalCardIds: ['spades-14'], canPlay: true, pending: false,
      onPlay: () => undefined,
    }));

    expect(cards).toEqual(original);
    expect([...html.matchAll(/data-card-id="([^"]+)"/g)].map(match => match[1])).toEqual([
      'clubs-14', 'clubs-13', 'clubs-12', 'clubs-11', 'clubs-10', 'clubs-9', 'clubs-2',
      'diamonds-13', 'diamonds-3', 'spades-14', 'spades-10', 'hearts-14', 'hearts-2',
    ]);
  });

  it('enables only legal cards when it is the player turn', () => {
    const html = renderToStaticMarkup(createElement(Hand, {
      cards: [aceOfSpades, { id: 'hearts-13', suit: 'hearts', rank: 13 }],
      legalCardIds: ['spades-14'],
      canPlay: true,
      pending: false,
      onPlay: () => undefined,
    }));

    expect(html).toMatch(/data-card-id="spades-14"(?![^>]*disabled)/);
    expect(html).toMatch(/data-card-id="hearts-13"[^>]*disabled/);
  });
});

describe('Lobby', () => {
  it('uses the game-table presentation for bilingual seat selection', () => {
    const html = renderToStaticMarkup(createElement(Lobby, {
      state: room(),
      pending: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
      onCopyCode: () => undefined,
      onCopyInviteLink: () => undefined,
    }));
    const text = html.replace(/<[^>]+>/g, '');

    expect(text).toContain('Choose a seat انتخاب صندلی');
    expect(text).toContain('Partner یار شما');
    expect(text).toContain('Select an occupied seat to swap with that player.');
    expect(text).toContain('برای جابه‌جایی با آن بازیکن، یک صندلی اشغال‌شده را انتخاب کنید.');
    expect(text).not.toContain('Teammates sit opposite');
    expect(text).not.toContain('Everyone must ready again');
    expect(html).toContain('class="felt-table lobby-table"');
    expect(html).toMatch(/class="[^"]*player--bottom[^"]*team--blue[^"]*"/);
    expect(html).toMatch(/class="[^"]*player-avatar[^"]*"/);
    expect(html).toContain('aria-label="Swap seats with Bea"');
  });

  it('allows a ready host to start only when four connected players are ready', () => {
    const html = renderToStaticMarkup(createElement(Lobby, {
      state: room(),
      pending: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
      onCopyCode: () => undefined,
      onCopyInviteLink: () => undefined,
    }));

    expect(html).toContain('Room ABC234');
    expect(html).toContain('Private room');
    expect(html).toContain('>Copy code</button>');
    expect(html).toContain('>Copy invite link</button>');
    expect(html).toMatch(/>Start game<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Start game<\/button>/);
    expect(html).toContain('Seat 1');
    expect(html).toContain('Blue team, seat 1');
    expect(html).toContain('Orange team, seat 2');
    expect(html).toMatch(/class="player player--bottom team--blue lobby-seat lobby-seat--self"/);
    expect(html).toMatch(/class="player player--right team--orange lobby-seat"/);
    expect(html).toContain('aria-label="Swap seats with Bea"');
  });

  it('keeps start disabled until every seat has a connected ready player', () => {
    const waiting = room({ players: room().players.slice(0, 3) });
    const html = renderToStaticMarkup(createElement(Lobby, {
      state: waiting,
      pending: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
      onCopyCode: () => undefined,
      onCopyInviteLink: () => undefined,
    }));

    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start game<\/button>/);
  });

  it('identifies a public lobby while retaining both share controls', () => {
    const html = renderToStaticMarkup(createElement(Lobby, {
      state: room({ visibility: 'public' }),
      pending: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
      onCopyCode: () => undefined,
      onCopyInviteLink: () => undefined,
    }));

    expect(html).toContain('Public table');
    expect(html).toContain('>Copy code</button>');
    expect(html).toContain('>Copy invite link</button>');
  });
});

describe('Table', () => {
  it('shows trump choices only as enabled controls for the Hakem', () => {
    const state = room({
      game: {
        phase: 'trump',
        hand: [aceOfSpades],
        legalCardIds: [],
        hakem: 0,
        turn: 0,
        trump: null,
        playedCards: [],
        trick: [],
        lastTrick: null,
        tricks: [0, 0],
        scores: [0, 0],
        handNumber: 1,
        handWinner: null,
        handPoints: 0,
        winner: null,
      },
    });

    const html = renderToStaticMarkup(createElement(Table, {
      state,
      pending: false,
      disconnected: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
    }));

    expect(html).toContain('Choose trump');
    expect(html).toMatch(/aria-label="Choose spades as trump"/);
    expect(html).toContain('aria-label="Orange team, 0 tricks"');
    expect(html).not.toContain('hearts-13');
    expect(html).toContain('aria-label="Players and current trick"');
  });

  it('disables trump controls for a player who is not the Hakem', () => {
    const state = room({
      selfId: 'player-2',
      selfSeat: 1,
      game: {
        phase: 'trump', hand: [aceOfSpades], legalCardIds: [], hakem: 0, turn: 0, trump: null,
        playedCards: [], trick: [], lastTrick: null, tricks: [0, 0], scores: [0, 0], handNumber: 1,
        handWinner: null, handPoints: 0, winner: null,
      },
    });

    const html = renderToStaticMarkup(createElement(Table, {
      state,
      pending: false,
      disconnected: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
    }));

    expect(html).toMatch(/aria-label="Choose spades as trump"[^>]*disabled/);
  });
});

describe('graphical table', () => {
  const playing = (): RoomView => room({ game: {
    phase: 'playing', hand: [aceOfSpades], legalCardIds: ['spades-14'], hakem: 0, turn: 0, trump: 'spades',
    playedCards: [], trick: [{ seat: 1, card: { id: 'hearts-13', suit: 'hearts', rank: 13 } }],
    lastTrick: null, tricks: [2, 1], scores: [3, 4], handNumber: 2, handWinner: null, handPoints: 0, winner: null,
  } });
  const render = (state: RoomView, pending = false, disconnected = false) => renderToStaticMarkup(createElement(Table, {
    state, pending, disconnected, onCommand: () => undefined, onLeave: () => undefined,
  }));

  it('anchors a public play beside the correct opponent and identifies both teams by colour', () => {
    const html = render(playing());
    expect(html).toMatch(/class="played-card played-card--right"[^>]*data-seat="1"/);
    expect(html.replace(/<[^>]+>/g, '')).toContain('Blue · Your team');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Orange · Opponents');
    expect(html).toMatch(/class="team-score team--blue"/);
    expect(html).toMatch(/class="team-score team--orange"/);
    expect(html).toMatch(/class="player player--bottom team--blue player--turn"/);
    expect(html).toMatch(/class="player player--right team--orange"/);
    expect(html).toContain('class="team-dot" aria-hidden="true"');
    expect(html).toContain('Your turn');
    expect(html).toContain('aria-label="Orange team, 1 trick"');
  });

  it('replaces player card counts with bilingual team trick counts on both teammates', () => {
    const html = render(playing());
    const player = (seat: number) => html.match(new RegExp(`<div class="player [^>]+" data-seat="${seat}">[\\s\\S]*?<\\/div>`))?.[0] ?? '';

    for (const seat of [0, 2]) {
      expect(player(seat)).toContain('aria-label="Blue team, 2 tricks"');
      expect(player(seat)).toContain('Tricks · <bdi class="persian" lang="fa" dir="rtl">دست</bdi>');
      expect(player(seat)).not.toContain(' cards');
      expect(player(seat)).not.toContain('card-back');
    }
    for (const seat of [1, 3]) {
      expect(player(seat)).toContain('aria-label="Orange team, 1 trick"');
      expect(player(seat)).toContain('Tricks · <bdi class="persian" lang="fa" dir="rtl">دست</bdi>');
      expect(player(seat)).not.toContain(' cards');
      expect(player(seat)).not.toContain('card-back');
    }

    const scoreboard = html.match(/<section class="scoreboard"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(scoreboard).not.toContain('tricks');
    expect(scoreboard).not.toContain('/ 7');
  });

  it('shows team colours in the previous trick without seat numbers on player cards', () => {
    const state = playing();
    state.game = {
      ...state.game!,
      lastTrick: {
        winner: 0,
        plays: [
          { seat: 0, card: { id: 'clubs-10', suit: 'clubs', rank: 10 } },
          { seat: 1, card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 } },
        ],
      },
    };

    const html = render(state);
    const previousTrick = html.match(/<section class="previous-trick"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(previousTrick).toMatch(/class="played-card team--blue"[^>]*data-seat="0"[\s\S]*?class="team-dot"[^>]*>[\s\S]*?Amin/);
    expect(previousTrick).toMatch(/class="played-card team--orange"[^>]*data-seat="1"[\s\S]*?class="team-dot"[^>]*>[\s\S]*?Bea/);
    expect(html).not.toContain('Blue · Seat 1');
    expect(html).not.toContain('Orange · Seat 2');
  });

  it('keeps all four cards in the centre while the completed trick is resolving', () => {
    const state = playing();
    state.playPaused = true;
    state.game = {
      ...state.game!,
      trick: [],
      turn: 2,
      lastTrick: {
        winner: 2,
        plays: [
          { seat: 0, card: { id: 'hearts-10', suit: 'hearts', rank: 10 } },
          { seat: 1, card: { id: 'hearts-11', suit: 'hearts', rank: 11 } },
          { seat: 2, card: { id: 'hearts-14', suit: 'hearts', rank: 14 } },
          { seat: 3, card: { id: 'hearts-12', suit: 'hearts', rank: 12 } },
        ],
      },
    };

    const html = render(state);
    const currentTrick = html.match(/<section class="current-trick"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(currentTrick).toContain('aria-label="10 of hearts"');
    expect(currentTrick).toContain('aria-label="Jack of hearts"');
    expect(currentTrick).toContain('aria-label="Ace of hearts"');
    expect(currentTrick).toContain('aria-label="Queen of hearts"');
    expect(html).toContain('Resolving trick');
    expect(html).not.toContain('player--turn');
  });

  it.each(['pending', 'disconnected', 'paused'] as const)('blocks card play while %s', (reason) => {
    const state = playing();
    if (reason === 'paused') state.pausedUntil = Date.now() + 120000;
    const html = render(state, reason === 'pending', reason === 'disconnected');
    expect(html).toMatch(/data-card-id="spades-14"[^>]*disabled/);
    expect(html).not.toContain('Your turn');
  });

  it('explains a takeover while preserving a remaining reconnect pause', () => {
    const state = playing();
    state.players[1] = { ...state.players[1], kind: 'bot', replacedPlayerName: 'Departed friend' };
    state.pausedUntil = Date.now() + 120000;
    const html = render(state);
    expect(html).toContain('Replaced Departed friend');
    expect(html).toContain('A bot takes over each missing seat when its reconnect window expires');
    expect(html).toMatch(/data-card-id="spades-14"[^>]*disabled/);
  });

  it('does not mark a player as taking a turn after the hand ends', () => {
    const state = playing();
    state.game = { ...state.game!, phase: 'handEnd', handWinner: 0, handPoints: 1 };
    expect(render(state)).not.toContain('player--turn');
  });

  it('names the winning colour at hand and match end', () => {
    const handEnd = playing();
    handEnd.game = { ...handEnd.game!, phase: 'handEnd', handWinner: 1, handPoints: 2 };
    expect(render(handEnd)).toContain('Orange won 2 points.');

    const matchEnd = playing();
    matchEnd.game = { ...matchEnd.game!, phase: 'matchEnd', winner: 0 };
    expect(render(matchEnd)).toContain('Blue wins the match');
  });
});

describe('PlayerSeat team treatment', () => {
  it('uses the avatar ring for an opponent team without a visible colour label', () => {
    const html = renderToStaticMarkup(createElement(PlayerSeat, {
      player: room().players[1], selfSeat: 0, hakem: 0, isTurn: false, teamTricks: 1,
    }));

    expect(html).toContain('class="player player--right team--orange"');
    expect(html).toContain('<span class="sr-only">Orange team</span>');
    expect(html).not.toContain('class="player-team"');
    expect(html).not.toContain('class="team-dot"');
  });

  it('keeps the partner relationship visible without spelling out the team colour', () => {
    const html = renderToStaticMarkup(createElement(PlayerSeat, {
      player: room().players[2], selfSeat: 0, hakem: 0, isTurn: false, teamTricks: 2,
    }));

    expect(html).toContain('<span class="sr-only">Blue team</span>');
    expect(html).toMatch(/class="player-team"[^]*?Partner/);
    expect(html).not.toContain('class="team-dot"');
  });
});

it('offers a ready host start-with-bots but blocks it for missing human readiness', () => {
 const render=(state:RoomView)=>renderToStaticMarkup(createElement(Lobby,{state,pending:false,onCommand:()=>undefined,onLeave:()=>undefined,onCopyCode:()=>undefined,onCopyInviteLink:()=>undefined}));
 const state=room({players:room().players.slice(0,2)});
 expect(render(state)).toMatch(/<button(?![^>]*disabled)[^>]*>Start with bots<\/button>/);
 state.players[1]={...state.players[1],ready:false};
 expect(render(state)).toMatch(/<button[^>]*disabled[^>]*>Start with bots<\/button>/);
 state.players[1]={...state.players[1],ready:true,connected:false};
 expect(render(state)).toMatch(/<button[^>]*disabled[^>]*>Start with bots<\/button>/);
 state.selfId='player-2';state.selfSeat=1;
 expect(render(state)).not.toContain('Start with bots');
});
