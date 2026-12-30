import { useRef, useState } from 'react';
import { type Club, type Game, START_CHIPS, WIN_CHIPS } from './club';
import type { GameController } from './useGame';
import { Icon } from './Icon';
import { HokmRules } from './HowToPlay';
import { PasurRules } from './PasurTable';
import { ShelemRules } from './ShelemTable';
import hokm from './art/hokm.webp';
import pasur from './art/pasur.webp';
import shelem from './art/shelem.webp';
import darbar from './darbar.svg';

const tables = {
  hokm: { en: 'Hokm', fa: 'حکم', players: 4, art: hokm, Rules: HokmRules },
  pasur: { en: 'Pasur', fa: 'پاسور', players: 2, art: pasur, Rules: PasurRules },
  shelem: { en: 'Shelem', fa: 'شلم', players: 4, art: shelem, Rules: ShelemRules },
};
const games = Object.keys(tables) as Game[];

function Brand() {
  return <a href="#casino" className="darbar" lang="en" dir="ltr">
    <img src={darbar} alt="" width="45" height="49" />
    Darbar
  </a>;
}

function Chips() {
  return <svg viewBox="0 0 36 32" width="32" height="29" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M2 9v13c0 5 20 5 20 0V9M2 13c0 5 20 5 20 0M2 17.5c0 5 20 5 20 0" fill="#92632e" />
    <ellipse cx="12" cy="9" rx="10" ry="3.8" fill="#dda856" />
    <circle cx="23" cy="18" r="11" fill="#9b6a31" />
    <circle cx="23" cy="18" r="8.5" strokeWidth="3.5" strokeDasharray="3.4 3.276" />
    <circle cx="23" cy="18" r="6" fill="#e6ad57" />
    <path d="m23 14 2.7 4-2.7 4-2.7-4z" fill="#6d421e" stroke="none" />
  </svg>;
}

interface Props {
  game: GameController;
  club: Club;
  onPlay: (game: Game) => void;
  onRoom: (field: 'name' | 'code', roomCode?: string) => void;
}

type Panel = 'history' | 'rules' | 'chips';

export function Casino({ game, club, onPlay, onRoom }: Props) {
  const [fa, setFa] = useState(() => {
    try { return window.localStorage.getItem('darbar.lang') === 'fa'; } catch { return false; }
  });
  const [panel, setPanel] = useState<Panel>('rules');
  const [guide, setGuide] = useState<Game>('hokm');
  const dialog = useRef<HTMLDialogElement>(null);
  const Rules = tables[guide].Rules;
  const language = fa ? 'fa' : 'en';
  const t = (english: string, persian: string) => fa ? persian : english;
  const amount = (n: number) => n.toLocaleString(language);
  const labels = {
    history: t('My games', 'بازی‌های من'),
    rules: t('How to play', 'راهنمای بازی'),
    chips: t('Free chips', 'ژتون‌های رایگان'),
  };

  function open(panel: Panel, id: Game = 'hokm') {
    setPanel(panel);
    setGuide(id);
    dialog.current?.showModal();
    if (dialog.current) dialog.current.scrollTop = 0;
  }

  function toggleLanguage() {
    setFa(!fa);
    try { localStorage.setItem('darbar.lang', fa ? 'en' : 'fa'); } catch { /* Session only. */ }
  }

  const offline = game.connection === 'disconnected' || !!game.tablesError;
  const status = offline ? t('Rooms unavailable', 'اتاق‌ها در دسترس نیستند')
    : game.tablesLoading || game.connection === 'connecting' ? t('Finding rooms…', 'جست‌وجوی اتاق‌ها…')
    : game.tables.length === 0 ? t('No public rooms open', 'هیچ اتاق عمومی باز نیست')
    : t(`${game.tables.length} open`, `${amount(game.tables.length)} اتاق باز`);

  return <div className="casino" id="casino" lang={language} dir={fa ? 'rtl' : 'ltr'}>
    <header className="club-bar">
      <div className="club-width">
        <Brand />
        <nav aria-label={t('Club', 'باشگاه')}>
          <a href="#casino" aria-current="page"><Icon name="lobby" />{t('Lobby', 'سالن')}</a>
          <button onClick={() => open('history')} aria-haspopup="dialog"><Icon name="history" />{labels.history}</button>
          <button onClick={() => open('rules')} aria-haspopup="dialog"><Icon name="book" />{labels.rules}</button>
        </nav>
        <div className="club-tools">
          <button className="balance" onClick={() => open('chips')} aria-haspopup="dialog">
            <Chips /><bdi>{amount(club.chips)}</bdi><span className="sr-only">{labels.chips}</span>
          </button>
          <button className="language" onClick={toggleLanguage} lang={fa ? 'en' : 'fa'}>
            <Icon name="globe" />{fa ? 'EN' : 'فارسی'}
          </button>
        </div>
      </div>
    </header>

    <main className="club-width">
      <h1 className="club-title"><i />{t('Choose your table', 'میز خود را انتخاب کنید')}<i /></h1>
      <div className="posters">
        {games.map(id => {
          const { en, fa: persian, players, art } = tables[id];
          return <article className={`poster poster-${id}`} key={id}>
            <div className="poster-art"><img src={art} alt="" /></div>
            <div className="poster-content">
              <h2><bdi lang="en">{en}</bdi><i /><bdi lang="fa" dir="rtl">{persian}</bdi></h2>
              <div className="game-meta">
                <span><Icon name="people" />{amount(players)} {t('players', 'نفر')}</span>
                <span>{id === 'hokm'
                  ? <><Icon name="globe" />{t('Online or bots', 'آنلاین یا ربات')}</>
                  : <><Icon name="robot" />{t('Vs bots', 'با ربات')}</>}</span>
              </div>
              <div className="poster-actions">
                <button className="play" onClick={() => onPlay(id)}>
                  {t('Play', 'بازی')}<span className="sr-only"> {tables[id][language]}</span><Icon name="arrow" />
                </button>
                <button className="guide" onClick={() => open('rules', id)} aria-haspopup="dialog"
                  aria-label={t(`How to play ${en}`, `راهنمای بازی ${persian}`)}>
                  <Icon name="book" />
                </button>
              </div>
            </div>
          </article>;
        })}
      </div>
      <section className="club-rooms" aria-labelledby="rooms-title">
        <div className="rooms-row">
          <div className="rooms-caption">
            <Icon name="cards" />
            <h2 id="rooms-title">{t('Hokm rooms', 'اتاق‌های حکم')}</h2>
            <span role="status">{status}</span>
            {offline && <button aria-label={t('Retry', 'تلاش دوباره')}
              onClick={game.connection === 'disconnected' ? game.retryConnection : game.refreshTables}>
              <Icon name="refresh" />
            </button>}
          </div>
          <div className="rooms-actions">
            <button onClick={() => onRoom('code')}><Icon name="ticket" />{t('Join with code', 'ورود با کد')}</button>
            <button onClick={() => onRoom('name')}><Icon name="plus" />{t('Create room', 'ساخت اتاق')}</button>
          </div>
        </div>
        {!offline && !game.tablesLoading && game.tables.slice(0, 3).map(room =>
          <div key={room.code} className="club-room">
            <bdi dir="auto">{room.hostName ?? t('Waiting for host', 'در انتظار میزبان')}</bdi>
            <bdi dir="ltr">{room.code}</bdi>
            <span><Icon name="people" /><bdi dir="ltr">{amount(room.occupiedSeats)} / {amount(4)}</bdi></span>
            <button onClick={() => onRoom('name', room.code)} disabled={game.connection !== 'connected'}>
              {t('Join', 'ورود')}<span className="sr-only"> {room.code}</span><Icon name="arrow" />
            </button>
          </div>)}
        {!offline && game.tables.length > 3 && <button onClick={() => onPlay('hokm')}>{t('Browse all rooms', 'مشاهدهٔ همهٔ اتاق‌ها')}</button>}
      </section>
    </main>

    <dialog className="club-dialog" ref={dialog} aria-labelledby="club-dialog-title">
      <header>
        <h2 id="club-dialog-title">{labels[panel]}</h2>
        <button aria-label={t('Close', 'بستن')} onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </header>
      {panel === 'rules' && <>
        <div className="guide-picker">
          {games.map(id => <button key={id} aria-pressed={guide === id} onClick={() => setGuide(id)}>{tables[id][language]}</button>)}
        </div>
        <Rules />
      </>}
      {panel === 'history' && (club.history.length > 0 ? <ol className="club-history">
        {club.history.map(({ game, id, scores: [us, them], time }) => <li key={id}>
          <div>{tables[game][language]}<small>{new Date(time).toLocaleDateString(language, {month: 'short', day: 'numeric'})}</small></div>
          <bdi dir="ltr">{amount(us)} – {amount(them)}</bdi>
          <span>{us > them ? t('Won', 'برد') : us < them ? t('Lost', 'باخت') : t('Draw', 'مساوی')}</span>
          <strong>{us > them ? '+' + amount(WIN_CHIPS) : '–'}</strong>
        </li>)}
      </ol> : <p>{t('Finish a game to see your score and chips here.', 'پس از پایان بازی، امتیاز و ژتون‌های خود را اینجا ببینید.')}</p>)}
      {panel === 'chips' && <>
        <strong className="chip-total"><Chips />{amount(club.chips)}</strong>
        <p>{t(`You start with ${amount(START_CHIPS)} chips. Earn ${amount(WIN_CHIPS)} for each Hokm match, Pasur deal or Shelem deal you win.`,
          `با ${amount(START_CHIPS)} ژتون شروع می‌کنید. برای هر برد در یک مسابقهٔ حکم یا یک دست پاسور یا شلم، ${amount(WIN_CHIPS)} ژتون می‌گیرید.`)}</p>
        <p>{t('All tables are free. Chips are saved in this browser and have no cash value.', 'همهٔ میزها رایگان هستند. ژتون‌ها در همین مرورگر ذخیره می‌شوند و ارزش نقدی ندارند.')}</p>
      </>}
    </dialog>
  </div>;
}
