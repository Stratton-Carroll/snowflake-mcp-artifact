import { Router } from 'express';
import { z } from 'zod';
import { SnowflakeMcpClient } from '../lib/snowflakeMcpClient.js';
import { guardSql } from '../lib/sqlGuards.js';

const RequestSchema = z.object({
  sql: z.string().min(1)
});

export function createMcpSnowflakeRouter(options: {
  snowflake: SnowflakeMcpClient;
  defaultLimit?: number;
}) {
  const router = Router();

  router.post('/', async (req, res) => {
    try {
      const { sql } = RequestSchema.parse(req.body);
      const guarded = guardSql(sql, options.defaultLimit ?? 500);
      const result = await options.snowflake.query(guarded);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to execute query';
      res.status(400).json({ error: message });
    }
  });

  return router;
}
