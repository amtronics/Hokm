import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Card as CardType, PublicTableSummary, RoomView } from '../shared/types';
import { App, ConnectionStatus, inviteCodeFromSearch } from '../src/App';
import { Card } from '../src/Card';
import { Hand } from '../src/Hand';
import { LanguageProvider } from '../src/Language';
import { Lobby } from '../src/Lobby';
import { PlayerSeat } from '../src/PlayerSeat';
import { filterPublicTables, PublicTables } from '../src/PublicTables';
import { Table } from '../src/Table';

function persian(child: ReactElement) {
  return renderToStaticMarkup(createElement(LanguageProvider, { initialLanguage: 'fa' }, child));
}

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
    expect(html).toContain('>Play Ace of spades</bdi>');
    expect(html).not.toContain('بازی با آس پیک');
    expect(html).toContain('A');
    expect(html).toContain(String.fromCodePoint(0x2660));
    expect(html).not.toContain('<img');
  });
});

describe('App', () => {
  it('renders accessible create and join controls on the home screen', () => {
    const html = renderToStaticMarkup(createElement(App, { initialGame: 'hokm' }));
    const entryStart = html.indexOf('<div class="entry-forms">');
    const publicTablesStart = html.indexOf('<section class="public-tables"');
    const entryMarkup = html.slice(entryStart, publicTablesStart);

    expect(html).toContain('Public');
    expect(html).toContain('Private');
    expect(html).toContain('Available public tables');
    expect(html).toContain('Browse public tables, create a room, or join friends with a code or invite link.');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="code"');
    expect(html).toContain('>Create room</bdi>');
    expect(html).toContain('>Join room</bdi>');
    expect(html).toContain('aria-live="polite"');
    expect(entryMarkup.lastIndexOf('class="status-region"')).toBeGreaterThan(entryMarkup.lastIndexOf('>Join room</bdi>'));
  });

  it('offers an explicit retry when connection or resume is stuck', () => {
    const html = renderToStaticMarkup(createElement(ConnectionStatus, {
      error: 'Could not restore the room.',
      notice: null,
      connection: 'disconnected',
      onRetry: () => undefined,
    }));

    expect(html).toContain('>Retry connection</bdi>');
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
    const table = createElement(PublicTables, {
      tables: [{ code: 'ABC234', hostName: 'Amin', occupiedSeats: 2, reconnectingSeats: 1 }],
      loading: false, error: null, disabled: false,
      ...callbacks,
    });
    const available = renderToStaticMarkup(table);
    expect(available).toContain('Amin');
    expect(available.match(/data-occupied="true"/g)).toHaveLength(2);
    expect(available.match(/data-occupied="false"/g)).toHaveLength(2);
    expect(available).toContain('>Seats taken</bdi>');
    expect(available).toContain('>2 / 4</bdi>');
    expect(available).toContain('>Reconnecting</bdi>');
    expect(available).toContain('>1</bdi>');
    expect(available).toContain('>Join public table ABC234 hosted by ⁨Amin⁩</bdi>');
    expect(available).not.toContain('ورود به میز عمومی');
    const fa = persian(table);
    expect(fa).toContain('>ورود به میز عمومی ⁨ABC234⁩، میزبان: ⁨Amin⁩</bdi>');
    expect(fa).toContain('>۲ / ۴</bdi>');
    expect(fa).toContain('>۱</bdi>');
    expect(fa).not.toContain('Join public table');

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
    expect(failed).toContain('>Try again</bdi>');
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

    expect(html.match(/>Join public table/g)).toHaveLength(20);
    expect(html).toContain('Host 20');
    expect(html).not.toContain('Host 21');
    expect(html).toContain('>Tables shown</bdi>');
    expect(html).toContain('>20 / 21</bdi>');
    expect(html).toContain('>Show more</bdi>');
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
  it('localizes seat selection without changing the table layout', () => {
    const lobby = createElement(Lobby, {
      state: room(),
      pending: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
      onCopyCode: () => undefined,
      onCopyInviteLink: () => undefined,
    });
    const html = renderToStaticMarkup(lobby);
    const text = html.replace(/<[^>]+>/g, '');
    const fa = persian(lobby);
    expect(text).toContain('Choose a seat');
    expect(text).toContain('Partner');
    expect(text).not.toContain('انتخاب صندلی');
    expect(fa).toContain('انتخاب صندلی');
    expect(fa).toContain('یار شما');
    expect(fa).toContain('جابه‌جایی صندلی با ⁨Bea⁩');
    expect(fa).toContain('تیم آبی، صندلی ۱');
    expect(fa).toContain('>ABC234</bdi>');
    expect(fa).not.toContain('Swap seats');
    expect(fa).toMatch(/class="[^"]*player--bottom[^"]*team--blue[^"]*"/);
    expect(text).toContain('Select an occupied seat to swap with that player.');
    expect(fa).toContain('برای جابه‌جایی با آن بازیکن، یک صندلی اشغال‌شده را انتخاب کنید.');
    expect(text).not.toContain('Teammates sit opposite');
    expect(text).not.toContain('Everyone must ready again');
    expect(html).toContain('class="felt-table lobby-table"');
    expect(html).toMatch(/class="[^"]*player--bottom[^"]*team--blue[^"]*"/);
    expect(html).toMatch(/class="[^"]*player-avatar[^"]*"/);
    expect(html).toContain('>Swap seats with ⁨Bea⁩</bdi>');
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

    expect(html).toContain('>Room</bdi>');
    expect(html).toContain('>ABC234</bdi>');
    expect(html).toContain('Private room');
    expect(html).toContain('>Copy code</bdi>');
    expect(html).toContain('>Copy invite link</bdi>');
    expect(html).toMatch(/><span class="bilingual"><bdi lang="en" dir="ltr">Start game<\/bdi>/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*><span class="bilingual"><bdi lang="en" dir="ltr">Start game<\/bdi>/);
    expect(html).toContain('Seat 1');
    expect(html).toContain('Blue team, seat 1');
    expect(html).toContain('Orange team, seat 2');
    expect(html).toMatch(/class="player player--bottom team--blue lobby-seat lobby-seat--self"/);
    expect(html).toMatch(/class="player player--right team--orange lobby-seat"/);
    expect(html).toContain('>Swap seats with ⁨Bea⁩</bdi>');
  });

  it('counts only connected ready players while keeping reserved seats in the total', () => {
    const state = room();
    state.players[1].connected = false;
    state.players[2].ready = false;
    const html = renderToStaticMarkup(createElement(Lobby, {
      state, pending: false, onCommand: () => undefined, onLeave: () => undefined,
      onCopyCode: () => undefined, onCopyInviteLink: () => undefined,
    }));
    expect(html).toContain('>2 / 4</bdi>');
    expect(html.match(/data-ready="true"/g)).toHaveLength(2);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*<span[^>]*><bdi[^>]*>Start game</);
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

    expect(html).toMatch(/<button[^>]*disabled[^>]*><span class="bilingual"><bdi lang="en" dir="ltr">Start game<\/bdi>/);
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
    expect(html).toContain('>Copy code</bdi>');
    expect(html).toContain('>Copy invite link</bdi>');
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

    const table = createElement(Table, {
      state,
      pending: false,
      disconnected: false,
      onCommand: () => undefined,
      onLeave: () => undefined,
    });
    const html = renderToStaticMarkup(table);
    const fa = persian(table);
    expect(html).toContain('Choose trump');
    expect(html).toMatch(/>Choose spades as trump<\/bdi>/);
    expect(html).toContain('>Orange team, 0 tricks</bdi>');
    expect(fa).toContain('>تیم نارنجی، ۰ دور</bdi>');
    expect(fa).toContain('انتخاب پیک به‌عنوان حکم');
    expect(fa).not.toContain('Choose spades as trump');
    expect(html).not.toContain('hearts-13');
    expect(html).toContain('>Players and current trick</bdi>');
    expect(fa).toContain('>بازیکنان و دور جاری</bdi>');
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

    expect(html).toMatch(/class="trump-choice suit--spades"[^>]*disabled/);
  });
});

describe('graphical table', () => {
  const playing = (): RoomView => room({ game: {
    phase: 'playing', hand: [aceOfSpades], legalCardIds: ['spades-14'], hakem: 0, turn: 0, trump: 'spades',
    playedCards: [], trick: [{ seat: 1, card: { id: 'hearts-13', suit: 'hearts', rank: 13 } }],
    lastTrick: null, tricks: [2, 1], scores: [3, 4], handNumber: 2, handWinner: null, handPoints: 0, winner: null,
  } });
  const table = (state: RoomView, pending = false, disconnected = false) => createElement(Table, {
    state, pending, disconnected, onCommand: () => undefined, onLeave: () => undefined,
  });
  const render = (state: RoomView, pending = false, disconnected = false) =>
    renderToStaticMarkup(table(state, pending, disconnected));
  const renderFa = (state: RoomView) => persian(table(state));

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
    expect(html).toContain('>Orange team, 1 trick</bdi>');
    const fa = renderFa(playing());
    expect(fa).toContain('>تیم نارنجی، ۱ دور</bdi>');
    expect(fa).toContain('آبی · تیم شما');
    expect(fa).toContain('نارنجی · حریفان');
    expect(fa).not.toContain('Your turn');
  });

  it.each([
    [render, 'Blue team, 2 tricks', 'Orange team, 1 trick', 'Tricks'],
    [renderFa, 'تیم آبی، ۲ دور', 'تیم نارنجی، ۱ دور', 'دور'],
  ] as const)('shows team trick counts on both teammates for %s', (localized, blue, orange, tricks) => {
    const html = localized(playing());
    const player = (seat: number) => html.match(new RegExp(`<div class="player [^>]+" data-seat="${seat}">[\\s\\S]*?<\\/div>`))?.[0] ?? '';

    for (const seat of [0, 1, 2, 3]) {
      expect(player(seat)).toContain('>' + (seat % 2 ? orange : blue) + '</bdi>');
      expect(player(seat)).toContain('>' + tricks + '</bdi>');
      expect(player(seat)).not.toContain(' cards');
      expect(player(seat)).not.toContain('card-back');
    }

    const scoreboard = html.match(/<section class="scoreboard"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(scoreboard).not.toContain('tricks');
    expect(scoreboard).not.toContain('/ 7');
  });

  it('explains the led suit only when the player must follow it', () => {
    const state = playing();
    expect(render(state)).toContain('Play any card.');
    const heart: CardType = { id: 'hearts-3', rank: 3, suit: 'hearts' };
    state.game = { ...state.game!, hand: [heart, aceOfSpades], legalCardIds: [heart.id] };
    expect(render(state)).toContain('Follow hearts.');
    expect(renderFa(state)).toContain('خال دل را بازی کنید.');
    expect(render(state, true)).not.toContain('Follow hearts.');
    state.playPaused = true;
    expect(render(state)).toContain('Card played');
    expect(render(state)).not.toContain('Play is paused');
    state.pausedUntil = Date.now() + 120000;
    expect(render(state)).toContain('Play is paused');
  });

  it('marks a single public leader and explains a trump overtaking the led suit', () => {
    const state = playing();
    const game = state.game!;
    game.trick.push({ seat: 2, card: { id: 'diamonds-14', suit: 'diamonds', rank: 14 } });
    game.playedCards = [...game.trick];
    game.turn = 3;
    const before = render(state);
    expect(before).toContain('\u2068Bea\u2069 ahead · King of hearts · Highest in led suit');
    expect(renderFa(state)).toContain('بالاترین کارت از خال اول');
    expect(before).toMatch(/data-seat="1"[^>]*data-winning="true"/);

    game.trick.push({ seat: 3, card: { id: 'spades-2', suit: 'spades', rank: 2 } });
    game.playedCards = [...game.trick];
    game.turn = 0;
    const after = render(state);
    expect(after).toContain('\u2068Dee\u2069 ahead · 2 of spades · Highest trump');
    expect(renderFa(state)).toContain('بالاترین حکم');
    expect(after.match(/data-winning="true"/g)).toHaveLength(1);
    expect(after).toMatch(/data-seat="3"[^>]*data-winning="true"/);
    expect(after).not.toContain('Earlier tricks');
  });

  it('reviews only older groups of four in reverse order and clears them on a new deal', () => {
    const play = (seat: 0 | 1 | 2 | 3, suit: CardType['suit'], rank: number) =>
      ({ seat, card: { id: `${suit}-${rank}`, suit, rank } });
    const first = [play(0, 'hearts', 9), play(1, 'hearts', 13), play(2, 'hearts', 7), play(3, 'hearts', 3)];
    const second = [play(1, 'clubs', 10), play(2, 'clubs', 14), play(3, 'spades', 2), play(0, 'clubs', 9)];
    const latest = [play(3, 'diamonds', 5), play(0, 'diamonds', 10), play(1, 'diamonds', 13), play(2, 'diamonds', 9)];
    const state = playing();
    const game = state.game!;
    game.trick = [play(1, 'hearts', 4)];
    game.turn = 2;
    game.tricks = [0, 3];
    game.lastTrick = { winner: 1, plays: latest };
    game.playedCards = [...first, ...second, ...latest, ...game.trick];

    const history = render(state).match(/<details class="trick-history"[\s\S]*?<\/details>/)?.[0] ?? '';
    const fa = renderFa(state).match(/<details class="trick-history"[\s\S]*?<\/details>/)?.[0] ?? '';
    expect(fa).toContain('دورهای پیشین');
    expect(fa).toMatch(/دور ۲ · برنده \u2068Dee\u2069[\s\S]*دور ۱ · برنده \u2068Bea\u2069/);
    expect(fa).not.toContain('Trick ');
    expect(history).toContain('Earlier tricks');
    expect(history).toMatch(/Trick 2 · \u2068Dee\u2069 wins[\s\S]*Trick 1 · \u2068Bea\u2069 wins/);
    expect(history.match(/role="img"/g)).toHaveLength(8);
    expect(history.match(/data-won="true"/g)).toHaveLength(2);
    expect(history).not.toContain('King of diamonds');
    expect(history).not.toContain('4 of hearts');
    expect(history).not.toContain('Ace of spades');
    expect(history).not.toContain('<button');

    state.game = { ...game, handNumber: game.handNumber + 1, playedCards: [], trick: [], lastTrick: null, tricks: [0, 0] };
    expect(render(state)).not.toContain('Earlier tricks');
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
    const fa = renderFa(state).match(/<section class="current-trick"[\s\S]*?<\/section>/)?.[0] ?? '';
    for (const [name, translation] of [['10 of hearts', '۱۰ دل'], ['Jack of hearts', 'سرباز دل'],
      ['Ace of hearts', 'آس دل'], ['Queen of hearts', 'بی‌بی دل']]) {
      expect(currentTrick).toContain('>' + name + '</bdi>');
      expect(currentTrick).not.toContain(translation);
      expect(fa).toContain('>' + translation + '</bdi>');
      expect(fa).not.toContain(name);
    }
    expect(html).not.toContain('data-winning');
    expect(html).not.toContain('trick-leader');
    expect(html).not.toContain('Won by');
    expect(html).not.toContain('data-won');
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
    expect(html).toContain('Replaced ⁨Departed friend⁩');
    expect(html).toContain('A bot takes over each missing seat when its reconnect window expires');
    expect(html).toMatch(/data-card-id="spades-14"[^>]*disabled/);
  });

  it('localizes only generated bot names, preserving player names and replacements', () => {
    const state = playing();
    state.players[0].name = 'Bot 2';
    state.players[1] = { ...state.players[1], kind: 'bot', name: 'Bot 2 (2)', replacedPlayerName: 'Ali' };
    state.game!.turn = 1;
    const html = renderFa(state);
    expect(html).toContain('>Bot 2</bdi>');
    expect(html).not.toContain('Bot 2 (2)');
    expect(html).toContain('ربات ۲ (۲)');
    expect(html).toContain('⁨ربات ۲ (۲)⁩ در حال بازی است');
    expect(html).toContain('جایگزین ⁨Ali⁩');
    expect(render(state)).toContain('Bot 2 (2)');
  });

  it('does not mark a player as taking a turn after the hand ends', () => {
    const state = playing();
    state.game = { ...state.game!, phase: 'handEnd', handWinner: 0, handPoints: 1 };
    expect(render(state)).not.toContain('player--turn');
  });

  it('names the winning colour at hand and match end', () => {
    const handEnd = playing();
    handEnd.game = { ...handEnd.game!, phase: 'handEnd', handWinner: 1, handPoints: 2 };
    expect(render(handEnd)).toContain('Orange · Points won');
    expect(render(handEnd)).toContain('>2</bdi>');
    expect(renderFa(handEnd)).toContain('نارنجی · امتیاز کسب‌شده');
    expect(renderFa(handEnd)).toContain('>۲</bdi>');

    const matchEnd = playing();
    matchEnd.game = { ...matchEnd.game!, phase: 'matchEnd', winner: 0 };
    expect(render(matchEnd)).toContain('Blue wins the match');
    expect(renderFa(matchEnd)).toContain('تیم آبی برندهٔ بازی شد');
  });
});

describe('PlayerSeat team treatment', () => {
  it('uses the avatar ring for an opponent team without a visible colour label', () => {
    const html = renderToStaticMarkup(createElement(PlayerSeat, {
      player: room().players[1], selfSeat: 0, hakem: 0, isTurn: false, teamTricks: 1,
    }));

    expect(html).toContain('class="player player--right team--orange"');
    expect(html).toContain('<span class="sr-only"><span class="bilingual"><bdi lang="en" dir="ltr">Orange team</bdi>');
    expect(html).not.toContain('class="player-team"');
    expect(html).not.toContain('class="team-dot"');
  });

  it('keeps the partner relationship visible without spelling out the team colour', () => {
    const html = renderToStaticMarkup(createElement(PlayerSeat, {
      player: room().players[2], selfSeat: 0, hakem: 0, isTurn: false, teamTricks: 2,
    }));

    expect(html).toContain('<span class="sr-only"><span class="bilingual"><bdi lang="en" dir="ltr">Blue team</bdi>');
    expect(html).toMatch(/class="player-team"[^]*?Partner/);
    expect(html).not.toContain('class="team-dot"');
  });
});

it('offers a ready host start-with-bots but blocks it for missing human readiness', () => {
 const render=(state:RoomView)=>renderToStaticMarkup(createElement(Lobby,{state,pending:false,onCommand:()=>undefined,onLeave:()=>undefined,onCopyCode:()=>undefined,onCopyInviteLink:()=>undefined}));
 const state=room({players:room().players.slice(0,2)});
 expect(render(state)).toMatch(/<button(?![^>]*disabled)[^>]*><span class="bilingual"><bdi lang="en" dir="ltr">Start with bots<\/bdi>/);
 state.players[1]={...state.players[1],ready:false};
 expect(render(state)).toMatch(/<button[^>]*disabled[^>]*><span class="bilingual"><bdi lang="en" dir="ltr">Start with bots<\/bdi>/);
 state.players[1]={...state.players[1],ready:true,connected:false};
 expect(render(state)).toMatch(/<button[^>]*disabled[^>]*><span class="bilingual"><bdi lang="en" dir="ltr">Start with bots<\/bdi>/);
 state.selfId='player-2';state.selfSeat=1;
 expect(render(state)).not.toContain('Start with bots');
});
