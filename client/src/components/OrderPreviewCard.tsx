import { AlertTriangle, Clock, MapPin, ShieldAlert } from 'lucide-react';
import type { OrderPreview } from '../types';

interface OrderPreviewCardProps {
  preview: OrderPreview;
  disabled?: boolean;
  onConfirm: (preview: OrderPreview) => void;
  onCancel: () => void;
}

export function OrderPreviewCard({
  preview,
  disabled,
  onConfirm,
  onCancel,
}: OrderPreviewCardProps) {
  const expiresLabel = new Date(preview.expiresAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="mt-3 rounded-2xl border border-orange-200 bg-white shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-orange-50/70 border-b border-orange-100 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
            Order Preview
          </p>
          <p className="text-sm font-bold text-stone-900">{preview.restaurantName}</p>
        </div>
        <span className="text-[11px] font-mono text-stone-500 bg-white border border-stone-200 px-2 py-0.5 rounded-md">
          {preview.confirmationId}
        </span>
      </div>

      <div className="p-4 space-y-3 text-sm">
        <div className="divide-y divide-stone-100">
          {preview.items.map((item) => (
            <div key={item.dishId} className="flex justify-between py-1.5 text-xs">
              <span className="text-stone-700">
                <span className="font-semibold text-stone-900">{item.quantity}×</span> {item.name}
              </span>
              <span className="font-medium text-stone-800 tabular-nums">₹{item.lineTotal}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-stone-100 pt-2.5 space-y-1 text-xs text-stone-600 tabular-nums">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>₹{preview.subtotal}</span>
          </div>
          <div className="flex justify-between">
            <span>Delivery fee</span>
            <span>{preview.deliveryFee === 0 ? 'FREE' : `₹${preview.deliveryFee}`}</span>
          </div>
          <div className="flex justify-between">
            <span>Taxes (5% GST)</span>
            <span>₹{preview.tax}</span>
          </div>
          <div className="flex justify-between text-sm font-bold text-stone-900 pt-1.5 border-t border-stone-100">
            <span>Total</span>
            <span>₹{preview.total}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-[11px] text-stone-600 bg-stone-50 rounded-lg px-3 py-2">
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-stone-400" />
            ETA {preview.etaMinutes} min ({preview.distanceKm} km)
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-stone-400" />
            {preview.deliveryAddress.line1}, {preview.deliveryAddress.city}
          </span>
        </div>

        {preview.requiresHighValueConfirm && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>
              <strong>High-value order (&gt; ₹2,000):</strong> Please double-check and give an
              explicit second confirmation before placing.
            </span>
          </div>
        )}

        {!preview.requiresHighValueConfirm && preview.exceedsUserBudget && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>This total exceeds your default profile budget.</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-stone-400">Expires at {expiresLabel}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onConfirm(preview)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 transition cursor-pointer ${
                preview.requiresHighValueConfirm
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-orange-600 hover:bg-orange-700'
              }`}
            >
              {preview.requiresHighValueConfirm
                ? `Yes, confirm ₹${preview.total} order`
                : `Yes, place order (₹${preview.total})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
