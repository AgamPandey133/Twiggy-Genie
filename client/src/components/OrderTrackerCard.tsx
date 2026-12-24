import { useEffect, useState } from 'react';
import { Check, Package, XCircle } from 'lucide-react';
import { streamOrderStatus } from '../lib/api';
import type { Order, OrderStatus } from '../types';

const STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STEP_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

interface OrderTrackerCardProps {
  token: string;
  initialOrder: Order;
  onCancelOrder: (orderId: string) => void;
  onOrderStatusChanged?: (orderId: string, status: OrderStatus) => void;
}

export function OrderTrackerCard({
  token,
  initialOrder,
  onCancelOrder,
  onOrderStatusChanged,
}: OrderTrackerCardProps) {
  const [status, setStatus] = useState<OrderStatus>(initialOrder.status);
  const [etaMinutes, setEtaMinutes] = useState<number>(initialOrder.etaMinutes);

  useEffect(() => {
    setStatus(initialOrder.status);
  }, [initialOrder.status]);

  useEffect(() => {
    if (status === 'DELIVERED' || status === 'CANCELLED') return;
    const controller = new AbortController();
    void streamOrderStatus(
      token,
      initialOrder.orderId,
      (update) => {
        setStatus(update.status);
        setEtaMinutes(update.etaMinutes);
        onOrderStatusChanged?.(update.orderId, update.status);
      },
      controller.signal,
    ).catch(() => {});

    return () => controller.abort();
  }, [token, initialOrder.orderId, status === 'DELIVERED' || status === 'CANCELLED']);

  const currentIdx = STEPS.indexOf(status);
  const canCancel = status === 'PLACED' || status === 'ACCEPTED';

  return (
    <div className="mt-3 rounded-2xl border border-stone-200 bg-white shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-stone-50 border-b border-stone-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-orange-600" />
          <div>
            <p className="text-xs font-semibold text-stone-900">
              {initialOrder.restaurantName} •{' '}
              <span className="font-mono text-[11px] text-stone-500">{initialOrder.orderId}</span>
            </p>
            <p className="text-[11px] text-stone-500 tabular-nums">
              ₹{initialOrder.total} • ETA {etaMinutes} min
            </p>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            status === 'CANCELLED'
              ? 'bg-red-100 text-red-700'
              : status === 'DELIVERED'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-orange-100 text-orange-700'
          }`}
        >
          {STEP_LABELS[status]}
        </span>
      </div>

      <div className="p-4">
        {status === 'CANCELLED' ? (
          <div className="flex items-center gap-2 text-xs text-red-700">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>Order cancelled{initialOrder.cancelReason ? `: ${initialOrder.cancelReason}` : '.'}</span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1">
            {STEPS.map((step, idx) => {
              const completed = idx <= currentIdx;
              const isCurrent = idx === currentIdx;
              return (
                <div key={step} className="flex-1 flex flex-col items-center">
                  <div className="w-full flex items-center">
                    <div
                      className={`h-0.5 flex-1 ${
                        idx === 0 ? 'bg-transparent' : idx <= currentIdx ? 'bg-emerald-500' : 'bg-stone-200'
                      }`}
                    />
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                        completed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-200 text-stone-500'
                      } ${isCurrent ? 'ring-4 ring-emerald-100' : ''}`}
                    >
                      {completed ? <Check className="w-3 h-3" /> : idx + 1}
                    </div>
                    <div
                      className={`h-0.5 flex-1 ${
                        idx === STEPS.length - 1
                          ? 'bg-transparent'
                          : idx < currentIdx
                            ? 'bg-emerald-500'
                            : 'bg-stone-200'
                      }`}
                    />
                  </div>
                  <p
                    className={`mt-1.5 text-[10px] text-center ${
                      completed ? 'font-semibold text-stone-800' : 'text-stone-400'
                    }`}
                  >
                    {STEP_LABELS[step]}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {canCancel && (
          <div className="mt-3 pt-3 border-t border-stone-100 flex items-center justify-between">
            <span className="text-[11px] text-stone-500">Live updates via SSE</span>
            <button
              type="button"
              onClick={() => onCancelOrder(initialOrder.orderId)}
              className="text-xs font-medium text-red-600 hover:text-red-700 hover:underline cursor-pointer"
            >
              Cancel Order
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
