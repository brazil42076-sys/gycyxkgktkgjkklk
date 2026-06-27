import { Router, type IRouter } from "express";
import { requireAuth } from "../lib/auth-middleware.js";
import { LOTTERY_GAMES, findLotteryGame } from "../lib/catalog.js";
import {
  getCurrentRound,
  placeLotteryBet,
  getLotteryHistory,
  getUserLotteryBets,
} from "../lib/games/lottery.js";
import { lotteryBets, lotteryRounds } from "../lib/store.js";

const router: IRouter = Router();

// ---------- Game catalog ----------
/**
 * GET /api/lottery/games
 * Returns all lottery games grouped by type
 */
router.get("/lottery/games", (_req, res) => {
  const groups: Record<string, typeof LOTTERY_GAMES> = {};
  for (const game of LOTTERY_GAMES) {
    const prefix = game.slug.replace(/-\d+[mMs]$/, "");
    if (!groups[prefix]) groups[prefix] = [];
    groups[prefix].push(game);
  }
  res.json({ games: LOTTERY_GAMES, grouped: groups });
});

/**
 * GET /api/lottery/games/:slug
 */
router.get("/lottery/games/:slug", (req, res) => {
  const game = findLotteryGame(req.params.slug);
  if (!game) { res.status(404).json({ error: "Lottery game not found" }); return; }
  res.json(game);
});

// ---------- Round info ----------
/**
 * GET /api/lottery/:slug/current
 * Returns the current open round for a lottery game
 */
router.get("/lottery/:slug/current", (req, res) => {
  const game = findLotteryGame(req.params.slug);
  if (!game) { res.status(404).json({ error: "Lottery game not found" }); return; }
  try {
    const round = getCurrentRound(req.params.slug);
    const now = Date.now();
    const drawAt = new Date(round.drawAt).getTime();
    res.json({
      ...round,
      timeRemainingSeconds: Math.max(0, Math.floor((drawAt - now) / 1000)),
      game,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * GET /api/lottery/:slug/history?limit=20
 * Returns past settled rounds
 */
router.get("/lottery/:slug/history", (req, res) => {
  const game = findLotteryGame(req.params.slug);
  if (!game) { res.status(404).json({ error: "Lottery game not found" }); return; }
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const rounds = getLotteryHistory(req.params.slug, limit);
  res.json({ rounds, game });
});

// ---------- Betting ----------
/**
 * POST /api/lottery/:slug/bet
 * Body: { amount, betType, betValue }
 *
 * === Bet types by game ===
 *
 * WinGo / TrxWin / ColorPredict:
 *   betType: "number"    betValue: "0"–"9"       → 9× on match
 *   betType: "color"     betValue: "red"|"green"|"violet" → 2× / 4.5× (violet)
 *   betType: "size"      betValue: "big"|"small"  → 2×
 *   betType: "parity"    betValue: "odd"|"even"   → 2×
 *
 * K3:
 *   betType: "sum"       betValue: "3"–"18"       → variable
 *   betType: "triple"    betValue: "any"|"1"–"6"  → 30× / 180×
 *   betType: "pair"      betValue: "any"           → 3×
 *   betType: "size"      betValue: "big"|"small"  → 2×
 *   betType: "parity"    betValue: "odd"|"even"   → 2×
 *
 * 5D:
 *   betType: "position"  betValue: "0:5" (pos:digit 0-4, digit 0-9) → 9×
 *   betType: "size"      betValue: "big"|"small"  → 2×
 *   betType: "parity"    betValue: "odd"|"even"   → 2×
 *
 * QuickRace:
 *   betType: "winner"    betValue: "1"–"8"        → 7.6×
 *   betType: "place"     betValue: "2:3" (top-N:horseNum) → 3.5×/2×/1.5×
 *
 * AndarBahar:
 *   betType: "side"      betValue: "andar"|"bahar" → 1.9×
 *
 * Lucky7:
 *   betType: "result"    betValue: "under"|"lucky7"|"over" → 2× / 7× / 2×
 *
 * Jackpot:
 *   betType: "numbers"   betValue: "1,7,12,23,36" (5 numbers 1-36) → tiered
 *   betType: "bonus"     betValue: "5" (bonus number 1-10) → 8×
 */
router.post("/lottery/:slug/bet", requireAuth, (req, res) => {
  const user = req.user!;
  const slug = req.params.slug as string;
  const { amount, betType, betValue } = req.body as { amount?: number; betType?: string; betValue?: string };

  if (!amount || Number(amount) <= 0) { res.status(400).json({ error: "amount is required and must be positive" }); return; }
  if (!betType) { res.status(400).json({ error: "betType is required" }); return; }
  if (!betValue && betValue !== "0") { res.status(400).json({ error: "betValue is required" }); return; }

  // Normalize betType for andar bahar (accept "side" as betType but store as betValue)
  const normalizedBetType = betType === "side" ? "side" : betType;

  try {
    const result = placeLotteryBet(user.id, slug, Number(amount), normalizedBetType, String(betValue));
    res.json(result);
  } catch (e: any) {
    if (e?.code === "INSUFFICIENT_BALANCE") {
      res.status(400).json({ error: "Insufficient balance" });
    } else {
      res.status(400).json({ error: e.message });
    }
  }
});

// ---------- My bets ----------
/**
 * GET /api/lottery/:slug/my-bets?limit=50
 */
router.get("/lottery/:slug/my-bets", requireAuth, (req, res) => {
  const user = req.user!;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const bets = getUserLotteryBets(user.id, req.params.slug as string, limit);
  res.json({ bets, total: bets.length });
});

/**
 * GET /api/lottery/my-bets?limit=50
 * All lottery bets across all games
 */
router.get("/lottery/my-bets", requireAuth, (req, res) => {
  const user = req.user!;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const bets = getUserLotteryBets(user.id, undefined, limit);
  res.json({ bets, total: bets.length });
});

/**
 * GET /api/lottery/:slug/rounds/:roundId
 * Get a specific round by ID
 */
router.get("/lottery/:slug/rounds/:roundId", (req, res) => {
  const round = lotteryRounds.get(req.params.roundId);
  if (!round || round.gameSlug !== req.params.slug) {
    res.status(404).json({ error: "Round not found" });
    return;
  }
  res.json(round);
});

export default router;
