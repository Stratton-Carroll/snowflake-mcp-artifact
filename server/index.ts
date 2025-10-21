import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';
import { createChatRouter } from './routes/chat.js';
import { createMcpSnowflakeRouter } from './routes/mcp-snowflake.js';
import { SnowflakeMcpClient } from './lib/snowflakeMcpClient.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT ?? 8787);
const origin = ['http://localhost:5173'];

app.use(
  cors({
    origin,
    credentials: false,
    methods: ['POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    optionsSuccessStatus: 204
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(morgan('tiny'));

const snowflakeClient = new SnowflakeMcpClient({
  configPath: process.env.MCP_CONFIG_PATH,
  logger: (msg) => {
    if (process.env.NODE_ENV !== 'test') {
      console.info(msg);
    }
  }
});

app.use('/api/chat', createChatRouter({
  snowflake: snowflakeClient,
  defaultLimit: 500,
  openAiKey: process.env.OPENAI_API_KEY
}));

app.use('/api/mcp/snowflake', createMcpSnowflakeRouter({
  snowflake: snowflakeClient,
  defaultLimit: 500
}));

const distPath = path.resolve(process.cwd(), 'dist');
app.use(express.static(distPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    next();
    return;
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

export default app;
