import { useState, type FormEvent } from 'react';
import { Flame, ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import { login, signup } from '../lib/api';
import { CITIES, DIET_LABELS, KNOWN_ALLERGENS, type Diet, type UserProfile } from '../types';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

const DIET_OPTIONS: Diet[] = ['veg', 'jain', 'eggetarian', 'nonveg'];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState(500);
  const [city, setCity] = useState<string>('Bengaluru');
  const [line1, setLine1] = useState('MG Road');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await login({ email, password });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await signup({
          email,
          password,
          name,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || 500,
          address: { line1, city },
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="lg:w-[46%] bg-stone-900 text-stone-50 p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div
          className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-orange-500/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -left-16 bottom-0 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-600 flex items-center justify-center shadow-lg shadow-orange-600/30">
            <UtensilsCrossed className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight leading-none">Twiggy Genie</p>
            <p className="text-xs text-stone-400 mt-1">MCP-powered food ordering</p>
          </div>
        </div>

        <div className="relative my-10 lg:my-0 space-y-6">
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight">
            Order what you crave, <span className="text-orange-400">safely, every time.</span>
          </h1>
          <p className="text-stone-300 text-sm lg:text-base leading-relaxed max-w-md">
            Genie uses the exact same authenticated MCP tools exposed to Claude, Cursor, and MCP
            Inspector—with diet, allergen, closed-store, and confirmation guardrails enforced in
            server code.
          </p>

          <div className="grid gap-3 pt-2 max-w-md">
            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium">Hard guardrails in code</p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Allergens, diets (Jain/Veg/Egg/Non-Veg), and ₹2,000+ re-confirmations are
                  blocked server-side.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
              <Sparkles className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium">Live tool trace & tracking</p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Watch every MCP call, synced cart edit, and live order status update via SSE.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
              <Flame className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium">120 restaurants, 3,000 dishes</p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative text-xs text-stone-500">
          Built with MongoDB, Express, React, Node.js, TypeScript & official MCP SDK.
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-stone-200 rounded-2xl shadow-sm p-6 lg:p-8">
          <div className="flex bg-stone-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'login'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'signup'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    >
                      {DIET_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {DIET_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Default Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Allergens (hard-blocked server-side)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 text-xs rounded-full border transition ${
                            active
                              ? 'bg-red-50 border-red-300 text-red-700 font-medium'
                              : 'bg-stone-50 border-stone-200 text-stone-600 hover:border-stone-300'
                          }`}
                        >
                          {a.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Address Line
                    </label>
                    <input
                      type="text"
                      required
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="Indiranagar 100ft Rd"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              {loading
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In to Genie'
                  : 'Create Account & Start'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="mt-5 pt-4 border-t border-stone-100">
              <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wide mb-2">
                Seeded Demo Emails (see README for demo password)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEmail('demo.veg@twiggy.local')}
                  className="flex-1 text-left px-3 py-2 rounded-lg border border-stone-200 hover:border-orange-300 hover:bg-orange-50/40 transition cursor-pointer"
                >
                  <p className="text-xs font-semibold text-stone-800">Veg • No Peanut</p>
                  <p className="text-[11px] text-stone-500 truncate">demo.veg@twiggy.local</p>
                </button>
                <button
                  type="button"
                  onClick={() => setEmail('demo.nonveg@twiggy.local')}
                  className="flex-1 text-left px-3 py-2 rounded-lg border border-stone-200 hover:border-orange-300 hover:bg-orange-50/40 transition cursor-pointer"
                >
                  <p className="text-xs font-semibold text-stone-800">Non-Veg • Mumbai</p>
                  <p className="text-[11px] text-stone-500 truncate">demo.nonveg@twiggy.local</p>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
