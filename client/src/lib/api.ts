import type {
  Cart,
  ConversationSummary,
  Diet,
  Order,
  OrderPreview,
  OrderStatus,
  ToolCallTrace,
  UserPreferences,
  UserProfile,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    const code = data?.error?.code ?? 'API_ERROR';
    const message = data?.error?.message ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }

  return data as T;
}

export async function signup(payload: {
  email: string;
  password: string;
  name: string;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  address: { line1: string; city: string };
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/signup', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function login(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logout(token: string): Promise<void> {
  await apiFetch('/api/auth/logout', token, { method: 'POST' });
}

export async function getProfile(token: string): Promise<UserProfile> {
  const data = await apiFetch<{ profile: UserProfile }>('/api/profile', token);
  return data.profile;
}

export async function updateProfile(
  token: string,
  payload: {
    name?: string;
    diet?: Diet;
    allergens?: string[];
    defaultBudget?: number;
    address?: { line1?: string; city?: string };
  },
): Promise<UserProfile> {
  const data = await apiFetch<{ profile: UserProfile }>('/api/profile', token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.profile;
}

export async function getCart(token: string): Promise<Cart> {
  const data = await apiFetch<{ cart: Cart }>('/api/cart', token);
  return data.cart;
}

export async function updateCartItemQty(
  token: string,
  dishId: string,
  quantity: number,
): Promise<Cart> {
  const data = await apiFetch<{ cart: Cart }>(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    },
  );
  return data.cart;
}

export async function clearCart(token: string): Promise<Cart> {
  const data = await apiFetch<{ cart: Cart }>('/api/cart', token, { method: 'DELETE' });
  return data.cart;
}

export async function previewOrderApi(token: string): Promise<OrderPreview> {
  const data = await apiFetch<{ preview: OrderPreview }>('/api/orders/preview', token, {
    method: 'POST',
  });
  return data.preview;
}

export async function placeOrderApi(
  token: string,
  payload: { confirmationId: string; confirmHighValue?: boolean },
): Promise<Order> {
  const data = await apiFetch<{ order: Order }>('/api/orders', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.order;
}

export async function listOrders(token: string): Promise<Order[]> {
  const data = await apiFetch<{ orders: Order[] }>('/api/orders', token);
  return data.orders;
}

export async function cancelOrderApi(
  token: string,
  orderId: string,
  reason?: string,
): Promise<Order> {
  const data = await apiFetch<{ order: Order }>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
  );
  return data.order;
}

export async function getPreferences(token: string): Promise<UserPreferences> {
  const data = await apiFetch<{ preferences: UserPreferences }>('/api/chat/preferences', token);
  return data.preferences;
}

export async function listConversations(token: string): Promise<ConversationSummary[]> {
  const data = await apiFetch<{ conversations: ConversationSummary[] }>(
    '/api/chat/conversations',
    token,
  );
  return data.conversations;
}

export async function getConversation(
  token: string,
  conversationId: string,
): Promise<{
  conversationId: string;
  title: string;
  messages: Array<{
    role: 'user' | 'assistant' | 'tool';
    content: string;
    toolCalls?: ToolCallTrace[];
    createdAt?: string;
  }>;
}> {
  const data = await apiFetch<{
    conversation: {
      conversationId: string;
      title: string;
      messages: Array<{
        role: 'user' | 'assistant' | 'tool';
        content: string;
        toolCalls?: ToolCallTrace[];
        createdAt?: string;
      }>;
    };
  }>(`/api/chat/conversations/${encodeURIComponent(conversationId)}`, token);
  return data.conversation;
}

export async function deleteConversation(token: string, conversationId: string): Promise<void> {
  await apiFetch(`/api/chat/conversations/${encodeURIComponent(conversationId)}`, token, {
    method: 'DELETE',
  });
}

async function consumeSseStream(
  res: Response,
  onEvent: (event: string, data: Record<string, unknown>) => void,
): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex = buffer.indexOf('\n\n');
    while (sepIndex !== -1) {
      const rawBlock = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      sepIndex = buffer.indexOf('\n\n');

      const lines = rawBlock.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        onEvent(eventName, parsed);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

export interface StreamChatCallbacks {
  onConversation?: (conversationId: string, title: string) => void;
  onToolStart?: (tool: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolEnd?: (tool: ToolCallTrace) => void;
  onCartUpdate?: (cart: Cart) => void;
  onPreview?: (preview: OrderPreview) => void;
  onOrderUpdate?: (order: Order) => void;
  onToken?: (text: string) => void;
  onDone?: (payload: {
    conversationId: string;
    message: string;
    toolCalls: ToolCallTrace[];
    provider: string;
    model: string;
    latencyMs: number;
    totalTokens: number;
  }) => void;
  onError?: (code: string, message: string) => void;
}

export async function streamChat(
  token: string,
  payload: { message: string; conversationId?: string },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = `Chat request failed (${res.status})`;
    let code = 'CHAT_ERROR';
    try {
      const parsed = JSON.parse(text);
      code = parsed?.error?.code ?? code;
      message = parsed?.error?.message ?? message;
    } catch {
      // use fallback
    }
    callbacks.onError?.(code, message);
    return;
  }

  await consumeSseStream(res, (event, data) => {
    switch (event) {
      case 'conversation':
        callbacks.onConversation?.(String(data.conversationId ?? ''), String(data.title ?? ''));
        break;
      case 'tool_start':
        callbacks.onToolStart?.({
          id: String(data.id ?? ''),
          name: String(data.name ?? ''),
          args: (data.args as Record<string, unknown>) ?? {},
        });
        break;
      case 'tool_end':
        callbacks.onToolEnd?.({
          id: String(data.id ?? ''),
          name: String(data.name ?? ''),
          args: (data.args as Record<string, unknown>) ?? {},
          isError: Boolean(data.isError),
          durationMs: Number(data.durationMs ?? 0),
          summary: String(data.summary ?? ''),
          data: data.data,
          status: 'done',
        });
        break;
      case 'cart_update':
        if (data.cart) callbacks.onCartUpdate?.(data.cart as Cart);
        break;
      case 'preview':
        if (data.preview) callbacks.onPreview?.(data.preview as OrderPreview);
        break;
      case 'order_update':
        if (data.order) callbacks.onOrderUpdate?.(data.order as Order);
        break;
      case 'token':
        callbacks.onToken?.(String(data.text ?? ''));
        break;
      case 'done': {
        const usage = data.usage as { totalTokens?: number } | undefined;
        callbacks.onDone?.({
          conversationId: String(data.conversationId ?? ''),
          message: String(data.message ?? ''),
          toolCalls: (data.toolCalls as ToolCallTrace[]) ?? [],
          provider: String(data.provider ?? ''),
          model: String(data.model ?? ''),
          latencyMs: Number(data.latencyMs ?? 0),
          totalTokens: Number(usage?.totalTokens ?? 0),
        });
        break;
      }
      case 'error':
        callbacks.onError?.(String(data.code ?? 'CHAT_ERROR'), String(data.message ?? 'Error'));
        break;
      default:
        break;
    }
  });
}

export async function streamOrderStatus(
  token: string,
  orderId: string,
  onStatus: (update: {
    orderId: string;
    status: OrderStatus;
    statusHistory: Array<{ status: OrderStatus; at: string; note?: string }>;
    etaMinutes: number;
    updatedAt: string;
  }) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(orderId)}/stream`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal,
  });

  if (!res.ok) return;

  await consumeSseStream(res, (event, data) => {
    if (event === 'status') {
      onStatus({
        orderId: String(data.orderId ?? orderId),
        status: data.status as OrderStatus,
        statusHistory:
          (data.statusHistory as Array<{ status: OrderStatus; at: string; note?: string }>) ?? [],
        etaMinutes: Number(data.etaMinutes ?? 0),
        updatedAt: String(data.updatedAt ?? ''),
      });
    }
  });
}
