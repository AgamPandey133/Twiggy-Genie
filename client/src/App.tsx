import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  LogOut,
  Menu,
  MessageSquarePlus,
  Mic,
  MicOff,
  Package,
  Send,
  Settings,
  ShoppingBag,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CartPanel } from './components/CartPanel';
import { ChatMessageBubble } from './components/ChatMessageBubble';
import { OrdersModal } from './components/OrdersModal';
import { ProfileModal } from './components/ProfileModal';
import { useVoice } from './hooks/useVoice';
import {
  cancelOrderApi,
  clearCart,
  deleteConversation,
  getCart,
  getConversation,
  getPreferences,
  getProfile,
  listConversations,
  listOrders,
  logout,
  previewOrderApi,
  streamChat,
  updateCartItemQty,
} from './lib/api';
import {
  DIET_LABELS,
  type Cart,
  type ChatMessage,
  type ConversationSummary,
  type Order,
  type OrderPreview,
  type OrderStatus,
  type ToolCallTrace,
  type UserPreferences,
  type UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

const EMPTY_CART: Cart = {
  restaurantId: null,
  restaurantName: null,
  restaurantOpen: null,
  items: [],
  itemCount: 0,
  subtotal: 0,
  deliveryFee: 0,
  tax: 0,
  total: 0,
  etaMinutes: null,
  distanceKm: null,
  requiresHighValueConfirm: false,
  exceedsUserBudget: false,
  updatedAt: null,
};

function getTimeOfDayGreeting(): { label: string; prompts: string[] } {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      label: 'Good morning',
      prompts: [
        'Quick South Indian breakfast under ₹300 in 30 minutes',
        'Something light and healthy for breakfast',
        'Bhai ek mild Jain breakfast dikhao',
        'Show me Chaat Hub 1 menu',
      ],
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      label: 'Good afternoon',
      prompts: [
        'Order something spicy under ₹300 that arrives in 30 minutes',
        'Light lunch matching my diet profile',
        'Order 10 paneer dishes for the office',
        'Bhai kuch tasty lunch ₹350 ke andar batao',
      ],
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      label: 'Good evening',
      prompts: [
        'Spicy street food snack under ₹250',
        'A dessert under ₹150 matching my profile',
        'Bhai kuch chatpata aur quick deliver hone wala batao',
        'Order 10 paneer dishes for the office',
      ],
    };
  }
  return {
    label: 'Late-night cravings',
    prompts: [
      'Order something spicy under ₹300 that arrives in 30 minutes',
      'Quick comfort dinner matching my profile',
      'Bhai raat ke liye kuch light aur fast delivery batao',
      'Show open restaurants near me',
    ],
  };
}

function extractCardsFromToolCalls(toolCalls?: ToolCallTrace[]): {
  preview?: OrderPreview;
  order?: Order;
} {
  let preview: OrderPreview | undefined;
  let order: Order | undefined;
  for (const tc of toolCalls ?? []) {
    if (tc.isError) continue;
    const data = tc.data as Record<string, unknown> | undefined;
    if (tc.name === 'preview_order' && data?.preview) {
      preview = data.preview as OrderPreview;
    } else if ((tc.name === 'place_order' || tc.name === 'cancel_order') && data?.order) {
      order = data.order as Order;
    }
  }
  return { preview, order };
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [showProfile, setShowProfile] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [showLeftDrawer, setShowLeftDrawer] = useState(false);
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [voiceOutEnabled, setVoiceOutEnabled] = useState(false);

  const voice = useVoice();
  const timeOfDay = getTimeOfDayGreeting();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeStreamAbort = useRef<AbortController | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  const refreshSidebarData = useCallback(async (authToken: string) => {
    const [c, o, p, convs] = await Promise.all([
      getCart(authToken),
      listOrders(authToken),
      getPreferences(authToken),
      listConversations(authToken),
    ]);
    setCart(c);
    setOrders(o);
    setPreferences(p);
    setConversations(convs);
  }, []);

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const profile = await getProfile(token);
        if (cancelled) return;
        setUser(profile);
        await refreshSidebarData(token);
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, refreshSidebarData]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const handleAuthenticated = async (newToken: string, newUser: UserProfile) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    setActiveConvId(undefined);
    setMessages([]);
    await refreshSidebarData(newToken);
  };

  const handleLogout = async () => {
    activeStreamAbort.current?.abort();
    if (token) {
      await logout(token).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setCart(EMPTY_CART);
    setOrders([]);
    setConversations([]);
    setMessages([]);
    setActiveConvId(undefined);
  };

  const handleNewChat = () => {
    activeStreamAbort.current?.abort();
    setActiveConvId(undefined);
    setMessages([]);
    setShowLeftDrawer(false);
  };

  const handleOpenConversation = async (convId: string) => {
    if (!token) return;
    try {
      const conv = await getConversation(token, convId);
      setActiveConvId(conv.conversationId);
      setMessages(
        conv.messages
          .filter((m): m is typeof m & { role: 'user' | 'assistant' } => m.role !== 'tool')
          .map((m, idx) => {
            const { preview, order } = extractCardsFromToolCalls(m.toolCalls);
            return {
              id: `${convId}_${idx}`,
              role: m.role,
              content: m.content,
              toolCalls: m.toolCalls,
              preview,
              order,
              createdAt: m.createdAt,
            };
          }),
      );
      setShowLeftDrawer(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open conversation.');
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!token) return;
    try {
      await deleteConversation(token, convId);
      setConversations((prev) => prev.filter((c) => c.conversationId !== convId));
      if (activeConvId === convId) {
        setActiveConvId(undefined);
        setMessages([]);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  };

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!token || !text || streaming) return;

      const userMsgId = `u_${Date.now()}`;
      const assistantMsgId = `a_${Date.now()}`;

      setInput('');
      setStreaming(true);
      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: text },
        { id: assistantMsgId, role: 'assistant', content: '', toolCalls: [] },
      ]);

      const controller = new AbortController();
      activeStreamAbort.current = controller;

      try {
        await streamChat(
          token,
          { message: text, conversationId: activeConvId },
          {
            onConversation(convId) {
              setActiveConvId(convId);
            },
            onToolStart(tool) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: [
                          ...(m.toolCalls ?? []),
                          { ...tool, status: 'running' },
                        ],
                      }
                    : m,
                ),
              );
            },
            onToolEnd(tool) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls ?? []).map((t) =>
                          t.id === tool.id ? { ...tool, status: 'done' } : t,
                        ),
                      }
                    : m,
                ),
              );
            },
            onCartUpdate(updatedCart) {
              setCart(updatedCart);
            },
            onPreview(preview) {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, preview } : m)),
              );
            },
            onOrderUpdate(order) {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, order } : m)),
              );
              setOrders((prev) => {
                const rest = prev.filter((o) => o.orderId !== order.orderId);
                return [order, ...rest];
              });
            },
            onToken(chunk) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m,
                ),
              );
            },
            onDone(donePayload) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: donePayload.message,
                        toolCalls: donePayload.toolCalls,
                        meta: {
                          provider: donePayload.provider,
                          model: donePayload.model,
                          latencyMs: donePayload.latencyMs,
                          totalTokens: donePayload.totalTokens,
                        },
                      }
                    : m,
                ),
              );
              if (voiceOutEnabled) {
                voice.speak(donePayload.message);
              }
            },
            onError(code, msg) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: `⚠️ ${code}: ${msg}` }
                    : m,
                ),
              );
            },
          },
          controller.signal,
        );
        await refreshSidebarData(token);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: `⚠️ ${err instanceof Error ? err.message : 'Network error'}`,
                  }
                : m,
            ),
          );
        }
      } finally {
        setStreaming(false);
        activeStreamAbort.current = null;
      }
    },
    [token, streaming, activeConvId, refreshSidebarData, voiceOutEnabled, voice],
  );

  const handleComposerSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    if (!token) return;
    setCartBusy(true);
    try {
      const updated = await updateCartItemQty(token, dishId, quantity);
      setCart(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update cart.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    setCartBusy(true);
    try {
      const updated = await clearCart(token);
      setCart(updated);
      showToast('Cart cleared.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear cart.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleQuickPreview = async () => {
    if (!token) return;
    setCartBusy(true);
    try {
      const preview = await previewOrderApi(token);
      setShowCartDrawer(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `prev_${Date.now()}`,
          role: 'assistant',
          content: preview.requiresHighValueConfirm
            ? `Here is your preview for **${preview.restaurantName}**. Since the total **₹${preview.total}** exceeds ₹2,000, please give an explicit second confirmation before placing.`
            : `Here is your preview for **${preview.restaurantName}**. Ready to place it for **₹${preview.total}**?`,
          preview,
        },
      ]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview order.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleConfirmPreview = (preview: OrderPreview) => {
    const prompt = preview.requiresHighValueConfirm
      ? `Yes, I confirm placing this high-value order above ₹2,000 (${preview.confirmationId}).`
      : `Yes, place the order (${preview.confirmationId}).`;
    void sendMessage(prompt);
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    try {
      const updated = await cancelOrderApi(token, orderId, 'Cancelled from Genie UI');
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
      setMessages((prev) =>
        prev.map((m) => (m.order?.orderId === orderId ? { ...m, order: updated } : m)),
      );
      showToast(`Order ${orderId} cancelled.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order.');
    }
  };

  const handleOrderStatusChanged = useCallback((orderId: string, status: OrderStatus) => {
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? { ...o, status } : o)));
  }, []);

  if (booting) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#FAF8F5] text-stone-500 text-sm">
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const sidebarContent = (
    <div className="h-full flex flex-col bg-stone-900 text-stone-100">
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center">
            <UtensilsCrossed className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold leading-none">Twiggy Genie</p>
            <p className="text-[11px] text-stone-400 mt-0.5">MCP Web Agent</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowLeftDrawer(false)}
          className="lg:hidden p-1 rounded text-stone-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={handleNewChat}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-xs font-semibold text-white transition cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          New Order Chat
        </button>
      </div>

      {preferences?.usualOrderPrompt && (
        <div className="px-3 pb-3">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
            Your Usual
          </p>
          <button
            type="button"
            onClick={() => {
              setShowLeftDrawer(false);
              void sendMessage(preferences.usualOrderPrompt!);
            }}
            className="w-full text-left px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-stone-100 transition cursor-pointer"
          >
            <span className="flex items-center gap-1.5 text-orange-300 font-medium text-[11px] mb-0.5">
              <Sparkles className="w-3 h-3" />
              Preference memory
            </span>
            <span className="line-clamp-2">{preferences.usualOrderPrompt}</span>
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto thin-scrollbar px-3 pb-3 space-y-1">
        <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
          Conversations
        </p>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-xs text-stone-500">No chats yet.</p>
        ) : (
          conversations.map((conv) => (
            <div
              key={conv.conversationId}
              className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs transition ${
                activeConvId === conv.conversationId
                  ? 'bg-white/15 text-white'
                  : 'text-stone-300 hover:bg-white/5'
              }`}
            >
              <button
                type="button"
                onClick={() => void handleOpenConversation(conv.conversationId)}
                className="flex-1 text-left truncate cursor-pointer"
              >
                {conv.title}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteConversation(conv.conversationId)}
                className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-red-400 p-0.5 cursor-pointer"
                aria-label="Delete conversation"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="p-3 border-t border-white/10 space-y-2 text-xs">
        <div className="px-2">
          <p className="font-semibold text-white truncate">{user.name}</p>
          <p className="text-[11px] text-stone-400 truncate">
            {user.address.city} • {DIET_LABELS[user.diet]} • ₹{user.defaultBudget}
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Profile
          </button>
          <button
            type="button"
            onClick={() => setShowOrders(true)}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-red-500/30 cursor-pointer"
            aria-label="Log out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex overflow-hidden bg-[#FAF8F5]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0">{sidebarContent}</aside>

      {/* Mobile Left Drawer */}
      {showLeftDrawer && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-72 h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/40" onClick={() => setShowLeftDrawer(false)} />
        </div>
      )}

      {/* Main Chat Column */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-14 px-4 border-b border-stone-200 bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowLeftDrawer(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-stone-100 text-stone-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {DIET_LABELS[user.diet]}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700">
                {user.address.city}
              </span>
              {user.allergens.map((a) => (
                <span
                  key={a}
                  className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-red-700 border border-red-200"
                >
                  No {a.replace('_', ' ')}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {voice.ttsSupported && (
              <button
                type="button"
                onClick={() => {
                  if (voiceOutEnabled) voice.stopSpeaking();
                  setVoiceOutEnabled((v) => !v);
                }}
                title={voiceOutEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                  voiceOutEnabled
                    ? 'bg-orange-50 border-orange-300 text-orange-700'
                    : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                {voiceOutEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{voiceOutEnabled ? 'Voice On' : 'Voice Off'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowCartDrawer(true)}
              className="xl:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">{cart.itemCount}</span>
            </button>
          </div>
        </header>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto thin-scrollbar px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {messages.length === 0 ? (
              <div className="py-10 text-center space-y-6">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center">
                  <Sparkles className="w-7 h-7" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-stone-900">
                    {timeOfDay.label}, {user.name.split(' ')[0]}!
                  </h1>
                  <p className="text-sm text-stone-500 mt-1.5 max-w-md mx-auto">
                    Ask in English, Hinglish, or voice — every reply runs live over{' '}
                    <code className="font-mono text-xs">/mcp</code> with your guardrails enforced in
                    code.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5 max-w-xl mx-auto text-left">
                  {timeOfDay.prompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendMessage(p)}
                      className="px-4 py-3 rounded-xl bg-white border border-stone-200 hover:border-orange-300 hover:bg-orange-50/40 text-xs text-stone-700 font-medium shadow-2xs transition cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <ChatMessageBubble
                  key={msg.id}
                  token={token}
                  message={msg}
                  busy={streaming}
                  onConfirmPreview={handleConfirmPreview}
                  onCancelPreview={() => void sendMessage('Cancel that preview, let me pick something else.')}
                  onCancelOrder={(orderId) => void handleCancelOrder(orderId)}
                  onOrderStatusChanged={handleOrderStatusChanged}
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-stone-200 bg-white px-4 py-3 shrink-0">
          <form onSubmit={handleComposerSubmit} className="max-w-3xl mx-auto flex gap-2">
            {voice.sttSupported && (
              <button
                type="button"
                disabled={streaming}
                onClick={() => {
                  if (voice.listening) {
                    voice.stopListening();
                  } else {
                    voice.startListening((transcript) => {
                      setInput(transcript);
                      void sendMessage(transcript);
                    });
                  }
                }}
                title={voice.listening ? 'Stop listening' : 'Speak your order (en-IN / Hinglish)'}
                aria-label={voice.listening ? 'Stop voice input' : 'Start voice input'}
                className={`px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                  voice.listening
                    ? 'bg-red-50 border-red-300 text-red-600 animate-pulse'
                    : 'bg-stone-50 border-stone-300 text-stone-600 hover:bg-stone-100'
                }`}
              >
                {voice.listening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder='Try "spicy under ₹300", "make it two", or "bhai Jain lunch dikhao"…'
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 disabled:bg-stone-50"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </main>

      {/* Desktop Right Cart Panel */}
      <aside className="hidden xl:block w-80 shrink-0">
        <CartPanel
          cart={cart}
          busy={cartBusy || streaming}
          onUpdateQty={(id, qty) => void handleUpdateQty(id, qty)}
          onClearCart={() => void handleClearCart()}
          onPreviewOrder={() => void handleQuickPreview()}
        />
      </aside>

      {/* Mobile Cart Drawer */}
      {showCartDrawer && (
        <div className="fixed inset-0 z-40 xl:hidden flex justify-end">
          <div className="flex-1 bg-black/40" onClick={() => setShowCartDrawer(false)} />
          <div className="w-80 max-w-[90vw] h-full shadow-2xl">
            <CartPanel
              cart={cart}
              busy={cartBusy || streaming}
              onUpdateQty={(id, qty) => void handleUpdateQty(id, qty)}
              onClearCart={() => void handleClearCart()}
              onPreviewOrder={() => void handleQuickPreview()}
            />
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          token={token}
          user={user}
          onClose={() => setShowProfile(false)}
          onUpdated={(updated) => {
            setUser(updated);
            showToast('Profile updated — server guardrails synced.');
          }}
        />
      )}

      {showOrders && (
        <OrdersModal
          orders={orders}
          onClose={() => setShowOrders(false)}
          onCancelOrder={(orderId) => void handleCancelOrder(orderId)}
        />
      )}

      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-stone-900 text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
