import { useState } from 'react';
import ChatWindow from './components/ChatWindow';
import ArtifactPane from './components/ArtifactPane';
import { postChat } from './lib/fetcher';
import { Artifact, AssistantPayload, ChatMessage } from './types';

type ConversationEntry = ChatMessage & { artifacts?: Artifact[] };

const INITIAL_ASSISTANT_MESSAGE: ConversationEntry = {
  role: 'assistant',
  content: 'Ask about metrics or trends and I will reach out to Snowflake via MCP with a safe SELECT query.'
};

export default function App() {
  const [messages, setMessages] = useState<ConversationEntry[]>([INITIAL_ASSISTANT_MESSAGE]);
  const [latestAssistant, setLatestAssistant] = useState<AssistantPayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (content: string) => {
    const userMessage: ConversationEntry = { role: 'user', content };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setIsLoading(true);

    try {
      const payload = await postChat(nextMessages.map(({ role, content: messageContent }) => ({ role, content: messageContent })));
      const assistantMessage: ConversationEntry = {
        role: 'assistant',
        content: payload.text,
        artifacts: payload.artifacts ?? []
      };
      setMessages((current) => [...current, assistantMessage]);
      setLatestAssistant(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Request failed';
      const assistantMessage: ConversationEntry = {
        role: 'assistant',
        content: `That request failed: ${message}`
      };
      setMessages((current) => [...current, assistantMessage]);
      setLatestAssistant({ role: 'assistant', text: assistantMessage.content, artifacts: [] });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid h-full gap-4 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <ChatWindow messages={messages} onSubmit={handleSubmit} isLoading={isLoading} />
      <div className="flex h-full flex-col rounded-lg border border-slate-800 bg-slate-900/50 p-4">
        <h2 className="mb-3 text-base font-semibold text-slate-100">Artifacts</h2>
        <div className="flex-1 overflow-y-auto">
          <ArtifactPane
            summary={latestAssistant?.text}
            artifacts={latestAssistant?.artifacts ?? []}
            executedSql={latestAssistant?.executedSql}
          />
        </div>
      </div>
    </div>
  );
}
