import { AlertTriangle, Clock, Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from 'lucide-react';
import type { Cart } from '../types';

interface CartPanelProps {
  cart: Cart;
  busy: boolean;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
}

export function CartPanel({
  cart,
  busy,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
}: CartPanelProps) {
  const freeDeliveryGap = Math.max(0, 499 - cart.subtotal);

  return (
    <div className="h-full flex flex-col bg-white border-l border-stone-200">
      <div className="px-4 py-3.5 border-b border-stone-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-orange-600" />
          <h2 className="text-sm font-bold text-stone-900">Live Cart</h2>
          {cart.itemCount > 0 && (
            <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-orange-100 text-orange-700 tabular-nums">
              {cart.itemCount}
            </span>
          )}
        </div>
        {cart.items.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={onClearCart}
            className="text-xs text-stone-400 hover:text-red-600 flex items-center gap-1 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {cart.items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-stone-100 flex items-center justify-center mb-3">
            <ShoppingBag className="w-5 h-5 text-stone-400" />
          </div>
          <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
          <p className="text-xs text-stone-400 mt-1 max-w-[200px]">
            Ask Genie for something spicy, Jain, or under your budget to start adding dishes.
          </p>
        </div>
      ) : (
        <>
          <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-100">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-stone-900 truncate">{cart.restaurantName}</p>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                  cart.restaurantOpen === false
                    ? 'bg-red-100 text-red-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {cart.restaurantOpen === false ? 'Closed' : 'Open'}
              </span>
            </div>
            {cart.etaMinutes !== null && (
              <p className="text-[11px] text-stone-500 mt-0.5 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                ETA {cart.etaMinutes} min
                {cart.distanceKm !== null ? ` • ${cart.distanceKm} km` : ''}
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto thin-scrollbar p-4 space-y-3">
            {cart.items.map((item) => (
              <div
                key={item.dishId}
                className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        item.vegType === 'veg'
                          ? 'bg-emerald-600'
                          : item.vegType === 'egg'
                            ? 'bg-amber-500'
                            : 'bg-red-600'
                      }`}
                    />
                    <p className="text-xs font-semibold text-stone-900 truncate">{item.name}</p>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5 pl-3.5 tabular-nums">
                    ₹{item.unitPrice} each
                    {item.jainFriendly ? ' • Jain' : ''}
                    {item.spiceLevel > 0 ? ` • Spice ${item.spiceLevel}/5` : ''}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="flex items-center border border-stone-200 rounded-lg overflow-hidden bg-stone-50">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                      className="p-1 text-stone-600 hover:bg-stone-200/70 disabled:opacity-40 cursor-pointer"
                      aria-label={`Decrease ${item.name}`}
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-2 text-xs font-semibold tabular-nums text-stone-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                      className="p-1 text-stone-600 hover:bg-stone-200/70 disabled:opacity-40 cursor-pointer"
                      aria-label={`Increase ${item.name}`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-xs font-semibold text-stone-800 tabular-nums">
                    ₹{item.lineTotal}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-stone-200 p-4 space-y-3 bg-stone-50/50">
            {freeDeliveryGap > 0 ? (
              <p className="text-[11px] text-stone-500 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5">
                Add <strong className="text-stone-800 tabular-nums">₹{freeDeliveryGap}</strong> more
                for free delivery (free at ₹499).
              </p>
            ) : (
              <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 font-medium">
                Free delivery unlocked!
              </p>
            )}

            {cart.requiresHighValueConfirm && (
              <div className="flex items-start gap-2 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Total &gt; ₹2,000 requires second confirmation.</span>
              </div>
            )}

            {!cart.requiresHighValueConfirm && cart.exceedsUserBudget && (
              <div className="flex items-start gap-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Above your default budget.</span>
              </div>
            )}

            <div className="space-y-1 text-xs text-stone-600 tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span>{cart.deliveryFee === 0 ? 'FREE' : `₹${cart.deliveryFee}`}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span>₹{cart.tax}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 pt-1.5 border-t border-stone-200">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || cart.restaurantOpen === false}
              onClick={onPreviewOrder}
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              Preview Order
            </button>
          </div>
        </>
      )}
    </div>
  );
}
