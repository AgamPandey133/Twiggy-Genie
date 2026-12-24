import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Wrench,
} from 'lucide-react';
import type { ToolCallTrace } from '../types';

interface ToolTraceProps {
  toolCalls: ToolCallTrace[];
}

export function ToolTrace({ toolCalls }: ToolTraceProps) {
  const [open, setOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  if (toolCalls.length === 0) return null;

  const hasError = toolCalls.some((t) => t.isError);
  const isRunning = toolCalls.some((t) => t.status === 'running');

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="mb-2.5 rounded-xl border border-stone-200 bg-stone-50/80 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-stone-100/70 transition cursor-pointer"
      >
        <span className="flex items-center gap-2 text-stone-700 font-medium">
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 text-orange-600 animate-spin" />
          ) : hasError ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
          ) : (
            <Wrench className="w-3.5 h-3.5 text-stone-500" />
          )}
          <span>
            {toolCalls.length} MCP tool call{toolCalls.length === 1 ? '' : 's'}
          </span>
          {hasError && (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
              Guardrail / Error
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-stone-500" />
        )}
      </button>

      {open && (
        <div className="border-t border-stone-200 divide-y divide-stone-200/70 bg-white">
          {toolCalls.map((tc) => {
            const expanded = expandedIds.has(tc.id);
            return (
              <div key={tc.id} className="px-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() => toggleItem(tc.id)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {tc.status === 'running' ? (
                      <Loader2 className="w-3.5 h-3.5 text-orange-500 animate-spin shrink-0" />
                    ) : tc.isError ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <code className="font-mono text-[11px] font-semibold text-stone-800">
                      {tc.name}
                    </code>
                    {tc.summary && (
                      <span className="text-stone-500 truncate">{tc.summary}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-stone-400 tabular-nums shrink-0">
                    {tc.durationMs !== undefined ? `${tc.durationMs}ms` : '…'}
                  </span>
                </button>

                {expanded && (
                  <div className="mt-2 space-y-2 pl-5">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-0.5">
                        Arguments
                      </p>
                      <pre className="text-[11px] bg-stone-50 border border-stone-200 rounded-lg p-2 overflow-x-auto text-stone-700 thin-scrollbar">
                        {JSON.stringify(tc.args ?? {}, null, 2)}
                      </pre>
                    </div>
                    {tc.data !== undefined && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mb-0.5">
                          Result
                        </p>
                        <pre className="text-[11px] bg-stone-50 border border-stone-200 rounded-lg p-2 max-h-44 overflow-auto text-stone-700 thin-scrollbar">
                          {JSON.stringify(tc.data, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
