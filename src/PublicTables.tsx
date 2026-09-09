import { useState } from 'react';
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
  onCreatePublic: () => void;
}

export function PublicTables({
  tables,
  loading,
  error,
  disabled,
  onJoin,
  onRefresh,
  onCreatePublic,
}: PublicTablesProps) {
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(TABLE_BATCH_SIZE);
  const matchingTables = filterPublicTables(tables, query);
  const visibleTables = matchingTables.slice(0, visibleLimit);

  return (
    <section className="public-tables" aria-labelledby="public-tables-title">
      <div className="public-tables-heading">
        <div>
          <p className="eyebrow">Find a game</p>
          <h2 id="public-tables-title">Available public tables</h2>
        </div>
        <button type="button" className="secondary" onClick={onRefresh} disabled={disabled || loading}>Refresh</button>
      </div>

      {loading ? <p className="public-tables-status" aria-busy="true">Loading public tables...</p>
        : error ? (
          <div className="public-tables-status notice--error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={onRefresh} disabled={disabled}>Try again</button>
          </div>
        ) : tables.length === 0 ? (
          <div className="public-tables-status">
            <p>No public tables are waiting right now.</p>
            <button type="button" onClick={onCreatePublic} disabled={disabled}>Create a public table</button>
          </div>
        ) : (
          <>
            <label className="public-table-search">
              Search tables
              <input
                type="search"
                placeholder="Host name or room code"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setVisibleLimit(TABLE_BATCH_SIZE);
                }}
              />
            </label>
            <p className="public-table-count" aria-live="polite">
              Showing {visibleTables.length} of {matchingTables.length} matching tables
            </p>
            {matchingTables.length === 0 ? (
              <p className="public-tables-status">No public tables match your search.</p>
            ) : (
              <ul className="public-table-list">
                {visibleTables.map((table) => {
                  const hostName = table.hostName ?? 'Waiting for host';
                  return (
                    <li className="public-table" key={table.code}>
                      <div className="public-table-details">
                        <strong>{hostName}</strong>
                        <span>Room {table.code}</span>
                      </div>
                      <div className="public-table-status">
                        <span>{table.occupiedSeats} of 4 seats</span>
                        {table.reconnectingSeats > 0 && <span>{table.reconnectingSeats} reconnecting</span>}
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onJoin(table.code)}
                        aria-label={`Join public table ${table.code} hosted by ${hostName}`}
                      >
                        Join
                      </button>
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
              >
                Show more
              </button>
            )}
          </>
        )}
    </section>
  );
}
