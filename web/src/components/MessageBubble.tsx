import { Artifact, ChatMessage } from '../types';

type MessageBubbleProps = {
  message: ChatMessage & { artifacts?: Artifact[] };
};

export default function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-xl rounded-lg px-4 py-3 text-sm shadow-sm ${
          isUser ? 'bg-sky-500 text-white' : 'border border-slate-700 bg-slate-800/80 text-slate-100'
        }`}
      >
        <div className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</div>
      </div>
    </div>
  );
}
