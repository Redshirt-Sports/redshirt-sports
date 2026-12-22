import { type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * `setWhere` for an upsert that should leave an identical row alone:
 * `(t.a, t.b) is distinct from (excluded.a, excluded.b)`. An upsert it stops
 * returns no row.
 */
export function anyColumnChanged(columns: PgColumn[]): SQL {
  const current = sql.join(columns, sql`, `);
  const incoming = sql.join(
    columns.map((column) => sql`excluded.${sql.identifier(column.name)}`),
    sql`, `,
  );
  return sql`(${current}) is distinct from (${incoming})`;
}
