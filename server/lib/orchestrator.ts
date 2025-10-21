import { z } from 'zod';
import { AssistantPayload, ChatMessage, Artifact } from '../types.js';
import { guardSql } from './sqlGuards.js';
import { QueryResult, SnowflakeMcpClient } from './snowflakeMcpClient.js';

const PlanSchema = z.object({
  sql: z.string(),
  analysis: z.enum(['timeseries', 'ranking', 'table', 'auto']).default('auto'),
  summary: z.string(),
  assumption: z.string().optional(),
  suggestedMetricLabel: z.string().optional(),
  suggestedDimensionLabel: z.string().optional()
});

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string()
});

export type OrchestratorOptions = {
  snowflake: SnowflakeMcpClient;
  defaultLimit?: number;
  openAiKey?: string;
};

type Plan = z.infer<typeof PlanSchema>;

export async function runOrchestrator(messages: ChatMessage[], options: OrchestratorOptions): Promise<AssistantPayload> {
  const parsedMessages = z.array(MessageSchema).min(1).parse(messages);
  const latestUserMessage = [...parsedMessages].reverse().find((msg) => msg.role === 'user');

  if (!latestUserMessage) {
    return {
      role: 'assistant',
      text: 'I am ready whenever you want to explore Snowflake data.'
    };
  }

  const plan = PlanSchema.parse(planFromPrompt(latestUserMessage.content));
  let executedSql: string | undefined;

  try {
    const guardedSql = guardSql(plan.sql, options.defaultLimit ?? 500);
    executedSql = guardedSql;
    const result = await options.snowflake.query(guardedSql);
    const artifacts = buildArtifacts(result, plan);
    const summary = await buildSummaryText({
      plan,
      result,
      artifacts,
      openAiKey: options.openAiKey,
      openAiModel: process.env.OPENAI_MODEL
    });

    return {
      role: 'assistant',
      text: summary,
      artifacts,
      executedSql
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return {
      role: 'assistant',
      text: `I could not complete that request: ${sanitize(message)}. Please adjust the query or try again.`,
      artifacts: [],
      ...(executedSql ? { executedSql } : {})
    };
  }
}

function planFromPrompt(prompt: string): Plan {
  const trimmed = prompt.trim();
  if (trimmed.length === 0) {
    return {
      sql: defaultTimeSeriesSql(),
      analysis: 'timeseries',
      summary: 'Daily normalized foot traffic by state for the most recent 60 days.',
      assumption: 'Assumes MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL is accessible.'
    };
  }

  if (/^(select|with)\b/i.test(trimmed)) {
    return {
      sql: trimmed,
      analysis: 'auto',
      summary: 'Ran the provided SQL statement.'
    };
  }

  const lower = trimmed.toLowerCase();
  if (/(top|largest|highest|rank)/.test(lower)) {
    return {
      sql: defaultRankingSql(),
      analysis: 'ranking',
      summary: 'Average normalized foot traffic by state for the most recent 60 days.',
      assumption: 'Assumes MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL is accessible.'
    };
  }

  return {
    sql: defaultTimeSeriesSql(),
    analysis: 'timeseries',
    summary: 'Daily normalized foot traffic by state for the most recent 60 days.',
    assumption: 'Assumes MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL is accessible.'
  };
}

function defaultTimeSeriesSql(): string {
  return `
    WITH bounds AS (
      SELECT
        DATEADD(day, -60, MAX(ts)) AS start_ts,
        MAX(ts) AS end_ts
      FROM MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL
    )
    SELECT
      DATE_TRUNC('day', data.ts) AS date,
      data.state,
      AVG(data.foot_traffic_count_normalized) AS metric
    FROM MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL AS data
    CROSS JOIN bounds
    WHERE data.ts BETWEEN bounds.start_ts AND bounds.end_ts
    GROUP BY 1, 2
    ORDER BY 1, 2
  `;
}

function defaultRankingSql(): string {
  return `
    WITH bounds AS (
      SELECT
        DATEADD(day, -60, MAX(ts)) AS start_ts,
        MAX(ts) AS end_ts
      FROM MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL
    )
    SELECT
      data.state AS label,
      AVG(data.foot_traffic_count_normalized) AS metric
    FROM MCP_TEST.PUBLIC.FOOT_TRAFFIC_LONGITUDINAL AS data
    CROSS JOIN bounds
    WHERE data.ts BETWEEN bounds.start_ts AND bounds.end_ts
    GROUP BY 1
    ORDER BY metric DESC
    LIMIT 10
  `;
}

function buildArtifacts(result: QueryResult, plan: Plan): Artifact[] {
  const values = rowsToObjects(result);
  if (values.length === 0) {
    return [];
  }

  const artifacts: Artifact[] = [];
  const chartArtifact = createChartArtifact(values, result.columns, plan);
  if (chartArtifact) {
    artifacts.push(chartArtifact);
  }

  if (result.rows.length) {
    artifacts.push(createTableArtifact(result, plan));
  }

  return artifacts;
}

function rowsToObjects(result: QueryResult): Record<string, any>[] {
  return result.rows.map((row) => {
    const entry: Record<string, any> = {};
    result.columns.forEach((col, index) => {
      entry[col] = row[index];
    });
    return entry;
  });
}

function createChartArtifact(
  values: Record<string, any>[],
  columns: string[],
  plan: Plan
): Artifact | null {
  const detection = detectChartConfig(values, columns, plan);
  if (!detection) {
    return null;
  }

  const { mark, x, y, yTitle, color } = detection;
  const tooltip = columns.map((col) => ({ field: col, type: inferFieldType(col) }));

  return {
    kind: 'chart',
    library: 'vega-lite',
    spec: {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container',
      height: mark === 'line' ? 320 : 360,
      data: { values },
      mark: mark === 'line' ? { type: 'line', point: true } : { type: 'bar' },
      encoding: {
        x,
        y,
        ...(color
          ? {
              color: {
                field: color.field,
                type: color.type,
                title: color.title,
                legend: { orient: 'top', labelColor: '#1f2933' }
              }
            }
          : {}),
        tooltip
      },
      config: {
        axis: {
          labelColor: '#1f2933',
          titleColor: '#1f2933'
        }
      }
    },
    meta: {
      title: plan.summary,
      notes: plan.assumption
    }
  };
}

function createTableArtifact(result: QueryResult, plan: Plan): Artifact {
  return {
    kind: 'table',
    columns: result.columns,
    rows: result.rows,
    meta: {
      title: plan.summary,
      notes: plan.assumption
    }
  };
}

type ChartDetection = {
  mark: 'line' | 'bar';
  x: {
    field: string;
    type: 'temporal' | 'nominal' | 'quantitative';
    title: string;
    timeUnit?: string;
    axis?: Record<string, unknown>;
  };
  y: {
    field: string;
    type: 'quantitative' | 'temporal' | 'nominal';
    title: string;
    sort?: string | Record<string, unknown>;
  };
  color?: {
    field: string;
    type: 'nominal' | 'ordinal';
    title: string;
  };
  yTitle: string;
};

function detectChartConfig(
  values: Record<string, any>[],
  columns: string[],
  plan: Plan
): ChartDetection | null {
  const lowerColumns = columns.map((col) => col.toLowerCase());
  const dateColumnIndex = lowerColumns.findIndex((col) => /date|day/i.test(col));
  const metricColumnIndex = lowerColumns.findIndex((col) => /metric|revenue|amount|total|sum|value|price/i.test(col));

  if (plan.analysis === 'timeseries' || dateColumnIndex >= 0) {
    const xField = columns[dateColumnIndex >= 0 ? dateColumnIndex : 0];
    const metricField = columns[metricColumnIndex >= 0 ? metricColumnIndex : columns.length > 1 ? 1 : 0];
    const colorField = columns.find((col, index) => index !== metricColumnIndex && index !== dateColumnIndex);
    return {
      mark: 'line',
      x: {
        field: xField,
        type: 'temporal',
        title: friendlyName(xField),
        axis: { format: '%b %d, %Y' }
      },
      y: {
        field: metricField,
        type: 'quantitative',
        title: friendlyName(metricField)
      },
      color: colorField
        ? {
            field: colorField,
            type: 'nominal',
            title: friendlyName(colorField)
          }
        : undefined,
      yTitle: friendlyName(metricField)
    };
  }

  if (plan.analysis === 'ranking' || metricColumnIndex >= 0) {
    const metricField = columns[metricColumnIndex >= 0 ? metricColumnIndex : columns.length > 1 ? 1 : 0];
    const labelField = columns.find((col, index) => index !== metricColumnIndex) ?? columns[0];

    return {
      mark: 'bar',
      x: {
        field: metricField,
        type: 'quantitative',
        title: friendlyName(metricField)
      },
      y: {
        field: labelField,
        type: 'nominal',
        title: friendlyName(labelField),
        sort: '-x'
      },
      yTitle: friendlyName(metricField)
    };
  }

  if (plan.analysis === 'auto' && columns.length >= 2) {
    return {
      mark: 'bar',
      x: {
        field: columns[1],
        type: 'quantitative',
        title: friendlyName(columns[1])
      },
      y: {
        field: columns[0],
        type: 'nominal',
        title: friendlyName(columns[0])
      },
      yTitle: friendlyName(columns[1])
    };
  }

  return null;
}

function friendlyName(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function inferFieldType(column: string): 'temporal' | 'quantitative' | 'nominal' {
  if (/date|time|day|year/i.test(column)) {
    return 'temporal';
  }
  if (/id|key|code/i.test(column)) {
    return 'nominal';
  }
  return 'quantitative';
}

type SummaryContext = {
  plan: Plan;
  result: QueryResult;
  artifacts: AssistantPayload['artifacts'];
  openAiKey?: string;
  openAiModel?: string;
};

async function buildSummaryText(context: SummaryContext): Promise<string> {
  const { plan, result, openAiKey, openAiModel } = context;
  const baseSummary = summarizeFromData(result, plan);

  if (!openAiKey) {
    return baseSummary;
  }

  try {
    const llmSummary = await callOpenAiSummary({
      apiKey: openAiKey,
      model: openAiModel,
      plan,
      result
    });
    if (llmSummary) {
      return llmSummary;
    }
  } catch (error) {
    // Non-fatal: fall back to base summary
    console.warn('[orchestrator] OpenAI summary failed', error);
  }

  return baseSummary;
}

function summarizeFromData(result: QueryResult, plan: Plan): string {
  const values = result.rows;
  if (!values.length) {
    return 'The query returned no rows.';
  }

  if (result.columns.length) {
    const metricIndex = findMetricColumnIndex(result.columns);
    const metrics = values
      .map((row) => Number(row[metricIndex]))
      .filter((value) => Number.isFinite(value));

    if (metrics.length) {
      const latest = metrics[metrics.length - 1];
      const avg = metrics.reduce((sum, value) => sum + value, 0) / metrics.length;
      const temporalIndex = findTemporalColumnIndex(result.columns);
      const assumption = plan.assumption ? ` ${plan.assumption}` : '';
      const rangeText = temporalIndex >= 0 ? formatDateRange(values, temporalIndex) : '';
      return `${plan.summary}${rangeText ? ` ${rangeText}` : ''} Latest value: ${formatNumber(latest)}. Average across ${metrics.length} points: ${formatNumber(avg)}.${assumption ? ` ${assumption}` : ''}`;
    }
  }

  return `${plan.summary}${plan.assumption ? ` ${plan.assumption}` : ''}`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: value < 10 ? 2 : 1
  }).format(value);
}

function findMetricColumnIndex(columns: string[]): number {
  const lower = columns.map((col) => col.toLowerCase());
  const metricKeywords = ['metric', 'count', 'value', 'amount', 'total', 'traffic', 'normalized', 'avg'];
  const match = lower.findIndex((col) => metricKeywords.some((keyword) => col.includes(keyword)));
  if (match >= 0) {
    return match;
  }
  if (columns.length > 1) {
    return 1;
  }
  return 0;
}

function findTemporalColumnIndex(columns: string[]): number {
  const lower = columns.map((col) => col.toLowerCase());
  return lower.findIndex((col) => /date|day|time|ts|dt/.test(col));
}

function formatDateRange(rows: any[][], temporalIndex: number): string {
  const values = rows
    .map((row) => row[temporalIndex])
    .filter((value) => value !== null && value !== undefined);

  if (!values.length) {
    return '';
  }

  const parsedDates = values
    .map((value) => parseTemporalValue(value))
    .filter((value): value is Date => value !== null)
    .sort((a, b) => Number(a) - Number(b));

  if (!parsedDates.length) {
    return '';
  }

  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const start = formatter.format(parsedDates[0]);
  const end = formatter.format(parsedDates[parsedDates.length - 1]);
  if (start === end) {
    return ` (for ${start})`;
  }
  return ` (covering ${start} to ${end})`;
}

function parseTemporalValue(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'number') {
    return new Date(value);
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return null;
}

type OpenAiSummaryInput = {
  apiKey: string;
  plan: Plan;
  result: QueryResult;
  model?: string;
};

async function callOpenAiSummary({ apiKey, plan, result, model }: OpenAiSummaryInput): Promise<string | null> {
  if (typeof fetch !== 'function') {
    return null;
  }
  const endpoint = 'https://api.openai.com/v1/responses';
  const body = {
    model: model || process.env.OPENAI_MODEL || 'gpt-5-nano-2025-08-07',
    input: [
      {
        role: 'system',
        content: 'Summarize the analysis for an analytics stakeholder in two concise sentences.'
      },
      {
        role: 'user',
        content: `Plan summary: ${plan.summary}. Assumption: ${plan.assumption ?? 'n/a'}. First five rows: ${JSON.stringify(result.rows.slice(0, 5))}.`
      }
    ]
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as { output_text?: string };
  return data.output_text ?? null;
}

function sanitize(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
