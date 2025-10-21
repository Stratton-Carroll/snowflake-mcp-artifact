export type ChartArtifact = {
  kind: 'chart';
  library: 'vega-lite';
  spec: Record<string, any>;
  meta?: { title?: string; notes?: string };
};

export type TableArtifact = {
  kind: 'table';
  columns: string[];
  rows: any[][];
  meta?: { title?: string; notes?: string };
};

export type Artifact = ChartArtifact | TableArtifact;

export type AssistantPayload = {
  role: 'assistant';
  text: string;
  artifacts?: Artifact[];
  executedSql?: string;
};

export type ChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string;
};
