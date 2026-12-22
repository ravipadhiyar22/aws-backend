import { QueryResult, QueryResultRow } from 'pg';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool } from './pool.js';

/**
 * Executes a SQL query and logs a warning if it exceeds SLOW_QUERY_THRESHOLD_MS.
 * Logs only the query name and duration, never parameter values, to avoid leaking user data.
 */
export async function executeQuery<Row extends QueryResultRow = QueryResultRow>(
  queryName: string,
  sqlText: string,
  parameters?: unknown[],
): Promise<QueryResult<Row>> {
  const startTimeMs = performance.now();
  const result = await pool.query<Row>(sqlText, parameters);
  const durationMs = Math.round(performance.now() - startTimeMs);

  if (durationMs >= config.database.slowQueryThresholdMs) {
    logger.warn(
      {
        queryName,
        durationMs,
        thresholdMs: config.database.slowQueryThresholdMs,
        rowCount: result.rowCount,
      },
      'Slow database query detected',
    );
  }

  return result;
}
