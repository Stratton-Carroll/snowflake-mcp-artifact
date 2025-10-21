import { describe, expect, it } from 'vitest';
import { ensureLimit, guardSql, isReadOnly } from '../server/lib/sqlGuards';

describe('sqlGuards', () => {
  it('detects read-only selects', () => {
    expect(isReadOnly('SELECT * FROM users')).toBe(true);
    expect(isReadOnly('with data as (select 1) select * from data')).toBe(true);
  });

  it('rejects mutating statements', () => {
    expect(isReadOnly('DELETE FROM users')).toBe(false);
    expect(isReadOnly(' /*comment*/ insert into table values (1) ')).toBe(false);
  });

  it('adds a limit when missing', () => {
    const sql = 'SELECT id FROM accounts ORDER BY id DESC';
    expect(ensureLimit(sql)).toMatch(/LIMIT 500$/);
  });

  it('keeps existing limit', () => {
    const sql = 'SELECT id FROM accounts LIMIT 10';
    expect(ensureLimit(sql)).toBe('SELECT id FROM accounts LIMIT 10');
  });

  it('keeps TOP clauses', () => {
    const sql = 'SELECT TOP 25 id FROM accounts ORDER BY id DESC';
    expect(ensureLimit(sql)).toBe('SELECT TOP 25 id FROM accounts ORDER BY id DESC');
  });

  it('guards SQL by combining read only checks and limits', () => {
    expect(() => guardSql('DELETE FROM accounts')).toThrow();
    expect(guardSql('SELECT id FROM accounts')).toEqual('SELECT id FROM accounts LIMIT 500');
  });
});
