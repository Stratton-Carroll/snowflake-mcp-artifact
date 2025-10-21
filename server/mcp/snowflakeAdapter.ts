import { Client } from '@modelcontextprotocol/sdk/client';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SnowflakeExecutor, QueryResult } from '../lib/snowflakeMcpClient.js';

type AdapterOptions = {
  command: string;
  args?: string[];
  toolName?: string;
  defaultRole?: string;
  logger?: (message: string) => void;
};

type ToolResponse = {
  columns: string[];
  rows: JSONValue[][];
};

type JSONValue = string | number | boolean | null | JSONValue[] | { [key: string]: JSONValue };

export async function createSnowflakeExecutor(options: AdapterOptions): Promise<SnowflakeExecutor> {
  if (!options?.command) {
    throw new Error('Snowflake MCP adapter requires a command to launch the MCP server.');
  }

  const log = (message: string) => {
    if (options.logger) {
      options.logger(`[SnowflakeMcpAdapter] ${message}`);
    }
  };

  const transport = new StdioClientTransport({
    command: options.command,
    args: options.args ?? []
  });

  const client = new Client({
    name: 'chat-snowflake-mcp-artifacts',
    version: '0.1.0',
    capabilities: {},
  });

  log(`Launching MCP transport via "${options.command} ${options.args?.join(' ') ?? ''}"`);
  await client.connect(transport);
  log('Connected to Snowflake MCP server.');

  const closableClient = client as { close?: () => Promise<void> };

  const cleanup = async () => {
    try {
      await closableClient.close?.();
    } catch (error) {
      console.warn('Error closing MCP client', error);
    }
    try {
      await transport.close();
    } catch {
      /* noop */
    }
  };

  process.on('exit', () => {
    void cleanup();
  });
  process.on('SIGINT', () => {
    void cleanup();
    process.exit(0);
  });

  const toolName = options.toolName ?? 'snowflake_sql';

  return async (sql: string): Promise<QueryResult> => {
    log(`Executing SQL: ${truncate(sql, 240)}`);
    const response = await client.callTool({
      name: toolName,
      arguments: {
        statement: sql,
        role: options.defaultRole
      }
    });

    log(`Raw tool response: ${truncate(JSON.stringify(response), 2000)}`);
    log(`Response keys: ${Object.keys(response).join(', ') || '(none)'}`);

    const baseContent = Array.isArray(response.content) ? response.content : [];
    let jsonPayload = extractJsonPayload(baseContent, log);

    if (
      !jsonPayload &&
      Array.isArray((response as { resources?: Array<{ uri?: string }> }).resources) &&
      (response as { resources?: Array<{ uri?: string }> }).resources?.length
    ) {
      const resources = (response as { resources?: Array<{ uri?: string }> }).resources ?? [];
      log(`Fetching ${resources.length} resource link(s) from MCP response for additional data.`);
      for (const resource of resources) {
        if (!resource?.uri) {
          continue;
        }
        try {
          const resourceResult = await client.readResource({ uri: resource.uri });
          log(
            `Resource ${resource.uri} returned contents: ${truncate(
              JSON.stringify(resourceResult),
              2000
            )}`
          );
          const resourceContent = normalizeResourceContents(resourceResult.contents ?? []);
          const resourcePayload = extractJsonPayload(resourceContent, log);
          if (resourcePayload) {
            jsonPayload = resourcePayload;
            break;
          }
        } catch (error) {
          log(
            `Failed to read resource ${resource.uri}: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        }
      }
    }

    if (
      !jsonPayload ||
      !Array.isArray(jsonPayload.columns) ||
      !Array.isArray(jsonPayload.rows)
    ) {
      throw new Error('Snowflake MCP returned an unexpected payload.');
    }

    const columns = jsonPayload.columns.map((column) => String(column));
    const rows = jsonPayload.rows.map((row) => normalizeRow(row, columns));

    return {
      columns,
      rows
    };
  };
}

function extractJsonPayload(
  content: Array<{ type: string; [key: string]: unknown }>,
  log?: (message: string) => void
): ToolResponse | null {
  for (const item of content) {
    if (item.type === 'json' && item.value && typeof item.value === 'object') {
      if (isToolResponse(item.value)) {
        return item.value as ToolResponse;
      }
      const converted = convertRecordsToToolResponse(item.value);
      if (converted) {
        log?.('Converted JSON object payload into table response.');
        return converted;
      }
    }
    if (item.type === 'application/json' && typeof item.data === 'string') {
      try {
        const parsed = JSON.parse(item.data);
        if (isToolResponse(parsed)) {
          return parsed as ToolResponse;
        }
        const converted = convertRecordsToToolResponse(parsed);
        if (converted) {
          log?.('Converted application/json string payload into table response.');
          return converted;
        }
      } catch (error) {
        log?.(`Failed to parse application/json payload: ${(error as Error).message}`);
      }
    }
    if (item.type === 'application/json' && item.data && typeof item.data === 'object') {
      if (isToolResponse(item.data)) {
        return item.data as ToolResponse;
      }
      const converted = convertRecordsToToolResponse(item.data);
      if (converted) {
        log?.('Converted application/json object payload into table response.');
        return converted;
      }
    }
    if (item.type === 'text') {
      const textValue = (item as { text?: unknown }).text;
      if (typeof textValue === 'string') {
        const parsed = safeJsonParse(textValue);
        if (parsed) {
          if (isToolResponse(parsed)) {
            return parsed;
          }
          const converted = convertRecordsToToolResponse(parsed);
          if (converted) {
            log?.('Converted text payload into table response.');
            return converted;
          }
        }
      }
    }
  }
  log?.(`No JSON payload found in response content: ${truncate(JSON.stringify(content), 2000)}`);
  return null;
}

function normalizeRow(row: JSONValue | JSONValue[], columns: string[]): JSONValue[] {
  if (Array.isArray(row)) {
    return row;
  }

  if (row && typeof row === 'object') {
    const record = row as Record<string, JSONValue>;
    return columns.map((column) => record[column]);
  }

  return [row];
}

function normalizeResourceContents(contents: unknown[]): Array<{ type: string; [key: string]: unknown }> {
  return contents.map((item) => {
    const candidate = (item ?? {}) as Record<string, unknown>;
    if (typeof candidate.type === 'string') {
      return candidate as { type: string; [key: string]: unknown };
    }
    if (typeof candidate.text === 'string') {
      return { type: 'text', text: candidate.text };
    }
    if (typeof candidate.data === 'string') {
      const mimeType = candidate.mimeType;
      if (typeof mimeType === 'string' && mimeType === 'application/json') {
        return {
          type: 'application/json',
          data: candidate.data
        };
      }
      return { type: 'blob', data: candidate.data, mimeType };
    }
    return { type: 'unknown', value: candidate };
  });
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isToolResponse(value: unknown): value is ToolResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { columns?: unknown }).columns) &&
    Array.isArray((value as { rows?: unknown }).rows)
  );
}

function convertRecordsToToolResponse(value: unknown): ToolResponse | null {
  if (!Array.isArray(value)) {
    return null;
  }
  if (value.length === 0) {
    return { columns: [], rows: [] };
  }

  const records = value.filter(
    (item): item is Record<string, JSONValue> =>
      !!item && typeof item === 'object' && !Array.isArray(item)
  );

  if (records.length === 0) {
    return null;
  }

  const columns = Array.from(
    records.reduce<Set<string>>((set, record) => {
      Object.keys(record).forEach((key) => set.add(key));
      return set;
    }, new Set<string>())
  );

  const rows = records.map((record) => columns.map((column) => record[column] ?? null));

  return { columns, rows };
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)}…`;
}
