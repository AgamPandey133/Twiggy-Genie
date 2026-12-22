import { EventEmitter } from 'node:events';
import { env } from '../config/env.js';
import { OrderModel, type OrderDoc } from '../models/index.js';
import type { OrderStatus } from '../utils/constants.js';

export const NEXT_ORDER_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'PREPARING',
  PREPARING: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
};

export const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
]);

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed successfully.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled.',
};

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

let simulatorTimer: NodeJS.Timeout | null = null;

export async function advanceOrderIfDue(
  order: OrderDoc & { save: () => Promise<OrderDoc> },
  now: Date = new Date(),
  tickMs: number = env.ORDER_TICK_MS,
): Promise<boolean> {
  let changed = false;

  while (order.nextTickAt && order.nextTickAt.getTime() <= now.getTime()) {
    const nextStatus = NEXT_ORDER_STATUS[order.status];
    if (!nextStatus) {
      order.nextTickAt = null;
      changed = true;
      break;
    }

    const transitionTime = new Date(order.nextTickAt.getTime());
    order.status = nextStatus;
    order.statusHistory.push({
      status: nextStatus,
      at: transitionTime,
      note: STATUS_NOTES[nextStatus],
    });
    order.nextTickAt = NEXT_ORDER_STATUS[nextStatus]
      ? new Date(transitionTime.getTime() + tickMs)
      : null;
    changed = true;
  }

  if (changed) {
    await order.save();
    orderEvents.emit('status', {
      orderId: order.orderId,
      userId: order.userId.toString(),
      status: order.status,
      statusHistory: order.statusHistory,
      etaMinutes: order.etaMinutes,
      updatedAt: new Date().toISOString(),
    });
  }

  return changed;
}

export async function processDueOrders(now: Date = new Date()): Promise<number> {
  const dueOrders = await OrderModel.find({
    status: { $in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
    nextTickAt: { $lte: now },
  }).limit(100);

  let updatedCount = 0;
  for (const order of dueOrders) {
    if (await advanceOrderIfDue(order, now)) {
      updatedCount += 1;
    }
  }
  return updatedCount;
}

export function startOrderSimulator(intervalMs: number = env.ORDER_TICK_MS): void {
  if (simulatorTimer) return;
  const pollEvery = Math.max(1000, Math.min(intervalMs, 5000));
  simulatorTimer = setInterval(() => {
    void processDueOrders().catch((err) => {
      console.error('Order simulator tick error:', err);
    });
  }, pollEvery);
  simulatorTimer.unref?.();
}

export function stopOrderSimulator(): void {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}
