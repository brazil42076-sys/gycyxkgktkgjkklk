import { Router, type IRouter } from "express";
import { requireAuth } from "../lib/auth-middleware.js";
import { CASINO_GAMES, findCasinoGame } from "../lib/catalog.js";
import { bets, minesSessions, blackjackSessions, hiloSessions, videoPokerSessions } from "../lib/store.js";
import {
  playCrash,
  startMines, revealMines, cashoutMines,
  playDice,
  playRoulette,
  playCoinFlip,
  startBlackjack, blackjackHit, blackjackStand,
  playWheel,
  playPlinko,
  startHiLo, guessHiLo,
  playLimbo,
  playDragonTiger,
  playBaccarat,
  dealVideoPoker, drawVideoPoker,
} from "../lib/games/casino.js";

const router: IRouter = Router();

// ---------- Game catalog ----------
router.get("/casino/games", (_req, res) => {
  res.json({ games: CASINO_GAMES });
});

router.get("/casino/games/:slug", (req, res) => {
  const game = findCasinoGame(req.params.slug);
  if (!game) { res.status(404).json({ error: "Game not found" }); return; }
  res.json(game);
});

// ---------- Bet history ----------
router.get("/casino/history", requireAuth, (req, res) => {
  const user = req.user!;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const gameName = req.query.game as string | undefined;
  const result = bets
    .filter((b) => b.userId === user.id && (!gameName || b.gameName === gameName))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
  res.json({ bets: result, total: result.length });
});

// ---------- CRASH PRO ----------
/**
 * POST /api/casino/crash/play
 * Body: { amount, autoCashout, clientSeed? }
 * autoCashout: target multiplier to auto-cashout at (e.g. 2.0)
 */
router.post("/casino/crash/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, autoCashout, clientSeed } = req.body as { amount?: number; autoCashout?: number; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required and must be positive" }); return; }
  if (!autoCashout || autoCashout < 1.01) { res.status(400).json({ error: "autoCashout must be >= 1.01" }); return; }
  try {
    res.json(playCrash(user.id, Number(amount), Number(autoCashout), clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- MINES ----------
/**
 * POST /api/casino/mines/start
 * Body: { amount, mineCount (1-24), clientSeed? }
 */
router.post("/casino/mines/start", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, mineCount, clientSeed } = req.body as { amount?: number; mineCount?: number; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!mineCount) { res.status(400).json({ error: "mineCount is required (1–24)" }); return; }
  try {
    res.json(startMines(user.id, Number(amount), Number(mineCount), clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/mines/reveal
 * Body: { sessionId, cellIndex (0-24) }
 */
router.post("/casino/mines/reveal", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId, cellIndex } = req.body as { sessionId?: string; cellIndex?: number };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  if (cellIndex === undefined) { res.status(400).json({ error: "cellIndex is required (0–24)" }); return; }
  try {
    res.json(revealMines(sessionId, user.id, Number(cellIndex)));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/mines/cashout
 * Body: { sessionId }
 */
router.post("/casino/mines/cashout", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId } = req.body as { sessionId?: string };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  try {
    res.json(cashoutMines(sessionId, user.id));
  } catch (e: any) { handleGameError(e, res); }
});

/** GET /api/casino/mines/session/:sessionId */
router.get("/casino/mines/session/:sessionId", requireAuth, (req, res) => {
  const user = req.user!;
  const session = minesSessions.get(req.params.sessionId as string);
  if (!session || session.userId !== user.id) { res.status(404).json({ error: "Session not found" }); return; }
  res.json({
    sessionId: session.id,
    mineCount: session.mineCount,
    revealed: [...session.revealed],
    status: session.status,
    betAmount: session.betAmount,
    // Reveal mine positions only when game is over
    mines: session.status !== "active" ? [...session.mines] : undefined,
  });
});

// ---------- CLASSIC DICE ----------
/**
 * POST /api/casino/dice/play
 * Body: { amount, target (2–98), mode ("over"|"under"), clientSeed? }
 */
router.post("/casino/dice/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, target, mode, clientSeed } = req.body as { amount?: number; target?: number; mode?: "over" | "under"; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (target === undefined) { res.status(400).json({ error: "target is required (2–98)" }); return; }
  if (!mode || !["over", "under"].includes(mode)) { res.status(400).json({ error: "mode must be 'over' or 'under'" }); return; }
  try {
    res.json(playDice(user.id, Number(amount), Number(target), mode, clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- EUROPEAN ROULETTE ----------
/**
 * POST /api/casino/roulette/play
 * Body: { amount, betType, betValue, clientSeed? }
 * betType: "number"|"red"|"black"|"odd"|"even"|"low"|"high"|"dozen1"|"dozen2"|"dozen3"|"column1"|"column2"|"column3"
 * betValue: number string (for "number" type), else ignored
 */
router.post("/casino/roulette/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, betType, betValue = "", clientSeed } = req.body as { amount?: number; betType?: string; betValue?: string; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  const validTypes = ["number","red","black","odd","even","low","high","dozen1","dozen2","dozen3","column1","column2","column3"];
  if (!betType || !validTypes.includes(betType)) { res.status(400).json({ error: `betType must be one of: ${validTypes.join(", ")}` }); return; }
  if (betType === "number") {
    const n = parseInt(betValue);
    if (isNaN(n) || n < 0 || n > 36) { res.status(400).json({ error: "betValue must be 0–36 for number bet" }); return; }
  }
  try {
    res.json(playRoulette(user.id, Number(amount), betType as any, betValue, clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- COIN FLIP ----------
/**
 * POST /api/casino/coinflip/play
 * Body: { amount, choice ("heads"|"tails"), clientSeed? }
 */
router.post("/casino/coinflip/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, choice, clientSeed } = req.body as { amount?: number; choice?: "heads" | "tails"; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!choice || !["heads", "tails"].includes(choice)) { res.status(400).json({ error: "choice must be 'heads' or 'tails'" }); return; }
  try {
    res.json(playCoinFlip(user.id, Number(amount), choice, clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- BLACKJACK VIP ----------
/**
 * POST /api/casino/blackjack/deal
 * Body: { amount }
 */
router.post("/casino/blackjack/deal", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount } = req.body as { amount?: number };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  try {
    res.json(startBlackjack(user.id, Number(amount)));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/blackjack/hit
 * Body: { sessionId }
 */
router.post("/casino/blackjack/hit", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId } = req.body as { sessionId?: string };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  try {
    res.json(blackjackHit(sessionId, user.id));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/blackjack/stand
 * Body: { sessionId }
 */
router.post("/casino/blackjack/stand", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId } = req.body as { sessionId?: string };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  try {
    res.json(blackjackStand(sessionId, user.id));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- WHEEL OF FORTUNE ----------
/**
 * POST /api/casino/wheel/play
 * Body: { amount, clientSeed? }
 */
router.post("/casino/wheel/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, clientSeed } = req.body as { amount?: number; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  try {
    res.json(playWheel(user.id, Number(amount), clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- PLINKO ----------
/**
 * POST /api/casino/plinko/play
 * Body: { amount, risk ("low"|"medium"|"high"), rows (8–16), clientSeed? }
 */
router.post("/casino/plinko/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, risk = "medium", rows = 12, clientSeed } = req.body as { amount?: number; risk?: "low" | "medium" | "high"; rows?: number; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!["low", "medium", "high"].includes(risk)) { res.status(400).json({ error: "risk must be low, medium, or high" }); return; }
  try {
    res.json(playPlinko(user.id, Number(amount), risk, Number(rows), clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- HILO ----------
/**
 * POST /api/casino/hilo/start
 * Body: { amount }
 */
router.post("/casino/hilo/start", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount } = req.body as { amount?: number };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  try {
    res.json(startHiLo(user.id, Number(amount)));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/hilo/guess
 * Body: { sessionId, guess ("higher"|"lower"|"cashout") }
 */
router.post("/casino/hilo/guess", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId, guess } = req.body as { sessionId?: string; guess?: "higher" | "lower" | "cashout" };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  if (!guess || !["higher", "lower", "cashout"].includes(guess)) { res.status(400).json({ error: "guess must be 'higher', 'lower', or 'cashout'" }); return; }
  try {
    res.json(guessHiLo(sessionId, user.id, guess));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- LIMBO ----------
/**
 * POST /api/casino/limbo/play
 * Body: { amount, targetMultiplier (>= 1.01), clientSeed? }
 */
router.post("/casino/limbo/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, targetMultiplier, clientSeed } = req.body as { amount?: number; targetMultiplier?: number; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!targetMultiplier) { res.status(400).json({ error: "targetMultiplier is required (>= 1.01)" }); return; }
  try {
    res.json(playLimbo(user.id, Number(amount), Number(targetMultiplier), clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- DRAGON TIGER ----------
/**
 * POST /api/casino/dragon-tiger/play
 * Body: { amount, choice ("dragon"|"tiger"|"tie"), clientSeed? }
 */
router.post("/casino/dragon-tiger/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, choice, clientSeed } = req.body as { amount?: number; choice?: "dragon" | "tiger" | "tie"; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!choice || !["dragon", "tiger", "tie"].includes(choice)) { res.status(400).json({ error: "choice must be 'dragon', 'tiger', or 'tie'" }); return; }
  try {
    res.json(playDragonTiger(user.id, Number(amount), choice, clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- BACCARAT PRO ----------
/**
 * POST /api/casino/baccarat/play
 * Body: { amount, choice ("player"|"banker"|"tie"), clientSeed? }
 */
router.post("/casino/baccarat/play", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount, choice, clientSeed } = req.body as { amount?: number; choice?: "player" | "banker" | "tie"; clientSeed?: string };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  if (!choice || !["player", "banker", "tie"].includes(choice)) { res.status(400).json({ error: "choice must be 'player', 'banker', or 'tie'" }); return; }
  try {
    res.json(playBaccarat(user.id, Number(amount), choice, clientSeed));
  } catch (e: any) { handleGameError(e, res); }
});

// ---------- VIDEO POKER ----------
/**
 * POST /api/casino/video-poker/deal
 * Body: { amount }
 * Returns initial 5-card hand
 */
router.post("/casino/video-poker/deal", requireAuth, (req, res) => {
  const user = req.user!;
  const { amount } = req.body as { amount?: number };
  if (!amount || amount <= 0) { res.status(400).json({ error: "amount is required" }); return; }
  try {
    res.json(dealVideoPoker(user.id, Number(amount)));
  } catch (e: any) { handleGameError(e, res); }
});

/**
 * POST /api/casino/video-poker/draw
 * Body: { sessionId, held: [bool, bool, bool, bool, bool] }
 * held: which cards to keep (true = keep)
 */
router.post("/casino/video-poker/draw", requireAuth, (req, res) => {
  const user = req.user!;
  const { sessionId, held } = req.body as { sessionId?: string; held?: boolean[] };
  if (!sessionId) { res.status(400).json({ error: "sessionId is required" }); return; }
  if (!held || held.length !== 5) { res.status(400).json({ error: "held must be an array of 5 booleans" }); return; }
  try {
    res.json(drawVideoPoker(sessionId, user.id, held));
  } catch (e: any) { handleGameError(e, res); }
});

function handleGameError(err: any, res: any): void {
  if (err?.code === "INSUFFICIENT_BALANCE") {
    res.status(400).json({ error: "Insufficient balance" });
  } else if (err?.message) {
    res.status(400).json({ error: err.message });
  } else {
    res.status(500).json({ error: "Internal game error" });
  }
}

export default router;
