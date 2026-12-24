import { Sparkles } from 'lucide-react';
import type { ChatMessage, OrderPreview, OrderStatus } from '../types';
import { OrderPreviewCard } from './OrderPreviewCard';
import { OrderTrackerCard } from './OrderTrackerCard';
import { ToolTrace } from './ToolTrace';

interface ChatMessageBubbleProps {
  token: string;
  message: ChatMessage;
  busy: boolean;
  onConfirmPreview: (preview: OrderPreview) => void;
  onCancelPreview: () => void;
  onCancelOrder: (orderId: string) => void;
  onOrderStatusChanged: (orderId: string, status: OrderStatus) => void;
}

function renderInlineFormatting(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-stone-100 text-stone-800 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="text-orange-500 font-bold">•</span>
              <span>{renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export function ChatMessageBubble({
  token,
  message,
  busy,
  onConfirmPreview,
  onCancelPreview,
  onCancelOrder,
  onOrderStatusChanged,
}: ChatMessageBubbleProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] sm:max-w-[70%] rounded-2xl rounded-tr-sm bg-orange-600 text-white px-4 py-2.5 text-sm shadow-sm">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-xl bg-stone-900 text-orange-400 flex items-center justify-center shrink-0 mt-0.5">
        <Sparkles className="w-3.5 h-3.5" />
      </div>
      <div className="flex-1 min-w-0 max-w-[88%] sm:max-w-[80%]">
        {message.toolCalls && message.toolCalls.length > 0 && (
          <ToolTrace toolCalls={message.toolCalls} />
        )}

        {(message.content || (!message.toolCalls?.length && busy)) && (
          <div className="rounded-2xl rounded-tl-sm bg-white border border-stone-200 px-4 py-3 text-sm text-stone-800 shadow-xs">
            {message.content ? (
              <FormattedText text={message.content} />
            ) : (
              <span className="text-stone-400 text-xs">Thinking…</span>
            )}
          </div>
        )}

        {message.preview && (
          <OrderPreviewCard
            preview={message.preview}
            disabled={busy}
            onConfirm={onConfirmPreview}
            onCancel={onCancelPreview}
          />
        )}

        {message.order && (
          <OrderTrackerCard
            token={token}
            initialOrder={message.order}
            onCancelOrder={onCancelOrder}
            onOrderStatusChanged={onOrderStatusChanged}
          />
        )}

        {message.meta?.latencyMs !== undefined && (
          <p className="mt-1 px-1 text-[10px] text-stone-400 tabular-nums">
            {message.meta.provider} • {(message.meta.latencyMs / 1000).toFixed(1)}s
            {message.meta.totalTokens ? ` • ${message.meta.totalTokens} tokens` : ''}
          </p>
        )}
      </div>
    </div>
  );
}
