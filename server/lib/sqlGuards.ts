const FORBIDDEN_KEYWORDS = [
  'CREATE',
  'ALTER',
  'DROP',
  'DELETE',
  'INSERT',
  'UPDATE',
  'MERGE',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
  'CALL',
  'PUT',
  'COPY',
  'UNLOAD',
  'ATTACH',
  'USE',
  'EXECUTE'
];

const LIMIT_PATTERN = /\bLIMIT\b/i;
const TOP_PATTERN = /\bSELECT\s+TOP\s+\d+/i;
const FETCH_FIRST_PATTERN = /\bFETCH\s+FIRST\s+\d+/i;

function stripComments(sql: string): string {
  return sql
    .replace(/--.*$/gm, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ');
}

function stripLiterals(sql: string): string {
  return sql
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:\\"|[^"])*"/g, '""');
}

function normalize(sql: string): string {
  return stripLiterals(stripComments(sql))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isReadOnly(sql: string): boolean {
  const normalized = normalize(sql);
  if (!/^(WITH|SELECT)\b/i.test(normalized)) {
    return false;
  }

  const upper = normalized.toUpperCase();
  return !FORBIDDEN_KEYWORDS.some((keyword) => new RegExp(`\\b${keyword}\\b`, 'i').test(upper));
}

export function ensureLimit(sql: string, defaultLimit = 500): string {
  const trimmed = sql.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }

  const withoutSemicolon = trimmed.replace(/;+\s*$/, '');
  const sanitized = stripComments(withoutSemicolon);

  if (LIMIT_PATTERN.test(sanitized) || FETCH_FIRST_PATTERN.test(sanitized) || TOP_PATTERN.test(sanitized)) {
    return withoutSemicolon;
  }

  return `${withoutSemicolon} LIMIT ${defaultLimit}`;
}

export function guardSql(sql: string, defaultLimit = 500): string {
  const limited = ensureLimit(sql, defaultLimit);
  if (!isReadOnly(limited)) {
    throw new Error('Only read-only SELECT statements are permitted.');
  }
  return limited;
}
