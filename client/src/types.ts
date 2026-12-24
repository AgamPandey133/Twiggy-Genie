export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const DIET_LABELS: Record<Diet, string> = {
  jain: 'Jain',
  veg: 'Veg',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-Veg',
};

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'eval';
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  address: {
    line1: string;
    city: string;
    lat: number;
    lng: number;
  };
}

export interface CartItem {
  dishId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  spiceLevel: number;
  prepMinutes: number;
}

export interface Cart {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantOpen: boolean | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  etaMinutes: number | null;
  distanceKm: number | null;
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  updatedAt: string | null;
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
  deliveryAddress: {
    line1: string;
    city: string;
    lat: number;
    lng: number;
  };
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  warnings: string[];
}

export interface Order {
  orderId: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  etaMinutes: number;
  status: OrderStatus;
  statusHistory: Array<{
    status: OrderStatus;
    at: string;
    note?: string;
  }>;
  deliveryAddress: {
    line1: string;
    city: string;
    lat: number;
    lng: number;
  } | null;
  confirmationId: string;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  isError?: boolean;
  durationMs?: number;
  summary?: string;
  data?: unknown;
  status?: 'running' | 'done';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallTrace[];
  preview?: OrderPreview;
  order?: Order;
  meta?: {
    provider?: string;
    model?: string;
    latencyMs?: number;
    totalTokens?: number;
  };
  createdAt?: string;
}

export interface ConversationSummary {
  conversationId: string;
  title: string;
  messageCount: number;
  updatedAt: string;
}

export interface UserPreferences {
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
