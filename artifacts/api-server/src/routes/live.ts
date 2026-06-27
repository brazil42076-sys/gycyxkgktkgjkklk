import { Router, type IRouter } from "express";
import { LOTTERY_GAMES, CASINO_GAMES } from "../lib/catalog.js";
import { lotteryRounds, lotteryBets, bets } from "../lib/store.js";

const router: IRouter = Router();

/**
 * GET /api/live
 * Public — no auth required.
 * Single JSON snapshot of all live lottery rounds and recent casino results.
 * Poll this endpoint to keep your casino frontend in sync.
 */
router.get("/live", (_req, res) => {
  const now = Date.now();

  const lottery = LOTTERY_GAMES.map((game) => {
    const allRounds = [...lotteryRounds.values()].filter(
      (r) => r.gameSlug === game.slug,
    );

    const currentRound = allRounds.find((r) => r.status === "open") ?? null;
    const lastSettled = allRounds
      .filter((r) => r.status === "settled" && r.result !== null)
      .sort(
        (a, b) =>
          new Date(b.drawAt).getTime() - new Date(a.drawAt).getTime(),
      )[0] ?? null;

    const activeBetCount = currentRound
      ? lotteryBets.filter(
          (b) => b.roundId === currentRound.id && b.status === "pending",
        ).length
      : 0;

    return {
      gameSlug: game.slug,
      gameName: game.name,
      category: game.category,
      intervalSeconds: game.intervalSeconds ?? 60,
      currentRound: currentRound
        ? {
            id: currentRound.id,
            period: currentRound.period,
            status: currentRound.status,
            openAt: currentRound.openAt,
            closeAt: currentRound.closeAt,
            drawAt: currentRound.drawAt,
            timeRemainingSeconds: Math.max(
              0,
              Math.floor(
                (new Date(currentRound.drawAt).getTime() - now) / 1000,
              ),
            ),
            activeBetCount,
          }
        : null,
      lastResult: lastSettled
        ? {
            period: lastSettled.period,
            result: lastSettled.result,
            drawAt: lastSettled.drawAt,
          }
        : null,
    };
  });

  const recentCasinoResults = [...bets]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 30)
    .map((b) => ({
      game: b.gameName,
      amount: b.amount,
      payout: b.payout,
      multiplier: b.multiplier,
      status: b.status,
      result: b.gameData,
      playedAt: b.createdAt,
    }));

  res.json({
    timestamp: new Date().toISOString(),
    lottery,
    casino: {
      games: CASINO_GAMES.map((g) => ({ slug: g.slug, name: g.name, category: g.category })),
      recentResults: recentCasinoResults,
    },
  });
});

export default router;
