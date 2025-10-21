import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import { z } from 'zod';

export type QueryResult = {
  columns: string[];
  rows: any[][];
};

export type SnowflakeExecutor = (sql: string) => Promise<QueryResult>;

export type SnowflakeMcpClientOptions = {
  configPath?: string;
  execute?: SnowflakeExecutor;
  logger?: (message: string) => void;
};

const ConfigSchema = z
  .object({
    adapterModule: z.string().optional(),
    executeMethod: z.string().optional(),
    options: z.record(z.any()).optional()
  })
  .optional();

export class SnowflakeMcpClient {
  private adapterPromise: Promise<SnowflakeExecutor> | null = null;

  constructor(private readonly options: SnowflakeMcpClientOptions = {}) {}

  async query(sql: string): Promise<QueryResult> {
    const adapter = await this.loadAdapter();
    return adapter(sql);
  }

  private async loadAdapter(): Promise<SnowflakeExecutor> {
    if (this.options.execute) {
      return this.options.execute;
    }

    if (!this.adapterPromise) {
      this.adapterPromise = this.bootstrapAdapter();
    }

    return this.adapterPromise;
  }

  private async bootstrapAdapter(): Promise<SnowflakeExecutor> {
    const { configPath } = this.options;
    if (!configPath) {
      this.log('No MCP config path provided, using in-memory stub.');
      return async (sql) => this.buildStubResult(sql);
    }

    try {
      const resolved = path.isAbsolute(configPath)
        ? configPath
        : path.resolve(process.cwd(), configPath);
      const contents = await fs.readFile(resolved, 'utf-8');
      const parsed = ConfigSchema.parse(JSON.parse(contents));

      if (parsed?.adapterModule) {
        let modulePath = path.isAbsolute(parsed.adapterModule)
          ? parsed.adapterModule
          : path.resolve(path.dirname(resolved), parsed.adapterModule);

        modulePath = await resolveAdapterModulePath(modulePath);
        if (!(await fileExists(modulePath))) {
          const error = new Error(`Adapter module not found at ${modulePath}`);
          this.log(error.message);
          throw error;
        }

        // Dynamic import stays lazy so the dependency is optional.
        const importedModule = await import(pathToModuleSpecifier(modulePath));
        const methodName = parsed.executeMethod ?? 'createSnowflakeExecutor';
        const factory = importedModule[methodName];
        if (typeof factory === 'function') {
          const adapterOptions = { ...(parsed.options ?? {}) };
          if (this.options.logger && !('logger' in adapterOptions)) {
            adapterOptions.logger = this.options.logger;
          }
          const executor = await factory(adapterOptions);
          if (typeof executor === 'function') {
            this.log(`Using adapter from ${modulePath}.${methodName}`);
            return executor;
          }
        }
        const error = new Error(`Adapter module ${modulePath} did not export a callable executor.`);
        this.log(error.message);
        throw error;
      }

      const error = new Error('MCP config present but no adapter resolved.');
      this.log(error.message);
      throw error;
    } catch (error) {
      this.log(`Failed to initialize Snowflake MCP client (${(error as Error).message}).`);
      throw new Error(`Failed to initialize Snowflake MCP client: ${(error as Error).message}`);
    }

    throw new Error('Unexpected Snowflake MCP initialization state.');
  }


  private buildStubResult(sql: string): QueryResult {
    const heuristic = sql.toLowerCase();
    if (heuristic.includes('date') || heuristic.includes('day') || heuristic.includes('date_trunc')) {
      return {
        columns: ['date', 'metric'],
        rows: this.generateTimeSeriesRows(sql)
      };
    }

    return {
      columns: ['label', 'metric'],
      rows: this.generateRankingRows(sql)
    };
  }

  private generateTimeSeriesRows(sql: string): any[][] {
    const today = new Date();
    const days = 14;
    const hash = crypto.createHash('sha1').update(sql).digest('hex');
    const modifier = parseInt(hash.slice(0, 6), 16) % 50;
    const rows: any[][] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const base = 120 + modifier;
      const seasonal = 30 * Math.sin((i / days) * Math.PI * 2);
      const noise = (parseInt(hash.slice(6 + i, 8 + i), 16) % 20) - 10;
      const metric = Math.max(20, Math.round(base + seasonal + noise));
      rows.push([date.toISOString().slice(0, 10), metric]);
    }
    return rows;
  }

  private generateRankingRows(sql: string): any[][] {
    const hash = crypto.createHash('sha1').update(sql).digest('hex');
    const items = 5;
    const rows: any[][] = [];
    for (let i = 0; i < items; i += 1) {
      const label = `Item ${i + 1}`;
      const value = 1000 - i * 123 + (parseInt(hash.slice(i * 2, i * 2 + 4), 16) % 100);
      rows.push([label, Math.max(10, value)]);
    }
    return rows;
  }

  private log(message: string) {
    if (this.options.logger) {
      this.options.logger(`[SnowflakeMcpClient] ${message}`);
    }
  }
}

async function resolveAdapterModulePath(modulePath: string): Promise<string> {
  const serverSegment = `${path.sep}server${path.sep}`;
  const candidates: string[] = [];

  if (modulePath.includes(serverSegment)) {
    const distCandidate = modulePath
      .replace(serverSegment, `${path.sep}dist-server${path.sep}`)
      .replace(/\.ts$/, '.js');
    candidates.push(distCandidate);
  }

  if (modulePath.endsWith('.ts')) {
    candidates.push(modulePath.replace(/\.ts$/, '.js'));
  }

  candidates.push(modulePath);

  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }

  return modulePath;
}

async function fileExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate);
    return true;
  } catch {
    return false;
  }
}

function pathToModuleSpecifier(modulePath: string): string {
  if (modulePath.startsWith('file://')) {
    return modulePath;
  }
  if (path.isAbsolute(modulePath)) {
    return pathToFileURL(modulePath).href;
  }
  return modulePath;
}
