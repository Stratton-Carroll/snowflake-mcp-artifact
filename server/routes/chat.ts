import { Router } from 'express';
import { z } from 'zod';
import { runOrchestrator } from '../lib/orchestrator.js';
import { SnowflakeMcpClient } from '../lib/snowflakeMcpClient.js';
import { ChatMessage } from '../types.js';

const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().min(1)
      })
    )
    .min(1)
});

export function createChatRouter(options: {
  snowflake: SnowflakeMcpClient;
  defaultLimit?: number;
  openAiKey?: string;
}) {
  const router = Router();

  router.post('/', async (req, res) => {
    try {
      const { messages } = ChatRequestSchema.parse(req.body);
      const payload = await runOrchestrator(messages as ChatMessage[], {
        snowflake: options.snowflake,
        defaultLimit: options.defaultLimit,
        openAiKey: options.openAiKey
      });
      res.json(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid request';
      res.status(400).json({
        role: 'assistant',
        text: `Request failed: ${message}`,
        artifacts: []
      });
    }
  });

  return router;
}
