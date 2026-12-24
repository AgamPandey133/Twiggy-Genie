import { Package, X } from 'lucide-react';
import type { Order } from '../types';

interface OrdersModalProps {
  orders: Order[];
  onClose: () => void;
  onCancelOrder: (orderId: string) => void;
}

export function OrdersModal({ orders, onClose, onCancelOrder }: OrdersModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-orange-600" />
            <h3 className="text-sm font-bold text-stone-900">Your Orders</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scrollbar p-5 space-y-3">
          {orders.length === 0 ? (
            <p className="text-sm text-stone-500 text-center py-8">No orders yet.</p>
          ) : (
            orders.map((o) => {
              const canCancel = o.status === 'PLACED' || o.status === 'ACCEPTED';
              return (
                <div
                  key={o.orderId}
                  className="rounded-xl border border-stone-200 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-stone-900">{o.restaurantName}</p>
                      <p className="text-[11px] font-mono text-stone-400">{o.orderId}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        o.status === 'CANCELLED'
                          ? 'bg-red-100 text-red-700'
                          : o.status === 'DELIVERED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <p className="text-stone-600">
                    {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                  </p>
                  <div className="flex items-center justify-between pt-1.5 border-t border-stone-100">
                    <span className="font-semibold text-stone-900 tabular-nums">
                      ₹{o.total} • {new Date(o.createdAt).toLocaleString()}
                    </span>
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => onCancelOrder(o.orderId)}
                        className="text-red-600 hover:underline font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
