import { AssistantPayload, ChatMessage } from '../types';

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Request failed');
  }
  return response.json() as Promise<T>;
}

export async function postChat(messages: ChatMessage[]): Promise<AssistantPayload> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages })
  });

  return handleResponse<AssistantPayload>(response);
}

export type SnowflakeQueryResult = {
  columns: string[];
  rows: any[][];
};

export async function executeSnowflakeSql(sql: string): Promise<SnowflakeQueryResult> {
  const response = await fetch('/api/mcp/snowflake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql })
  });

  return handleResponse<SnowflakeQueryResult>(response);
}
