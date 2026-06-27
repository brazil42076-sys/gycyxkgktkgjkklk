import { Router, type IRouter } from "express";
import type { Request, Response, NextFunction } from "express";
import {
  adminState, setGlobalMode, setGameMode, setLotteryForced, clearLotteryForced, setCasinoOverride,
  type GameMode,
} from "../lib/admin.js";
import { users, bets, lotteryBets, lotteryRounds, transactions, minesSessions, blackjackSessions, hiloSessions } from "../lib/store.js";
import { CASINO_GAMES, LOTTERY_GAMES } from "../lib/catalog.js";

const router: IRouter = Router();

// ---------- Admin auth middleware ----------
function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers["x-admin-key"] as string | undefined;
  const bodyKey = (req.body as { adminKey?: string })?.adminKey;
  const key = header ?? bodyKey;
  if (!key || key !== adminState.adminKey) {
    res.status(401).json({ error: "Invalid admin key. Pass via X-Admin-Key header." });
    return;
  }
  next();
}

// ---------- Auth verify ----------
/**
 * POST /api/admin/auth
 * Body: { adminKey }
 * Verify admin key — returns status + current admin state
 */
router.post("/admin/auth", (req, res) => {
  const { adminKey } = req.body as { adminKey?: string };
  if (!adminKey || adminKey !== adminState.adminKey) {
    res.status(401).json({ error: "Invalid admin key" });
    return;
  }
  res.json({ success: true, message: "Admin authenticated", globalMode: adminState.globalMode });
});

// All routes below require admin auth
router.use("/admin", requireAdmin);

// ---------- Status dashboard ----------
/**
 * GET /api/admin/status
 */
router.get("/admin/status", (_req, res) => {
  const allUsers = [...users.values()];
  const recentBets = [...bets, ...lotteryBets]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);

  const activeRounds = [...lotteryRounds.values()].filter(r => r.status === "open").map(r => {
    const now = Date.now();
    const drawAt = new Date(r.drawAt).getTime();
    const roundBets = lotteryBets.filter(b => b.roundId === r.id && b.status === "pending");
    const totalBetAmount = roundBets.reduce((s, b) => s + b.amount, 0);
    return { ...r, timeRemainingSeconds: Math.max(0, Math.floor((drawAt - now) / 1000)), betCount: roundBets.length, totalBetAmount };
  });

  const activeSessions = {
    mines: [...minesSessions.values()].filter(s => s.status === "active").length,
    blackjack: [...blackjackSessions.values()].filter(s => s.status === "active").length,
    hilo: [...hiloSessions.values()].filter(s => s.status === "active").length,
  };

  const last24hBets = bets.filter(b => new Date(b.createdAt).getTime() > Date.now() - 86400000);
  const last24hLottBets = lotteryBets.filter(b => new Date(b.createdAt).getTime() > Date.now() - 86400000 && b.status !== "pending");

  const totalWagered = [...last24hBets, ...last24hLottBets].reduce((s, b) => s + b.amount, 0);
  const totalPayout = [...last24hBets.map(b => b.payout), ...last24hLottBets.map(b => b.payout)].reduce((s, p) => s + p, 0);

  res.json({
    adminKey: adminState.adminKey,
    globalMode: adminState.globalMode,
    perGameModes: Object.fromEntries(adminState.perGameMode),
    forcedLotteryResults: [...adminState.lotteryForced.keys()],
    casinoOverrides: [...adminState.casinoOverrides.keys()],
    stats: {
      totalUsers: allUsers.length,
      totalCasinoBets: bets.length,
      totalLotteryBets: lotteryBets.length,
      activeRoundCount: activeRounds.length,
      activeSessions,
      last24h: { totalWagered: parseFloat(totalWagered.toFixed(2)), totalPayout: parseFloat(totalPayout.toFixed(2)), houseProfit: parseFloat((totalWagered - totalPayout).toFixed(2)) },
    },
    activeRounds: activeRounds.slice(0, 10),
    recentBets: recentBets.slice(0, 20),
  });
});

// ---------- Mode control ----------
/**
 * POST /api/admin/mode
 * Body: { mode: "random"|"house_wins"|"player_wins" }
 * Set global result mode for ALL games
 */
router.post("/admin/mode", (req, res) => {
  const { mode } = req.body as { mode?: GameMode };
  const validModes: GameMode[] = ["random", "house_wins", "player_wins"];
  if (!mode || !validModes.includes(mode)) {
    res.status(400).json({ error: "mode must be one of: random, house_wins, player_wins" });
    return;
  }
  setGlobalMode(mode);
  res.json({ success: true, globalMode: mode, message: `Global mode set to: ${mode}` });
});

/**
 * POST /api/admin/mode/:gameSlug
 * Body: { mode: "random"|"house_wins"|"player_wins"|null }
 * Set per-game mode override (null = reset to global)
 */
router.post("/admin/mode/:gameSlug", (req, res) => {
  const slug = req.params.gameSlug as string;
  const { mode } = req.body as { mode?: GameMode | null };
  const validModes: (GameMode | null)[] = ["random", "house_wins", "player_wins", null];
  if (!validModes.includes(mode ?? null)) {
    res.status(400).json({ error: "mode must be random, house_wins, player_wins, or null" });
    return;
  }
  setGameMode(slug, mode ?? null);
  res.json({ success: true, gameSlug: slug, mode, message: mode ? `${slug} mode set to: ${mode}` : `${slug} mode reset to global` });
});

/**
 * DELETE /api/admin/mode/:gameSlug
 * Reset per-game mode to use global mode
 */
router.delete("/admin/mode/:gameSlug", (req, res) => {
  const slug = req.params.gameSlug as string;
  setGameMode(slug, null);
  res.json({ success: true, gameSlug: slug, message: `${slug} mode reset to global` });
});

// ---------- Lottery result control ----------
/**
 * POST /api/admin/lottery/:slug/force
 * Body: game-specific result object — will be used for the NEXT round draw
 *
 * WinGo/TrxWin/ColorPredict: { number: 0-9 }   (color/extra/big/odd computed automatically)
 * K3:  { dice: [1,2,3] }
 * 5D:  { digits: [0,1,2,3,4] }
 * QuickRace: { finish: [3,1,5,2,8,4,6,7] }  (first is winner)
 * AndarBahar: { winningSide: "andar"|"bahar" }
 * Lucky7: { result: "under"|"lucky7"|"over" }
 * Jackpot: { numbers: [5,12,22,31,36], bonus: 7 }
 */
router.post("/admin/lottery/:slug/force", (req, res) => {
  const slug = req.params.slug as string;
  const body = req.body as Record<string, unknown>;

  // For WinGo-style, compute full result from number
  let forcedResult: Record<string, unknown> = body;
  if ("number" in body && typeof body.number === "number") {
    const n = body.number as number;
    const color = (n === 0 || n === 5) ? "violet" : [1,3,7,9].includes(n) ? "green" : "red";
    forcedResult = { number: n, color, extraColor: n === 0 ? "red" : n === 5 ? "green" : null, big: n >= 5, odd: n % 2 !== 0 };
  }
  if ("dice" in body && Array.isArray(body.dice)) {
    const dice = body.dice as number[];
    const sum = dice.reduce((a: number, b: number) => a + b, 0);
    const counts = [1,2,3,4,5,6].map(n => dice.filter((d: number) => d === n).length);
    forcedResult = { dice, sum, big: sum >= 11, odd: sum % 2 !== 0, triple: counts.some(c => c === 3), pair: counts.some(c => c === 2) && !counts.some(c => c === 3) };
  }
  if ("digits" in body && Array.isArray(body.digits)) {
    const digits = body.digits as number[];
    const sum = digits.reduce((a: number, b: number) => a + b, 0);
    forcedResult = { digits, sum, big: sum >= 22, odd: sum % 2 !== 0 };
  }
  if ("finish" in body && Array.isArray(body.finish)) {
    forcedResult = { finish: body.finish, winner: (body.finish as number[])[0] };
  }
  if ("result" in body && ["under","lucky7","over"].includes(body.result as string)) {
    const v = body.result === "under" ? 3 : body.result === "lucky7" ? 7 : 9;
    forcedResult = { card: { rank: String(v), suit: "spades", value: v }, value: v, result: body.result };
  }

  setLotteryForced(slug, forcedResult);
  res.json({ success: true, gameSlug: slug, forcedResult, message: `Next draw for ${slug} will use forced result` });
});

/**
 * DELETE /api/admin/lottery/:slug/force
 * Clear forced result — next draw will use normal/mode logic
 */
router.delete("/admin/lottery/:slug/force", (req, res) => {
  const slug = req.params.slug as string;
  clearLotteryForced(slug);
  res.json({ success: true, gameSlug: slug, message: `Forced result cleared for ${slug}` });
});

// ---------- Casino override ----------
/**
 * POST /api/admin/casino/:slug/override
 * Set an override for the NEXT casino play of this game type.
 * The override object is game-specific (see casino.ts for each game's override shape).
 *
 * crash:       { crashAt: 1.5 }
 * dice:        { roll: 75.5 }
 * roulette:    { spin: 17 }
 * coinflip:    { result: "heads" }
 * limbo:       { result: 5.0 }
 * dragon-tiger:{ outcome: "dragon" }
 * baccarat:    { outcome: "banker" }
 * wheel:       { segmentIndex: 7 }   (0-8, 7=50×)
 * plinko:      { bucketIndex: 0 }    (0=highest for medium/high)
 * mines:       { minePositions: [0,1,2,3] }
 */
router.post("/admin/casino/:slug/override", (req, res) => {
  const slug = req.params.slug as string;
  setCasinoOverride(slug, req.body);
  res.json({ success: true, gameSlug: slug, override: req.body, message: `Next ${slug} game will use this override` });
});

/**
 * DELETE /api/admin/casino/:slug/override
 */
router.delete("/admin/casino/:slug/override", (req, res) => {
  const slug = req.params.slug as string;
  adminState.casinoOverrides.delete(slug);
  res.json({ success: true, gameSlug: slug, message: `Override cleared for ${slug}` });
});

// ---------- User management ----------
/**
 * GET /api/admin/users?limit=50
 */
router.get("/admin/users", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 500);
  const allUsers = [...users.values()]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit)
    .map(u => ({ id: u.id, username: u.username, email: u.email, balance: u.balance, createdAt: u.createdAt }));
  res.json({ users: allUsers, total: users.size });
});

/**
 * POST /api/admin/users/:userId/balance
 * Body: { balance } — set user balance directly
 */
router.post("/admin/users/:userId/balance", (req, res) => {
  const userId = req.params.userId as string;
  const { balance } = req.body as { balance?: number };
  const user = users.get(userId);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  if (balance === undefined || balance < 0) { res.status(400).json({ error: "balance must be >= 0" }); return; }
  user.balance = parseFloat(Number(balance).toFixed(2));
  res.json({ success: true, userId, balance: user.balance });
});

// ---------- Live data ----------
/**
 * GET /api/admin/bets?limit=100&gameType=casino|lottery
 */
router.get("/admin/bets", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const gameTypeFilter = req.query.gameType as string | undefined;
  const casinoBetsFiltered = gameTypeFilter !== "lottery" ? bets.map(b => ({ ...b, gameType: "casino" })) : [];
  const lottBetsFiltered = gameTypeFilter !== "casino" ? lotteryBets.filter(b => b.status !== "pending").map(b => ({ ...b, gameType: "lottery" })) : [];
  const combined = [...casinoBetsFiltered, ...lottBetsFiltered]
    .sort((a, b) => new Date((b as any).createdAt).getTime() - new Date((a as any).createdAt).getTime())
    .slice(0, limit);
  res.json({ bets: combined, total: combined.length });
});

/**
 * GET /api/admin/rounds?status=open|settled
 */
router.get("/admin/rounds", (req, res) => {
  const statusFilter = req.query.status as string | undefined;
  const now = Date.now();
  const rounds = [...lotteryRounds.values()]
    .filter(r => !statusFilter || r.status === statusFilter)
    .sort((a, b) => new Date(b.openAt).getTime() - new Date(a.openAt).getTime())
    .slice(0, 100)
    .map(r => ({
      ...r,
      timeRemainingSeconds: r.status === "open" ? Math.max(0, Math.floor((new Date(r.drawAt).getTime() - now) / 1000)) : 0,
      betCount: lotteryBets.filter(b => b.roundId === r.id).length,
      totalBetAmount: lotteryBets.filter(b => b.roundId === r.id).reduce((s, b) => s + b.amount, 0),
    }));
  res.json({ rounds, total: rounds.length });
});

/**
 * GET /api/admin/games
 * All games with their current mode
 */
router.get("/admin/games", (_req, res) => {
  const allGames = [
    ...CASINO_GAMES.map(g => ({ ...g, effectiveMode: adminState.perGameMode.get(g.slug) ?? adminState.globalMode, hasOverride: adminState.casinoOverrides.has(g.slug) })),
    ...LOTTERY_GAMES.map(g => ({ ...g, effectiveMode: adminState.perGameMode.get(g.slug) ?? adminState.globalMode, forcedResult: adminState.lotteryForced.get(g.slug) ?? null })),
  ];
  res.json({ games: allGames, globalMode: adminState.globalMode });
});

export default router;
