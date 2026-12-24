import { OrderModel } from '../models/index.js';

export interface UserPreferencesSummary {
  totalOrders: number;
  favoriteRestaurant: {
    restaurantId: string;
    restaurantName: string;
    orderCount: number;
  } | null;
  topDishes: Array<{
    dishId: string;
    name: string;
    restaurantId: string;
    restaurantName: string;
    count: number;
  }>;
  usualOrderPrompt: string | null;
  contextLine: string;
}

export async function getUserPreferences(userId: string): Promise<UserPreferencesSummary> {
  const orders = await OrderModel.find({
    userId,
    status: { $ne: 'CANCELLED' },
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  if (orders.length === 0) {
    return {
      totalOrders: 0,
      favoriteRestaurant: null,
      topDishes: [],
      usualOrderPrompt: null,
      contextLine: 'No past orders yet.',
    };
  }

  const restCounts = new Map<string, { restaurantId: string; restaurantName: string; orderCount: number }>();
  const dishCounts = new Map<
    string,
    { dishId: string; name: string; restaurantId: string; restaurantName: string; count: number }
  >();

  for (const order of orders) {
    const restEntry = restCounts.get(order.restaurantId) ?? {
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      orderCount: 0,
    };
    restEntry.orderCount += 1;
    restCounts.set(order.restaurantId, restEntry);

    for (const item of order.items) {
      const dishKey = `${order.restaurantId}:${item.dishId}`;
      const dishEntry = dishCounts.get(dishKey) ?? {
        dishId: item.dishId,
        name: item.name,
        restaurantId: order.restaurantId,
        restaurantName: order.restaurantName,
        count: 0,
      };
      dishEntry.count += item.quantity;
      dishCounts.set(dishKey, dishEntry);
    }
  }

  const favoriteRestaurant =
    [...restCounts.values()].sort((a, b) => b.orderCount - a.orderCount)[0] ?? null;
  const topDishes = [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3);

  const usualDish = topDishes[0];
  const usualOrderPrompt = usualDish
    ? `Order my usual: ${usualDish.name} from ${usualDish.restaurantName}`
    : null;

  const dishSummary = topDishes
    .map((d) => `${d.name} (${d.dishId}) from ${d.restaurantName} x${d.count}`)
    .join('; ');

  return {
    totalOrders: orders.length,
    favoriteRestaurant,
    topDishes,
    usualOrderPrompt,
    contextLine: favoriteRestaurant
      ? `Past non-cancelled orders: ${orders.length}. Favourite restaurant: ${favoriteRestaurant.restaurantName} (${favoriteRestaurant.restaurantId}, ${favoriteRestaurant.orderCount} orders). Top dishes: ${dishSummary}.`
      : 'No past orders yet.',
  };
}
