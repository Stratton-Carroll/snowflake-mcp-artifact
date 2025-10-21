import { FormEvent, KeyboardEvent, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';
import { Artifact, ChatMessage } from '../types';

type ChatWindowProps = {
  messages: (ChatMessage & { artifacts?: Artifact[] })[];
  onSubmit: (message: string) => Promise<void>;
  isLoading: boolean;
};

export default function ChatWindow({ messages, onSubmit, isLoading }: ChatWindowProps) {
  const [draft, setDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = async (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      await submitDraft();
    }
  };

  const submitDraft = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      return;
    }
    setDraft('');
    await onSubmit(trimmed);
    textareaRef.current?.focus();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await submitDraft();
  };

  return (
    <div className="flex h-full flex-col border border-slate-800 bg-slate-900/40">
      <header className="border-b border-slate-800 px-4 py-3">
        <h1 className="text-lg font-semibold text-slate-50">Snowflake Assistant</h1>
        <p className="text-xs text-slate-400">Ask for insights and I will run a safe SELECT via Snowflake MCP.</p>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.map((message, index) => (
          <MessageBubble key={`${message.role}-${index}`} message={message} />
        ))}
        {isLoading && (
          <div className="text-xs text-slate-400">Working on it…</div>
        )}
      </div>
      <form onSubmit={handleSubmit} className="border-t border-slate-800 bg-slate-900 p-3">
        <textarea
          ref={textareaRef}
          className="h-24 w-full resize-none rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          placeholder="Ask about metrics, e.g. “daily revenue last 30 days”"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isLoading}
        />
        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
          <span>Shift+Enter for newline.</span>
          <button
            type="submit"
            className="rounded bg-sky-500 px-3 py-1 font-medium text-white hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-300 disabled:cursor-not-allowed disabled:bg-slate-600"
            disabled={isLoading}
          >
            {isLoading ? 'Running…' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}
