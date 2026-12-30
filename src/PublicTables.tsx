import { Icon } from './Icon';
import { useLanguage } from './Language';
import { Label, Message, AccessibleLabel, LabeledValue, isolate } from './Label';
import { useId, useState } from 'react';
import type { PublicTableSummary } from '../shared/types';

const TABLE_BATCH_SIZE = 20;

export function filterPublicTables(tables: PublicTableSummary[], query: string): PublicTableSummary[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return tables;
  return tables.filter((table) =>
    table.code.toLowerCase().includes(normalizedQuery)
    || table.hostName?.toLowerCase().includes(normalizedQuery),
  );
}

export interface PublicTablesProps {
  tables: PublicTableSummary[];
  loading: boolean;
  error: string | null;
  disabled: boolean;
  onJoin: (code: string) => void;
  onRefresh: () => void;
}

export function PublicTables({
  tables,
  loading,
  error,
  disabled,
  onJoin,
  onRefresh,
}: PublicTablesProps) {
  const labelId = useId();
  const { number } = useLanguage();
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(TABLE_BATCH_SIZE);
  const matchingTables = filterPublicTables(tables, query);
  const visibleTables = matchingTables.slice(0, visibleLimit);

  return (
    <section className="public-tables" aria-labelledby="public-tables-title">
      <div className="public-tables-heading">
        <h2 id="public-tables-title" tabIndex={-1}><Icon name="people" /><Label text="Available public tables" /></h2>
        <button type="button" className="secondary" onClick={onRefresh} disabled={disabled || loading}><Icon name="refresh" /><Label text="Refresh" /></button>
      </div>

      {loading ? <p className="public-tables-status" role="status" aria-busy="true"><Icon name="refresh" /><Label text="Loading public tables..." /></p>
        : error ? (
          <div className="public-tables-status notice--error" role="alert">
            <p><Message text={error} /></p>
            <button type="button" onClick={onRefresh} disabled={disabled}><Label text="Try again" /></button>
          </div>
        ) : tables.length === 0 ? (
          <div className="public-tables-status directory-empty" role="status">
            <Icon name="cards" />
            <p><Label text="No public tables are waiting right now." /></p>
            <p className="hint"><Label text="Create a room to invite friends or play with bots." fa="اتاقی بسازید و دوستانتان را دعوت کنید یا با ربات‌ها بازی کنید." /></p>
          </div>
        ) : (
          <>
            <label className="public-table-search"><Label text="Search tables" /><input
                type="search"
                dir="auto"
                aria-describedby="public-table-search-hint"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setVisibleLimit(TABLE_BATCH_SIZE);
                }}
              />
              <span id="public-table-search-hint" className="hint"><Label text="Host name or room code" /></span>
            </label>
            <p className="public-table-count" aria-live="polite">
              <LabeledValue text="Tables shown" value={visibleTables.length === matchingTables.length ? number(visibleTables.length) : `${number(visibleTables.length)} / ${number(matchingTables.length)}`} />
            </p>
            {matchingTables.length === 0 ? (
              <p className="public-tables-status"><Label text="No public tables match your search." /></p>
            ) : (
              <ul className="public-table-list">
                {visibleTables.map((table) => {
                  const hostName = table.hostName ?? 'Waiting for host';
                  return (
                    <li className="public-table" key={table.code}>
                      <div className="public-table-details">
                        <strong>{table.hostName === null ? <Label text="Waiting for host" /> : <bdi dir="auto">{hostName}</bdi>}</strong>
                        <span><LabeledValue text="Room" value={table.code} /></span>
                      </div>
                      <div className="public-table-status">
                        <span className="seat-meter" aria-hidden="true">
                          {[0, 1, 2, 3].map(index => <span key={index} data-occupied={index < table.occupiedSeats} />)}
                        </span>
                        <span><LabeledValue text="Seats taken" value={`${number(table.occupiedSeats)} / ${number(4)}`} /></span>
                        {table.reconnectingSeats > 0 && <span className="reconnecting-count"><LabeledValue text="Reconnecting" value={number(table.reconnectingSeats)} /></span>}
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onJoin(table.code)}
                        aria-labelledby={`${labelId}-${table.code}`}
                      ><AccessibleLabel id={`${labelId}-${table.code}`} en={`Join public table ${table.code} hosted by ${isolate(hostName)}`} fa={`ورود به میز عمومی ${isolate(table.code)}، ${table.hostName === null ? 'در انتظار میزبان' : `میزبان: ${isolate(hostName)}`}`} /><Label text="Join" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
            {visibleTables.length < matchingTables.length && (
              <button
                type="button"
                className="secondary public-tables-more"
                disabled={disabled}
                onClick={() => setVisibleLimit((current) => current + TABLE_BATCH_SIZE)}
              ><Label text="Show more" /></button>
            )}
          </>
        )}
    </section>
  );
}
