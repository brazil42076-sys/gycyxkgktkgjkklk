import { useState, useEffect, useCallback, useRef } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { useToast } from "@/hooks/use-toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import NotFound from "@/pages/not-found";

// ─── API client ─────────────────────────────────────────────────────────────
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function api<T = unknown>(path: string, opts?: RequestInit): Promise<T> {
  const adminKey = localStorage.getItem("adminKey") ?? "";
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey, ...(opts?.headers ?? {}) },
    ...opts,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 3000, retry: 1 } } });

// ─── Types ───────────────────────────────────────────────────────────────────
type GameMode = "random" | "house_wins" | "player_wins";

interface AdminStatus {
  globalMode: GameMode;
  perGameModes: Record<string, GameMode>;
  forcedLotteryResults: string[];
  casinoOverrides: string[];
  stats: {
    totalUsers: number;
    totalCasinoBets: number;
    totalLotteryBets: number;
    activeRoundCount: number;
    activeSessions: { mines: number; blackjack: number; hilo: number };
    last24h: { totalWagered: number; totalPayout: number; houseProfit: number };
  };
  activeRounds: Round[];
  recentBets: Bet[];
}

interface Round {
  id: string; gameSlug: string; period: string;
  openAt: string; closeAt: string; drawAt: string;
  result: unknown; status: string;
  timeRemainingSeconds?: number; betCount?: number; totalBetAmount?: number;
}

interface Bet {
  id: string; userId: string; gameType: string; gameName?: string; gameSlug?: string;
  amount: number; payout: number; profit?: number; multiplier?: number | null;
  status: string; createdAt: string;
}

interface GameEntry {
  slug: string; name: string; type: string;
  effectiveMode: GameMode; hasOverride?: boolean; forcedResult?: unknown;
}

interface UserEntry {
  id: string; username: string; email: string; balance: number; createdAt: string;
}

// ─── Mode color helpers ───────────────────────────────────────────────────────
const MODE_COLORS: Record<GameMode, string> = {
  random: "bg-slate-600 text-white",
  house_wins: "bg-red-600 text-white",
  player_wins: "bg-green-600 text-white",
};
const MODE_LABELS: Record<GameMode, string> = {
  random: "🎲 Random",
  house_wins: "🏦 House Wins",
  player_wins: "🎉 Player Wins",
};

function ModeBadge({ mode }: { mode: GameMode }) {
  return <span className={`px-2 py-0.5 rounded text-xs font-semibold ${MODE_COLORS[mode]}`}>{MODE_LABELS[mode]}</span>;
}

// ─── Login screen ─────────────────────────────────────────────────────────────
function LoginScreen({ onLogin }: { onLogin: (key: string) => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminKey: key }),
      }).then(async r => {
        if (!r.ok) throw new Error((await r.json()).error ?? "Invalid key");
        return r.json();
      });
      localStorage.setItem("adminKey", key);
      onLogin(key);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Invalid key");
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <Card className="w-full max-w-sm bg-gray-900 border-gray-700">
        <CardHeader className="text-center">
          <div className="text-4xl mb-2">🎰</div>
          <CardTitle className="text-white text-xl">Casino Admin Panel</CardTitle>
          <CardDescription className="text-gray-400">Enter your admin key to continue</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label className="text-gray-300">Admin Key</Label>
              <Input
                type="password"
                value={key}
                onChange={e => setKey(e.target.value)}
                placeholder="admin-xxxxxxxx"
                className="mt-1 bg-gray-800 border-gray-600 text-white placeholder:text-gray-500"
              />
              <p className="text-xs text-gray-500 mt-1">Found in the API server startup logs</p>
            </div>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <Button type="submit" disabled={loading || !key} className="w-full bg-indigo-600 hover:bg-indigo-500">
              {loading ? "Verifying…" : "Sign In"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color = "text-white" }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <Card className="bg-gray-800 border-gray-700">
      <CardContent className="p-4">
        <p className="text-xs text-gray-400 uppercase tracking-wider">{label}</p>
        <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
        {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// ─── Dashboard tab ────────────────────────────────────────────────────────────
function DashboardTab({ status }: { status: AdminStatus }) {
  const { stats } = status;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Total Users" value={stats.totalUsers} />
        <StatCard label="Casino Bets" value={stats.totalCasinoBets} />
        <StatCard label="Lottery Bets" value={stats.totalLotteryBets} />
        <StatCard label="Active Rounds" value={stats.activeRoundCount} />
        <StatCard label="24h Wagered" value={`${stats.last24h.totalWagered.toFixed(0)} cr`} />
        <StatCard label="24h Payout" value={`${stats.last24h.totalPayout.toFixed(0)} cr`} />
        <StatCard label="House Profit (24h)" value={`${stats.last24h.houseProfit.toFixed(0)} cr`}
          color={stats.last24h.houseProfit >= 0 ? "text-green-400" : "text-red-400"} />
        <StatCard label="Active Sessions" value={stats.activeSessions.mines + stats.activeSessions.blackjack + stats.activeSessions.hilo}
          sub={`M:${stats.activeSessions.mines} BJ:${stats.activeSessions.blackjack} HL:${stats.activeSessions.hilo}`} />
      </div>

      <div>
        <h3 className="text-sm font-semibold text-gray-300 mb-2">Recent Bets</h3>
        <ScrollArea className="h-64 rounded border border-gray-700">
          <Table>
            <TableHeader>
              <TableRow className="border-gray-700">
                <TableHead className="text-gray-400">Game</TableHead>
                <TableHead className="text-gray-400">Amount</TableHead>
                <TableHead className="text-gray-400">Payout</TableHead>
                <TableHead className="text-gray-400">Status</TableHead>
                <TableHead className="text-gray-400">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {status.recentBets.map(b => (
                <TableRow key={b.id} className="border-gray-700">
                  <TableCell className="text-gray-200 text-xs">{b.gameName ?? b.gameSlug ?? "—"}</TableCell>
                  <TableCell className="text-gray-200 text-xs">{b.amount}</TableCell>
                  <TableCell className="text-xs">
                    <span className={b.payout > b.amount ? "text-green-400" : b.payout > 0 ? "text-yellow-400" : "text-red-400"}>{b.payout}</span>
                  </TableCell>
                  <TableCell className="text-xs">
                    <Badge variant={b.status === "won" ? "default" : "destructive"} className="text-xs">
                      {b.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-gray-500 text-xs">{new Date(b.createdAt).toLocaleTimeString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollArea>
      </div>
    </div>
  );
}

// ─── Mode control tab ─────────────────────────────────────────────────────────
function ModeControlTab({ status, onRefresh }: { status: AdminStatus; onRefresh: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [globalMode, setGlobalModeState] = useState<GameMode>(status.globalMode);
  const [gamesData, setGamesData] = useState<GameEntry[]>([]);
  const [loadingGames, setLoadingGames] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => { setGlobalModeState(status.globalMode); }, [status.globalMode]);

  useEffect(() => {
    api<{ games: GameEntry[] }>("/admin/games").then(d => { setGamesData(d.games); setLoadingGames(false); }).catch(() => setLoadingGames(false));
  }, [status]);

  async function applyGlobalMode(mode: GameMode) {
    await api("/admin/mode", { method: "POST", body: JSON.stringify({ mode }) });
    setGlobalModeState(mode);
    toast({ title: "Global mode updated", description: MODE_LABELS[mode] });
    onRefresh();
  }

  async function applyGameMode(slug: string, mode: GameMode | "inherit") {
    if (mode === "inherit") {
      await api(`/admin/mode/${slug}`, { method: "DELETE" });
    } else {
      await api(`/admin/mode/${slug}`, { method: "POST", body: JSON.stringify({ mode }) });
    }
    toast({ title: `${slug} mode set`, description: mode === "inherit" ? "Inherits global" : MODE_LABELS[mode as GameMode] });
    onRefresh();
    const fresh = await api<{ games: GameEntry[] }>("/admin/games");
    setGamesData(fresh.games);
  }

  const filtered = gamesData.filter(g => g.slug.includes(search) || g.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-6">
      {/* Global mode */}
      <Card className="bg-gray-800 border-gray-700">
        <CardHeader className="pb-3">
          <CardTitle className="text-white text-base">Global Result Mode</CardTitle>
          <CardDescription className="text-gray-400">Applies to all games unless overridden per-game</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            {(["random", "house_wins", "player_wins"] as GameMode[]).map(m => (
              <Button
                key={m}
                onClick={() => applyGlobalMode(m)}
                className={globalMode === m
                  ? `${MODE_COLORS[m]} ring-2 ring-white`
                  : "bg-gray-700 hover:bg-gray-600 text-white"}
              >
                {MODE_LABELS[m]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-3">
            <strong className="text-gray-300">Random</strong> — provably fair RNG (default) &nbsp;|&nbsp;
            <strong className="text-red-400">House Wins</strong> — rigs outcomes against players &nbsp;|&nbsp;
            <strong className="text-green-400">Player Wins</strong> — rigs outcomes for players
          </p>
        </CardContent>
      </Card>

      {/* Per-game overrides */}
      <Card className="bg-gray-800 border-gray-700">
        <CardHeader className="pb-3">
          <CardTitle className="text-white text-base">Per-Game Mode Overrides</CardTitle>
          <CardDescription className="text-gray-400">
            Override any individual game independent of the global mode
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter games…"
            className="mb-3 bg-gray-700 border-gray-600 text-white placeholder:text-gray-500"
          />
          <ScrollArea className="h-80">
            {loadingGames ? (
              <p className="text-gray-500 text-sm py-4 text-center">Loading games…</p>
            ) : (
              <div className="space-y-1">
                {filtered.map(g => {
                  const perMode = status.perGameModes[g.slug];
                  return (
                    <div key={g.slug} className="flex items-center justify-between py-2 border-b border-gray-700 last:border-0">
                      <div className="min-w-0">
                        <p className="text-sm text-gray-200 truncate">{g.name}</p>
                        <p className="text-xs text-gray-500">{g.slug} · <ModeBadge mode={g.effectiveMode} /></p>
                      </div>
                      <Select
                        value={perMode ?? "inherit"}
                        onValueChange={(v) => applyGameMode(g.slug, v as GameMode | "inherit")}
                      >
                        <SelectTrigger className="w-36 bg-gray-700 border-gray-600 text-white text-xs h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-gray-800 border-gray-600">
                          <SelectItem value="inherit" className="text-gray-300 text-xs">Inherit Global</SelectItem>
                          <SelectItem value="random" className="text-gray-300 text-xs">🎲 Random</SelectItem>
                          <SelectItem value="house_wins" className="text-red-400 text-xs">🏦 House Wins</SelectItem>
                          <SelectItem value="player_wins" className="text-green-400 text-xs">🎉 Player Wins</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Lottery rounds tab ───────────────────────────────────────────────────────
function LotteryTab({ onRefresh }: { onRefresh: () => void }) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [forceValues, setForceValues] = useState<Record<string, string>>({});

  const { data, refetch } = useQuery({
    queryKey: ["admin-rounds"],
    queryFn: () => api<{ rounds: (Round & { betCount: number; totalBetAmount: number; timeRemainingSeconds: number })[] }>("/admin/rounds?status=open"),
    refetchInterval: 3000,
  });

  const rounds = data?.rounds ?? [];
  const filtered = rounds.filter(r => r.gameSlug.includes(search));

  async function forceResult(slug: string, value: string) {
    try {
      let body: unknown;
      const v = parseInt(value);
      if (!isNaN(v) && value.trim().length > 0) {
        body = { number: v };
      } else {
        body = JSON.parse(value);
      }
      await api(`/admin/lottery/${slug}/force`, { method: "POST", body: JSON.stringify(body) });
      toast({ title: "Result forced", description: `Next ${slug} draw will use forced result` });
      onRefresh();
    } catch (e: unknown) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "Invalid input", variant: "destructive" });
    }
  }

  async function clearForce(slug: string) {
    await api(`/admin/lottery/${slug}/force`, { method: "DELETE" });
    toast({ title: "Cleared", description: `${slug} will use normal draw` });
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <Input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Filter by game slug…"
        className="bg-gray-800 border-gray-700 text-white placeholder:text-gray-500"
      />
      <ScrollArea className="h-[560px]">
        <div className="space-y-2">
          {filtered.map(r => (
            <Card key={r.id} className="bg-gray-800 border-gray-700">
              <CardContent className="p-3">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-sm font-semibold text-white">{r.gameSlug}</p>
                    <p className="text-xs text-gray-400">{r.period}</p>
                    <div className="flex gap-3 mt-1">
                      <span className="text-xs text-gray-400">⏱ {r.timeRemainingSeconds}s</span>
                      <span className="text-xs text-gray-400">🎯 {r.betCount} bets</span>
                      <span className="text-xs text-gray-400">💰 {r.totalBetAmount?.toFixed(0)} cr</span>
                    </div>
                  </div>
                  <div className="flex gap-2 items-center flex-wrap">
                    <Input
                      value={forceValues[r.gameSlug] ?? ""}
                      onChange={e => setForceValues(prev => ({ ...prev, [r.gameSlug]: e.target.value }))}
                      placeholder="0–9 or JSON"
                      className="w-36 h-8 bg-gray-700 border-gray-600 text-white text-xs placeholder:text-gray-500"
                    />
                    <Button size="sm" className="h-8 bg-yellow-600 hover:bg-yellow-500 text-white text-xs"
                      onClick={() => forceResult(r.gameSlug, forceValues[r.gameSlug] ?? "")}>
                      Force
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 border-gray-600 text-gray-300 text-xs"
                      onClick={() => clearForce(r.gameSlug)}>
                      Clear
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {filtered.length === 0 && <p className="text-gray-500 text-sm text-center py-8">No open rounds</p>}
        </div>
      </ScrollArea>
    </div>
  );
}

// ─── Casino overrides tab ─────────────────────────────────────────────────────
const CASINO_OVERRIDES: { slug: string; name: string; hint: string; example: string }[] = [
  { slug: "crash", name: "Crash Pro", hint: "crashAt", example: '{"crashAt":1.0}' },
  { slug: "dice", name: "Classic Dice", hint: "roll (0-100)", example: '{"roll":75.5}' },
  { slug: "roulette", name: "Roulette", hint: "spin (0-36)", example: '{"spin":17}' },
  { slug: "coinflip", name: "Coin Flip", hint: "result", example: '{"result":"heads"}' },
  { slug: "limbo", name: "Limbo", hint: "result multiplier", example: '{"result":5.0}' },
  { slug: "dragon-tiger", name: "Dragon Tiger", hint: "outcome", example: '{"outcome":"dragon"}' },
  { slug: "baccarat", name: "Baccarat Pro", hint: "outcome", example: '{"outcome":"banker"}' },
  { slug: "wheel", name: "Wheel of Fortune", hint: "segmentIndex 0-8", example: '{"segmentIndex":7}' },
  { slug: "plinko", name: "Plinko", hint: "bucketIndex", example: '{"bucketIndex":0}' },
  { slug: "mines", name: "Mines", hint: "minePositions array", example: '{"minePositions":[0,1,2]}' },
];

function CasinoOverrideTab({ status, onRefresh }: { status: AdminStatus; onRefresh: () => void }) {
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, string>>({});

  async function setOverride(slug: string, raw: string) {
    try {
      const body = JSON.parse(raw);
      await api(`/admin/casino/${slug}/override`, { method: "POST", body: JSON.stringify(body) });
      toast({ title: "Override set", description: `Next ${slug} play is rigged` });
      onRefresh();
    } catch (e: unknown) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "Invalid JSON", variant: "destructive" });
    }
  }

  async function clearOverride(slug: string) {
    await api(`/admin/casino/${slug}/override`, { method: "DELETE" });
    toast({ title: "Cleared" });
    onRefresh();
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">
        Set a one-shot override for the next play of a specific casino game. The override is consumed on play.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {CASINO_OVERRIDES.map(({ slug, name, hint, example }) => {
          const hasOverride = status.casinoOverrides.includes(slug);
          return (
            <Card key={slug} className={`border ${hasOverride ? "border-yellow-600 bg-gray-800" : "border-gray-700 bg-gray-800"}`}>
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-white">{name}</p>
                  {hasOverride && <Badge className="bg-yellow-600 text-white text-xs">Override Active</Badge>}
                </div>
                <p className="text-xs text-gray-500 mb-2">{hint} — e.g. <code className="text-gray-400">{example}</code></p>
                <div className="flex gap-2">
                  <Input
                    value={values[slug] ?? ""}
                    onChange={e => setValues(prev => ({ ...prev, [slug]: e.target.value }))}
                    placeholder={example}
                    className="flex-1 h-8 bg-gray-700 border-gray-600 text-white text-xs placeholder:text-gray-500"
                  />
                  <Button size="sm" className="h-8 bg-orange-600 hover:bg-orange-500 text-white text-xs"
                    onClick={() => setOverride(slug, values[slug] ?? "")}>Set</Button>
                  {hasOverride && (
                    <Button size="sm" variant="outline" className="h-8 border-gray-600 text-gray-300 text-xs"
                      onClick={() => clearOverride(slug)}>✕</Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ─── Users tab ────────────────────────────────────────────────────────────────
function UsersTab() {
  const { toast } = useToast();
  const [balanceInputs, setBalanceInputs] = useState<Record<string, string>>({});

  const { data, refetch } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api<{ users: UserEntry[]; total: number }>("/admin/users?limit=100"),
    refetchInterval: 10000,
  });

  async function setBalance(userId: string, balance: string) {
    const num = parseFloat(balance);
    if (isNaN(num) || num < 0) { toast({ title: "Invalid balance", variant: "destructive" }); return; }
    await api(`/admin/users/${userId}/balance`, { method: "POST", body: JSON.stringify({ balance: num }) });
    toast({ title: "Balance updated", description: `${num} credits` });
    refetch();
  }

  const users = data?.users ?? [];
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-400">{data?.total ?? 0} total users</p>
      <ScrollArea className="h-[560px]">
        <Table>
          <TableHeader>
            <TableRow className="border-gray-700">
              <TableHead className="text-gray-400">User</TableHead>
              <TableHead className="text-gray-400">Balance</TableHead>
              <TableHead className="text-gray-400">Joined</TableHead>
              <TableHead className="text-gray-400">Set Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map(u => (
              <TableRow key={u.id} className="border-gray-700">
                <TableCell>
                  <p className="text-sm text-white">{u.username}</p>
                  <p className="text-xs text-gray-500">{u.email}</p>
                </TableCell>
                <TableCell className="text-yellow-400 font-semibold">{u.balance.toFixed(2)}</TableCell>
                <TableCell className="text-gray-500 text-xs">{new Date(u.createdAt).toLocaleDateString()}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Input
                      value={balanceInputs[u.id] ?? ""}
                      onChange={e => setBalanceInputs(prev => ({ ...prev, [u.id]: e.target.value }))}
                      placeholder={u.balance.toFixed(2)}
                      className="w-24 h-7 bg-gray-700 border-gray-600 text-white text-xs"
                    />
                    <Button size="sm" className="h-7 bg-indigo-600 hover:bg-indigo-500 text-white text-xs"
                      onClick={() => setBalance(u.id, balanceInputs[u.id] ?? "")}>Set</Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}

// ─── Live bets tab ────────────────────────────────────────────────────────────
function LiveBetsTab() {
  const { data, refetch } = useQuery({
    queryKey: ["admin-bets"],
    queryFn: () => api<{ bets: Bet[] }>("/admin/bets?limit=200"),
    refetchInterval: 3000,
  });

  const bets = data?.bets ?? [];
  const [gameTypeFilter, setGameTypeFilter] = useState<string>("all");
  const filtered = gameTypeFilter === "all" ? bets : bets.filter(b => b.gameType === gameTypeFilter);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Select value={gameTypeFilter} onValueChange={setGameTypeFilter}>
          <SelectTrigger className="w-40 bg-gray-800 border-gray-700 text-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-gray-800 border-gray-700">
            <SelectItem value="all" className="text-gray-300">All Games</SelectItem>
            <SelectItem value="casino" className="text-gray-300">Casino</SelectItem>
            <SelectItem value="lottery" className="text-gray-300">Lottery</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-gray-500">{filtered.length} bets · refreshes every 3s</span>
      </div>
      <ScrollArea className="h-[560px] rounded border border-gray-700">
        <Table>
          <TableHeader>
            <TableRow className="border-gray-700">
              <TableHead className="text-gray-400 w-24">Time</TableHead>
              <TableHead className="text-gray-400">Game</TableHead>
              <TableHead className="text-gray-400">Amount</TableHead>
              <TableHead className="text-gray-400">Payout</TableHead>
              <TableHead className="text-gray-400">Mult</TableHead>
              <TableHead className="text-gray-400">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map(b => (
              <TableRow key={b.id} className="border-gray-700">
                <TableCell className="text-gray-500 text-xs">{new Date(b.createdAt).toLocaleTimeString()}</TableCell>
                <TableCell className="text-xs">
                  <span className="text-gray-200">{b.gameName ?? b.gameSlug ?? "—"}</span>
                  <span className="text-gray-600 ml-1">({b.gameType})</span>
                </TableCell>
                <TableCell className="text-gray-200 text-xs">{b.amount}</TableCell>
                <TableCell className="text-xs">
                  <span className={b.payout > b.amount ? "text-green-400" : b.payout > 0 ? "text-yellow-400" : "text-red-400"}>{b.payout.toFixed(2)}</span>
                </TableCell>
                <TableCell className="text-gray-400 text-xs">{b.multiplier != null ? `${b.multiplier}×` : "—"}</TableCell>
                <TableCell className="text-xs">
                  <Badge
                    className={`text-xs ${b.status === "won" ? "bg-green-700 text-white" : b.status === "lost" ? "bg-red-800 text-white" : "bg-gray-600 text-white"}`}
                  >{b.status}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}

// ─── Main admin app ───────────────────────────────────────────────────────────
function AdminApp() {
  const [tab, setTab] = useState("dashboard");
  const { toast } = useToast();

  const { data: status, refetch, isLoading, error } = useQuery<AdminStatus>({
    queryKey: ["admin-status"],
    queryFn: () => api<AdminStatus>("/admin/status"),
    refetchInterval: 5000,
    retry: 1,
  });

  function logout() {
    localStorage.removeItem("adminKey");
    window.location.reload();
  }

  if (isLoading) return <div className="min-h-screen bg-gray-950 flex items-center justify-center"><p className="text-gray-400">Loading dashboard…</p></div>;
  if (error || !status) return <div className="min-h-screen bg-gray-950 flex items-center justify-center"><p className="text-red-400">Failed to load: {(error as Error)?.message}</p></div>;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Header */}
      <header className="bg-gray-900 border-b border-gray-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">🎰</span>
          <div>
            <h1 className="text-base font-bold text-white">Casino Admin Panel</h1>
            <p className="text-xs text-gray-400">Live control &amp; result management</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-gray-400">Global Mode</p>
            <ModeBadge mode={status.globalMode} />
          </div>
          <Button variant="outline" size="sm" className="border-gray-700 text-gray-300 hover:text-white text-xs" onClick={logout}>
            Sign Out
          </Button>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-6xl mx-auto p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="bg-gray-800 border border-gray-700 mb-4 flex-wrap h-auto gap-1">
            <TabsTrigger value="dashboard" className="text-xs data-[state=active]:bg-indigo-600">📊 Dashboard</TabsTrigger>
            <TabsTrigger value="mode" className="text-xs data-[state=active]:bg-indigo-600">🎛 Mode Control</TabsTrigger>
            <TabsTrigger value="lottery" className="text-xs data-[state=active]:bg-indigo-600">🎟 Lottery Rounds</TabsTrigger>
            <TabsTrigger value="casino-override" className="text-xs data-[state=active]:bg-indigo-600">🎮 Casino Override</TabsTrigger>
            <TabsTrigger value="bets" className="text-xs data-[state=active]:bg-indigo-600">💸 Live Bets</TabsTrigger>
            <TabsTrigger value="users" className="text-xs data-[state=active]:bg-indigo-600">👥 Users</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard"><DashboardTab status={status} /></TabsContent>
          <TabsContent value="mode"><ModeControlTab status={status} onRefresh={refetch} /></TabsContent>
          <TabsContent value="lottery"><LotteryTab onRefresh={refetch} /></TabsContent>
          <TabsContent value="casino-override"><CasinoOverrideTab status={status} onRefresh={refetch} /></TabsContent>
          <TabsContent value="bets"><LiveBetsTab /></TabsContent>
          <TabsContent value="users"><UsersTab /></TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────
function Root() {
  const [authed, setAuthed] = useState(() => !!localStorage.getItem("adminKey"));
  if (!authed) return <LoginScreen onLogin={() => setAuthed(true)} />;
  return <AdminApp />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={BASE}>
          <Switch>
            <Route path="/" component={Root} />
            <Route component={NotFound} />
          </Switch>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
