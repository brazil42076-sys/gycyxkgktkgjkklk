import { Router, type IRouter } from "express";
import { LOTTERY_GAMES, CASINO_GAMES, findGame } from "../lib/catalog.js";
import { lotteryRounds, lotteryBets, bets } from "../lib/store.js";

const router: IRouter = Router();

// Normalize URL slug: underscores → hyphens, lowercase
function normalizeSlug(raw: string): string {
  return raw.toLowerCase().replace(/_/g, "-");
}

// ---------- helpers ----------

function buildLotteryGameData(gameSlug: string) {
  const game = LOTTERY_GAMES.find((g) => g.slug === gameSlug);
  if (!game) return null;

  const now = Date.now();
  const allRounds = [...lotteryRounds.values()].filter(
    (r) => r.gameSlug === gameSlug,
  );

  const currentRound = allRounds.find((r) => r.status === "open") ?? null;

  const settledRounds = allRounds
    .filter((r) => r.status === "settled" && r.result !== null)
    .sort((a, b) => new Date(b.drawAt).getTime() - new Date(a.drawAt).getTime());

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
    minBet: game.minBet,
    maxBet: game.maxBet,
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
            Math.floor((new Date(currentRound.drawAt).getTime() - now) / 1000),
          ),
          activeBetCount,
        }
      : null,
    recentResults: settledRounds.slice(0, 20).map((r) => ({
      period: r.period,
      result: r.result,
      drawAt: r.drawAt,
    })),
    lastResult: settledRounds[0]
      ? { period: settledRounds[0].period, result: settledRounds[0].result, drawAt: settledRounds[0].drawAt }
      : null,
  };
}

function buildCasinoGameData(gameSlug: string) {
  const game = CASINO_GAMES.find((g) => g.slug === gameSlug);
  if (!game) return null;

  const gameBets = [...bets]
    .filter((b) => b.gameName === game.name)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const recentResults = gameBets.slice(0, 30).map((b) => ({
    amount: b.amount,
    payout: b.payout,
    multiplier: b.multiplier,
    status: b.status,
    result: b.gameData,
    playedAt: b.createdAt,
  }));

  const totalBets = gameBets.length;
  const totalWagered = gameBets.reduce((s, b) => s + b.amount, 0);
  const totalPayout = gameBets.reduce((s, b) => s + b.payout, 0);

  return {
    gameSlug: game.slug,
    gameName: game.name,
    category: game.category,
    description: game.description,
    minBet: game.minBet,
    maxBet: game.maxBet,
    stats: {
      totalBets,
      totalWagered: parseFloat(totalWagered.toFixed(2)),
      totalPayout: parseFloat(totalPayout.toFixed(2)),
      houseProfit: parseFloat((totalWagered - totalPayout).toFixed(2)),
    },
    recentResults,
    lastResult: recentResults[0] ?? null,
  };
}

// ---------- GET /api/live — aggregated snapshot of all games ----------
/**
 * GET /api/live
 * Public — no auth required.
 * Full snapshot: all 30 lottery rounds + all 13 casino games' recent results.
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
      .sort((a, b) => new Date(b.drawAt).getTime() - new Date(a.drawAt).getTime())[0] ?? null;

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
              Math.floor((new Date(currentRound.drawAt).getTime() - now) / 1000),
            ),
            activeBetCount,
          }
        : null,
      lastResult: lastSettled
        ? { period: lastSettled.period, result: lastSettled.result, drawAt: lastSettled.drawAt }
        : null,
    };
  });

  const casino = CASINO_GAMES.map((game) => {
    const gameBets = [...bets]
      .filter((b) => b.gameName === game.name)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      gameSlug: game.slug,
      gameName: game.name,
      lastResult: gameBets[0]
        ? {
            amount: gameBets[0].amount,
            payout: gameBets[0].payout,
            multiplier: gameBets[0].multiplier,
            status: gameBets[0].status,
            result: gameBets[0].gameData,
            playedAt: gameBets[0].createdAt,
          }
        : null,
    };
  });

  res.json({ timestamp: new Date().toISOString(), lottery, casino });
});

// ---------- GET /api/live/:slug — individual game ----------
/**
 * GET /api/live/:slug
 * Public — no auth required.
 * Supports hyphens or underscores (wingo-30s === wingo_30s).
 *
 * Lottery games return: currentRound + timeRemainingSeconds + last 20 results
 * Casino games return:  game info + stats + last 30 play results
 */
router.get("/live/:slug", (req, res) => {
  const slug = normalizeSlug(req.params.slug as string);
  const game = findGame(slug);

  if (!game) {
    res.status(404).json({
      error: `Game "${slug}" not found`,
      hint: "Use /api/live to see all available game slugs",
      availableLotteryGames: LOTTERY_GAMES.map((g) => g.slug),
      availableCasinoGames: CASINO_GAMES.map((g) => g.slug),
    });
    return;
  }

  if (game.category === "lottery") {
    const data = buildLotteryGameData(slug);
    res.json({ timestamp: new Date().toISOString(), ...data });
  } else {
    const data = buildCasinoGameData(slug);
    res.json({ timestamp: new Date().toISOString(), ...data });
  }
});

export default router;
