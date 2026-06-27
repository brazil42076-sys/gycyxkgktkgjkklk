import { randomUUID } from "node:crypto";
import { LOTTERY_GAMES, findLotteryGame } from "../catalog.js";
import { lotteryRounds, lotteryBets, users, debit, credit, recordLotteryBet, type LotteryRound, type LotteryBet } from "../store.js";
import { freshDeck, shuffleDeck } from "../cards.js";
import { getEffectiveMode, adminState } from "../admin.js";

// ---------- Round management ----------
export function getOrCreateCurrentRound(gameSlug: string): LotteryRound {
  const game = findLotteryGame(gameSlug);
  if (!game) throw new Error(`Game not found: ${gameSlug}`);
  for (const round of lotteryRounds.values()) {
    if (round.gameSlug === gameSlug && round.status === "open") return round;
  }
  const intervalMs = (game.intervalSeconds ?? 60) * 1000;
  const now = Date.now();
  const round: LotteryRound = {
    id: randomUUID(),
    gameSlug,
    period: `${gameSlug}-${now}`,
    openAt: new Date(now).toISOString(),
    closeAt: new Date(now + intervalMs * 0.9).toISOString(),
    drawAt: new Date(now + intervalMs).toISOString(),
    result: null,
    status: "open",
  };
  lotteryRounds.set(round.id, round);
  setTimeout(() => settleRound(round.id), intervalMs);
  return round;
}

// ---------- Result generation ----------
export function generateResult(gameSlug: string, forcedResult?: unknown): Record<string, unknown> {
  if (forcedResult && typeof forcedResult === "object") return forcedResult as Record<string, unknown>;

  const slug = gameSlug.replace(/-\d+[mMs]$/, "").replace(/-[0-9]+s$/, "");

  if (slug.startsWith("wingo") || slug.startsWith("trxwin") || slug.startsWith("colorpredict")) {
    const number = Math.floor(Math.random() * 10);
    let color: string;
    if (number === 0 || number === 5) color = "violet";
    else if ([1, 3, 7, 9].includes(number)) color = "green";
    else color = "red";
    const extraColor = number === 0 ? "red" : number === 5 ? "green" : null;
    return { number, color, extraColor, big: number >= 5, odd: number % 2 !== 0 };
  }
  if (slug.startsWith("k3")) {
    const dice = [r16(), r16(), r16()];
    const sum = dice.reduce((a, b) => a + b, 0);
    const counts = [1,2,3,4,5,6].map(n => dice.filter(d => d === n).length);
    const isTriple = counts.some(c => c === 3);
    const hasPair = counts.some(c => c === 2);
    return { dice, sum, big: sum >= 11, odd: sum % 2 !== 0, triple: isTriple, pair: hasPair && !isTriple };
  }
  if (slug.startsWith("5d")) {
    const digits = [r10(),r10(),r10(),r10(),r10()];
    const sum = digits.reduce((a, b) => a + b, 0);
    return { digits, sum, big: sum >= 22, odd: sum % 2 !== 0 };
  }
  if (slug.startsWith("quickrace")) {
    const finish = [1,2,3,4,5,6,7,8].sort(() => Math.random() - 0.5);
    return { finish, winner: finish[0] };
  }
  if (slug.startsWith("andarbahar")) {
    const deck = shuffleDeck(freshDeck());
    return { joker: deck[0], winningSide: Math.random() < 0.5 ? "andar" : "bahar" };
  }
  if (slug.startsWith("lucky7")) {
    const deck = shuffleDeck(freshDeck());
    const card = deck[0];
    const v = card.rank === "A" ? 1 : Math.min(card.value, 10);
    return { card, value: v, result: v < 7 ? "under" : v === 7 ? "lucky7" : "over" };
  }
  if (slug.startsWith("jackpot")) {
    const numbers = new Set<number>();
    while (numbers.size < 5) numbers.add(Math.floor(Math.random() * 36) + 1);
    return { numbers: [...numbers].sort((a,b) => a-b), bonus: Math.floor(Math.random() * 10) + 1 };
  }
  return {};
}

function r16(): number { return Math.floor(Math.random() * 6) + 1; }
function r10(): number { return Math.floor(Math.random() * 10); }

// ---------- Mode-aware result generation ----------
function generateResultWithMode(gameSlug: string, roundId: string): Record<string, unknown> {
  // Check for admin-forced result first
  const forced = adminState.lotteryForced.get(gameSlug);
  if (forced) {
    adminState.lotteryForced.delete(gameSlug);
    return generateResult(gameSlug, forced);
  }

  const mode = getEffectiveMode(gameSlug);
  if (mode === "random") return generateResult(gameSlug);

  // Gather current bets for this round to figure out which outcome has most money
  const roundBets = lotteryBets.filter(b => b.roundId === roundId && b.status === "pending");
  if (roundBets.length === 0) return generateResult(gameSlug);

  // Aggregate bet amounts by (betType, betValue)
  const betMap = new Map<string, number>();
  for (const bet of roundBets) {
    const key = `${bet.betType}:${bet.betValue}`;
    betMap.set(key, (betMap.get(key) ?? 0) + bet.amount);
  }

  // Determine what results would cause wins/losses for which bets
  // Try candidate results to find the best one for the mode
  const slug = gameSlug.replace(/-\d+[mMs]$/, "").replace(/-[0-9]+s$/, "");
  const candidates = getCandidateResults(slug);
  if (candidates.length === 0) return generateResult(gameSlug);

  // Score each candidate: total money won by players
  let best = candidates[0];
  let bestScore = mode === "house_wins" ? Infinity : -Infinity;

  for (const candidate of candidates) {
    let totalPlayerWin = 0;
    for (const bet of roundBets) {
      const { won, multiplier } = checkBet(bet, candidate, gameSlug);
      if (won) totalPlayerWin += bet.amount * multiplier;
    }
    if (mode === "house_wins" && totalPlayerWin < bestScore) {
      bestScore = totalPlayerWin; best = candidate;
    } else if (mode === "player_wins" && totalPlayerWin > bestScore) {
      bestScore = totalPlayerWin; best = candidate;
    }
  }
  return best;
}

function getCandidateResults(slug: string): Record<string, unknown>[] {
  if (slug.startsWith("wingo") || slug.startsWith("trxwin") || slug.startsWith("colorpredict")) {
    return Array.from({ length: 10 }, (_, n) => {
      let color = (n === 0 || n === 5) ? "violet" : [1,3,7,9].includes(n) ? "green" : "red";
      return { number: n, color, extraColor: n === 0 ? "red" : n === 5 ? "green" : null, big: n >= 5, odd: n % 2 !== 0 };
    });
  }
  if (slug.startsWith("k3")) {
    // Sample 20 random results
    return Array.from({ length: 20 }, () => {
      const dice = [r16(), r16(), r16()];
      const sum = dice.reduce((a,b) => a+b, 0);
      const counts = [1,2,3,4,5,6].map(n => dice.filter(d => d===n).length);
      return { dice, sum, big: sum >= 11, odd: sum % 2 !== 0, triple: counts.some(c => c===3), pair: counts.some(c => c===2) && !counts.some(c => c===3) };
    });
  }
  if (slug.startsWith("5d")) {
    return Array.from({ length: 10 }, () => {
      const digits = [r10(),r10(),r10(),r10(),r10()];
      const sum = digits.reduce((a,b) => a+b, 0);
      return { digits, sum, big: sum >= 22, odd: sum % 2 !== 0 };
    });
  }
  if (slug.startsWith("quickrace")) {
    return Array.from({ length: 8 }, (_, i) => {
      const finish = [1,2,3,4,5,6,7,8].sort(() => Math.random() - 0.5);
      return { finish, winner: i + 1 };
    });
  }
  if (slug.startsWith("andarbahar")) {
    return [
      { joker: { rank: "A", suit: "spades", value: 11 }, winningSide: "andar" },
      { joker: { rank: "A", suit: "spades", value: 11 }, winningSide: "bahar" },
    ];
  }
  if (slug.startsWith("lucky7")) {
    return [
      { card: {rank:"3",suit:"hearts",value:3}, value: 3, result: "under" },
      { card: {rank:"7",suit:"spades",value:7}, value: 7, result: "lucky7" },
      { card: {rank:"9",suit:"diamonds",value:9}, value: 9, result: "over" },
    ];
  }
  if (slug.startsWith("jackpot")) {
    return Array.from({ length: 5 }, () => {
      const numbers = new Set<number>();
      while (numbers.size < 5) numbers.add(Math.floor(Math.random() * 36) + 1);
      return { numbers: [...numbers].sort((a,b) => a-b), bonus: Math.floor(Math.random() * 10) + 1 };
    });
  }
  return [];
}

// ---------- Bet checking ----------
function checkBet(bet: LotteryBet, result: Record<string, unknown>, gameSlug: string): { won: boolean; multiplier: number } {
  const slug = gameSlug.replace(/-\d+[mMs]$/, "").replace(/-[0-9]+s$/, "");
  if (slug.startsWith("wingo") || slug.startsWith("trxwin") || slug.startsWith("colorpredict")) return wingoCheck(bet, result);
  if (slug.startsWith("k3")) return k3Check(bet, result);
  if (slug.startsWith("5d")) return fiveDCheck(bet, result);
  if (slug.startsWith("quickrace")) return quickRaceCheck(bet, result);
  if (slug.startsWith("andarbahar")) return andarBaharCheck(bet, result);
  if (slug.startsWith("lucky7")) return lucky7Check(bet, result);
  if (slug.startsWith("jackpot")) return jackpotCheck(bet, result);
  return { won: false, multiplier: 0 };
}

function wingoCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  if (betType === "number") { const won = parseInt(betValue) === r.number; return { won, multiplier: won ? 9 : 0 }; }
  if (betType === "color") { const won = betValue === r.color || betValue === (r as any).extraColor; return { won, multiplier: won ? (betValue === "violet" ? 4.5 : 2) : 0 }; }
  if (betType === "size") { const won = betValue === (r.big ? "big" : "small"); return { won, multiplier: won ? 2 : 0 }; }
  if (betType === "parity") { const won = betValue === (r.odd ? "odd" : "even"); return { won, multiplier: won ? 2 : 0 }; }
  return { won: false, multiplier: 0 };
}

function k3Check(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const dice = r.dice as number[];
  const sum = r.sum as number;
  if (betType === "sum") {
    const won = sum === parseInt(betValue);
    const odds: Record<number, number> = { 3:207,4:69,5:35,6:20,7:12,8:8,9:6,10:6,11:6,12:6,13:8,14:12,15:20,16:35,17:69,18:207 };
    return { won, multiplier: won ? (odds[sum] ?? 1) : 0 };
  }
  if (betType === "triple") { if (betValue === "any") return { won: !!r.triple, multiplier: r.triple ? 30 : 0 }; const n = parseInt(betValue); const won = dice.every(d => d === n); return { won, multiplier: won ? 180 : 0 }; }
  if (betType === "pair") { return { won: !!r.pair, multiplier: r.pair ? 3 : 0 }; }
  if (betType === "size") { const won = betValue === (r.big ? "big" : "small"); return { won, multiplier: won ? 2 : 0 }; }
  if (betType === "parity") { const won = betValue === (r.odd ? "odd" : "even"); return { won, multiplier: won ? 2 : 0 }; }
  return { won: false, multiplier: 0 };
}

function fiveDCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const digits = r.digits as number[];
  if (betType === "position") { const [p,v] = betValue.split(":").map(Number); const won = digits[p] === v; return { won, multiplier: won ? 9 : 0 }; }
  if (betType === "size") { const won = betValue === (r.big ? "big" : "small"); return { won, multiplier: won ? 2 : 0 }; }
  if (betType === "parity") { const won = betValue === (r.odd ? "odd" : "even"); return { won, multiplier: won ? 2 : 0 }; }
  return { won: false, multiplier: 0 };
}

function quickRaceCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const finish = r.finish as number[];
  if (betType === "winner") { const won = parseInt(betValue) === r.winner; return { won, multiplier: won ? 7.6 : 0 }; }
  if (betType === "place") { const [pos, horse] = betValue.split(":").map(Number); const won = finish.indexOf(horse) < pos; const m = pos === 2 ? 3.5 : pos === 3 ? 2 : 1.5; return { won, multiplier: won ? m : 0 }; }
  return { won: false, multiplier: 0 };
}

function andarBaharCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const won = bet.betValue === r.winningSide;
  return { won, multiplier: won ? 1.9 : 0 };
}

function lucky7Check(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const won = bet.betValue === r.result;
  return { won, multiplier: won ? (bet.betValue === "lucky7" ? 7 : 2) : 0 };
}

function jackpotCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  if (betType === "numbers") {
    const picked = betValue.split(",").map(Number);
    const drawn = r.numbers as number[];
    const matches = picked.filter(n => drawn.includes(n)).length;
    if (matches === 5) return { won: true, multiplier: 500 };
    if (matches === 4) return { won: true, multiplier: 50 };
    if (matches === 3) return { won: true, multiplier: 10 };
    if (matches === 2) return { won: true, multiplier: 3 };
    return { won: false, multiplier: 0 };
  }
  if (betType === "bonus") { const won = parseInt(betValue) === r.bonus; return { won, multiplier: won ? 8 : 0 }; }
  return { won: false, multiplier: 0 };
}

// ---------- Round settlement ----------
function settleRound(roundId: string): void {
  const round = lotteryRounds.get(roundId);
  if (!round || round.status !== "open") return;
  round.status = "closed";

  const result = generateResultWithMode(round.gameSlug, roundId);
  round.result = result;

  const pending = lotteryBets.filter(b => b.roundId === roundId && b.status === "pending");
  for (const bet of pending) {
    const { won, multiplier } = checkBet(bet, result, round.gameSlug);
    bet.status = won ? "won" : "lost";
    bet.multiplier = multiplier;
    bet.payout = won ? parseFloat((bet.amount * multiplier).toFixed(2)) : 0;
    if (bet.payout > 0) credit(bet.userId, bet.payout, `${round.gameSlug} lottery win`);
  }
  round.status = "settled";
  setTimeout(() => getOrCreateCurrentRound(round.gameSlug), 100);
}

// ---------- Startup ----------
export function initLotteryRounds(): void {
  for (const game of LOTTERY_GAMES) {
    getOrCreateCurrentRound(game.slug);
  }
}

// ---------- Public API ----------
export function getCurrentRound(gameSlug: string): LotteryRound { return getOrCreateCurrentRound(gameSlug); }

export function placeLotteryBet(userId: string, gameSlug: string, betAmount: number, betType: string, betValue: string): object {
  const game = findLotteryGame(gameSlug);
  if (!game) throw new Error(`Game not found: ${gameSlug}`);
  if (betAmount < game.minBet || betAmount > game.maxBet) throw new Error(`Bet must be ${game.minBet}–${game.maxBet}`);
  const round = getOrCreateCurrentRound(gameSlug);
  if (round.status !== "open") throw new Error("Round is not accepting bets");
  if (new Date() > new Date(round.closeAt)) throw new Error("Round is closed for betting");
  debit(userId, betAmount, `${gameSlug} lottery bet`);
  const bet = recordLotteryBet({ userId, roundId: round.id, gameSlug, betType, betValue, amount: betAmount, multiplier: null, payout: 0, status: "pending" });
  const user = users.get(userId)!;
  return { betId: bet.id, roundId: round.id, period: round.period, drawAt: round.drawAt, betType, betValue, amount: betAmount, status: "pending", balance: user.balance };
}

export function getLotteryHistory(gameSlug: string, limit = 20): LotteryRound[] {
  return [...lotteryRounds.values()].filter(r => r.gameSlug === gameSlug && r.status === "settled").sort((a, b) => new Date(b.drawAt).getTime() - new Date(a.drawAt).getTime()).slice(0, limit);
}

export function getUserLotteryBets(userId: string, gameSlug?: string, limit = 50): LotteryBet[] {
  return lotteryBets.filter(b => b.userId === userId && (!gameSlug || b.gameSlug === gameSlug)).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, limit);
}
