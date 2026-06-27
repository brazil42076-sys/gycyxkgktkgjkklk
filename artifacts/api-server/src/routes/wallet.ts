import { Router, type IRouter } from "express";
import { users, transactions, bets, lotteryBets, credit, debit } from "../lib/store.js";
import { requireAuth } from "../lib/auth-middleware.js";

const router: IRouter = Router();

/**
 * GET /api/wallet/balance
 */
router.get("/wallet/balance", requireAuth, (req, res) => {
  const user = req.user!;
  res.json({ balance: user.balance, currency: "credits" });
});

/**
 * POST /api/wallet/deposit
 * Body: { amount }
 * Simulated deposit — adds credits to balance.
 */
router.post("/wallet/deposit", requireAuth, (req, res) => {
  const user = req.user!;
  const amount = Number(req.body.amount);
  if (!amount || amount <= 0 || amount > 100000) {
    res.status(400).json({ error: "amount must be between 1 and 100000" });
    return;
  }
  const tx = credit(user.id, amount, "Deposit", "deposit");
  res.json({ transactionId: tx.id, amount, balance: user.balance, message: "Deposit successful" });
});

/**
 * POST /api/wallet/withdraw
 * Body: { amount }
 */
router.post("/wallet/withdraw", requireAuth, (req, res) => {
  const user = req.user!;
  const amount = Number(req.body.amount);
  if (!amount || amount <= 0) {
    res.status(400).json({ error: "amount must be positive" });
    return;
  }
  try {
    const tx = debit(user.id, amount, "Withdrawal");
    res.json({ transactionId: tx.id, amount, balance: user.balance, message: "Withdrawal successful" });
  } catch (err: any) {
    if (err.code === "INSUFFICIENT_BALANCE") {
      res.status(400).json({ error: "Insufficient balance", balance: user.balance });
    } else {
      res.status(500).json({ error: "Withdrawal failed" });
    }
  }
});

/**
 * GET /api/wallet/transactions?limit=50&type=bet|win|deposit|withdrawal
 */
router.get("/wallet/transactions", requireAuth, (req, res) => {
  const user = req.user!;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const typeFilter = req.query.type as string | undefined;
  const result = transactions
    .filter((tx) => tx.userId === user.id && (!typeFilter || tx.type === typeFilter))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
  res.json({ transactions: result, total: result.length });
});

/**
 * GET /api/wallet/bet-history?limit=50&gameType=casino|lottery&gameName=crash
 */
router.get("/wallet/bet-history", requireAuth, (req, res) => {
  const user = req.user!;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const gameTypeFilter = req.query.gameType as string | undefined;
  const gameNameFilter = req.query.gameName as string | undefined;

  const casinoBets = gameTypeFilter !== "lottery"
    ? bets
        .filter((b) => b.userId === user.id && (!gameNameFilter || b.gameName === gameNameFilter))
        .map((b) => ({ ...b, gameType: "casino" }))
    : [];

  const lottBets = gameTypeFilter !== "casino"
    ? lotteryBets
        .filter((b) => b.userId === user.id && (!gameNameFilter || b.gameSlug === gameNameFilter))
        .map((b) => ({ ...b, gameType: "lottery" }))
    : [];

  const combined = [...casinoBets, ...lottBets]
    .sort((a, b) => new Date((b as any).createdAt).getTime() - new Date((a as any).createdAt).getTime())
    .slice(0, limit);

  res.json({ bets: combined, total: combined.length });
});

/**
 * GET /api/wallet/stats
 */
router.get("/wallet/stats", requireAuth, (req, res) => {
  const user = req.user!;
  const userBets = bets.filter((b) => b.userId === user.id);
  const userLottBets = lotteryBets.filter((b) => b.userId === user.id && b.status !== "pending");
  const allBets = [
    ...userBets.map((b) => ({ amount: b.amount, payout: b.payout, status: b.status })),
    ...userLottBets.map((b) => ({ amount: b.amount, payout: b.payout, status: b.status })),
  ];
  const totalBets = allBets.length;
  const totalWagered = allBets.reduce((s, b) => s + b.amount, 0);
  const totalPayout = allBets.reduce((s, b) => s + b.payout, 0);
  const wins = allBets.filter((b) => b.status === "won").length;
  const losses = allBets.filter((b) => b.status === "lost").length;
  res.json({
    balance: user.balance,
    totalBets,
    totalWagered: parseFloat(totalWagered.toFixed(2)),
    totalPayout: parseFloat(totalPayout.toFixed(2)),
    netProfit: parseFloat((totalPayout - totalWagered).toFixed(2)),
    wins,
    losses,
    winRate: totalBets > 0 ? parseFloat(((wins / totalBets) * 100).toFixed(2)) : 0,
  });
});

export default router;
