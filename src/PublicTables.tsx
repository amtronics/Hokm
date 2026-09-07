import type { PublicTableSummary } from '../shared/types';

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
          <ul className="public-table-list">
            {tables.map((table) => {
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
    </section>
  );
}
