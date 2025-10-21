declare module '@modelcontextprotocol/sdk/client/stdio.js' {
  export type StdioClientTransportOptions = {
    command: string;
    args?: string[];
    env?: Record<string, string>;
  };

  export class StdioClientTransport {
    constructor(options: StdioClientTransportOptions);
    close(): Promise<void>;
  }
}
