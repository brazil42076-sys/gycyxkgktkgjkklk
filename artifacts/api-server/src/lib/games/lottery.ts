import { randomUUID, randomBytes } from "node:crypto";
import { LOTTERY_GAMES, findLotteryGame } from "../catalog.js";
import { lotteryRounds, lotteryBets, users, debit, credit, recordLotteryBet, type LotteryRound, type LotteryBet } from "../store.js";
import { freshDeck, shuffleDeck } from "../cards.js";

// ---------- Round management ----------
let roundTimers: Map<string, NodeJS.Timeout> = new Map();

function makePeriod(gameSlug: string): string {
  const now = Date.now();
  return `${gameSlug}-${now}`;
}

export function getOrCreateCurrentRound(gameSlug: string): LotteryRound {
  const game = findLotteryGame(gameSlug);
  if (!game) throw new Error(`Game not found: ${gameSlug}`);

  // Find any open round for this game
  for (const round of lotteryRounds.values()) {
    if (round.gameSlug === gameSlug && round.status === "open") return round;
  }

  // Create a new round
  const intervalMs = (game.intervalSeconds ?? 60) * 1000;
  const now = Date.now();
  const openAt = new Date(now).toISOString();
  const closeAt = new Date(now + intervalMs * 0.9).toISOString(); // close 10% before draw
  const drawAt = new Date(now + intervalMs).toISOString();
  const round: LotteryRound = {
    id: randomUUID(),
    gameSlug,
    period: makePeriod(gameSlug),
    openAt,
    closeAt,
    drawAt,
    result: null,
    status: "open",
  };
  lotteryRounds.set(round.id, round);

  // Schedule draw
  const timer = setTimeout(() => settleRound(round.id), intervalMs);
  roundTimers.set(round.id, timer);
  return round;
}

function generateResult(gameSlug: string): Record<string, unknown> {
  const slug = gameSlug.split("-").slice(0, -1).join("-"); // strip interval suffix

  if (slug.startsWith("wingo") || slug.startsWith("trxwin") || slug.startsWith("colorpredict")) {
    const number = Math.floor(Math.random() * 10); // 0-9
    let color: string;
    if (number === 0 || number === 5) color = "violet";
    else if ([1, 3, 7, 9].includes(number)) color = "green";
    else color = "red";
    // 0 and 5 also carry red/green
    const extraColor = number === 0 ? "red" : number === 5 ? "green" : null;
    return { number, color, extraColor, big: number >= 5, odd: number % 2 !== 0 };
  }

  if (slug.startsWith("k3")) {
    const dice = [rand16(), rand16(), rand16()];
    const sum = dice.reduce((a, b) => a + b, 0);
    const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
    const counts = [1,2,3,4,5,6].map((n) => dice.filter((d) => d === n).length);
    const hasPair = counts.some((c) => c === 2);
    return { dice, sum, big: sum >= 11, odd: sum % 2 !== 0, triple: isTriple, pair: hasPair && !isTriple };
  }

  if (slug.startsWith("5d")) {
    const digits = [rnd10(), rnd10(), rnd10(), rnd10(), rnd10()];
    const sum = digits.reduce((a, b) => a + b, 0);
    return { digits, sum, big: sum >= 22, odd: sum % 2 !== 0 };
  }

  if (slug.startsWith("quickrace")) {
    const horses = [1,2,3,4,5,6,7,8];
    const shuffled = [...horses].sort(() => Math.random() - 0.5);
    return { finish: shuffled, winner: shuffled[0] };
  }

  if (slug.startsWith("andarbahar")) {
    const deck = shuffleDeck(freshDeck());
    const joker = deck[0];
    const side = Math.random() < 0.5 ? "andar" : "bahar";
    return { joker, winningSide: side };
  }

  if (slug.startsWith("lucky7")) {
    const deck = shuffleDeck(freshDeck());
    const card = deck[0];
    const val = Math.min(card.value, 10); // face cards = 10
    const adjusted = card.rank === "A" ? 1 : val;
    return { card, value: adjusted, result: adjusted < 7 ? "under" : adjusted === 7 ? "lucky7" : "over" };
  }

  if (slug.startsWith("jackpot")) {
    const numbers = new Set<number>();
    while (numbers.size < 5) numbers.add(Math.floor(Math.random() * 36) + 1);
    const bonus = Math.floor(Math.random() * 10) + 1;
    return { numbers: [...numbers].sort((a, b) => a - b), bonus };
  }

  return {};
}

function rand16(): number { return Math.floor(Math.random() * 6) + 1; }
function rnd10(): number { return Math.floor(Math.random() * 10); }

function checkBet(bet: LotteryBet, result: Record<string, unknown>, gameSlug: string): { won: boolean; multiplier: number } {
  const slug = gameSlug.replace(/-\d+[mMs]$/, ""); // normalize slug

  if (slug.startsWith("wingo") || slug.startsWith("trxwin") || slug.startsWith("colorpredict")) {
    return wingoCheck(bet, result);
  }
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
  if (betType === "number") {
    const won = parseInt(betValue) === r.number;
    return { won, multiplier: won ? 9 : 0 };
  }
  if (betType === "color") {
    const won = betValue === r.color || betValue === (r as any).extraColor;
    const multi = betValue === "violet" ? 4.5 : 2;
    return { won, multiplier: won ? multi : 0 };
  }
  if (betType === "size") {
    const won = betValue === (r.big ? "big" : "small");
    return { won, multiplier: won ? 2 : 0 };
  }
  if (betType === "parity") {
    const won = betValue === (r.odd ? "odd" : "even");
    return { won, multiplier: won ? 2 : 0 };
  }
  return { won: false, multiplier: 0 };
}

function k3Check(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const dice = r.dice as number[];
  const sum = r.sum as number;
  if (betType === "sum") {
    const won = sum === parseInt(betValue);
    const sumOdds: Record<number, number> = { 3: 207, 4: 69, 5: 35, 6: 20, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 20, 16: 35, 17: 69, 18: 207 };
    return { won, multiplier: won ? (sumOdds[sum] ?? 1) : 0 };
  }
  if (betType === "triple") {
    if (betValue === "any") {
      return { won: !!r.triple, multiplier: r.triple ? 30 : 0 };
    }
    const n = parseInt(betValue);
    const won = dice.every((d) => d === n);
    return { won, multiplier: won ? 180 : 0 };
  }
  if (betType === "pair") {
    const won = !!r.pair;
    return { won, multiplier: won ? 3 : 0 };
  }
  if (betType === "size") {
    const won = betValue === (r.big ? "big" : "small");
    return { won, multiplier: won ? 2 : 0 };
  }
  if (betType === "parity") {
    const won = betValue === (r.odd ? "odd" : "even");
    return { won, multiplier: won ? 2 : 0 };
  }
  return { won: false, multiplier: 0 };
}

function fiveDCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const digits = r.digits as number[];
  if (betType === "position") {
    const [posStr, valStr] = betValue.split(":");
    const pos = parseInt(posStr);
    const val = parseInt(valStr);
    const won = digits[pos] === val;
    return { won, multiplier: won ? 9 : 0 };
  }
  if (betType === "size") {
    const won = betValue === (r.big ? "big" : "small");
    return { won, multiplier: won ? 2 : 0 };
  }
  if (betType === "parity") {
    const won = betValue === (r.odd ? "odd" : "even");
    return { won, multiplier: won ? 2 : 0 };
  }
  return { won: false, multiplier: 0 };
}

function quickRaceCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const finish = r.finish as number[];
  if (betType === "winner") {
    const won = parseInt(betValue) === r.winner;
    return { won, multiplier: won ? 7.6 : 0 };
  }
  if (betType === "place") {
    const pos = parseInt(betValue.split(":")[0]);
    const horse = parseInt(betValue.split(":")[1]);
    const won = finish.indexOf(horse) < pos;
    const multi = pos === 2 ? 3.5 : pos === 3 ? 2 : 1.5;
    return { won, multiplier: won ? multi : 0 };
  }
  return { won: false, multiplier: 0 };
}

function andarBaharCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const won = bet.betValue === r.winningSide;
  return { won, multiplier: won ? 1.9 : 0 };
}

function lucky7Check(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const result = r.result as string;
  const won = betValue === result;
  const multi = betValue === "lucky7" ? 7 : 2;
  return { won, multiplier: won ? multi : 0 };
}

function jackpotCheck(bet: LotteryBet, r: Record<string, unknown>): { won: boolean; multiplier: number } {
  const { betType, betValue } = bet;
  const drawn = r.numbers as number[];
  const bonus = r.bonus as number;
  if (betType === "numbers") {
    const picked = betValue.split(",").map(Number);
    const matches = picked.filter((n) => drawn.includes(n)).length;
    if (matches === 5) return { won: true, multiplier: 500 };
    if (matches === 4) return { won: true, multiplier: 50 };
    if (matches === 3) return { won: true, multiplier: 10 };
    if (matches === 2) return { won: true, multiplier: 3 };
    return { won: false, multiplier: 0 };
  }
  if (betType === "bonus") {
    const won = parseInt(betValue) === bonus;
    return { won, multiplier: won ? 8 : 0 };
  }
  return { won: false, multiplier: 0 };
}

function settleRound(roundId: string): void {
  const round = lotteryRounds.get(roundId);
  if (!round || round.status !== "open") return;

  round.status = "closed";
  const result = generateResult(round.gameSlug);
  round.result = result;

  // Settle all pending bets for this round
  const pending = lotteryBets.filter((b) => b.roundId === roundId && b.status === "pending");
  for (const bet of pending) {
    const { won, multiplier } = checkBet(bet, result, round.gameSlug);
    bet.status = won ? "won" : "lost";
    bet.multiplier = multiplier;
    bet.payout = won ? parseFloat((bet.amount * multiplier).toFixed(2)) : 0;
    if (bet.payout > 0) {
      credit(bet.userId, bet.payout, `${round.gameSlug} lottery win`);
    }
  }

  round.status = "settled";
  // Auto-create next round
  setTimeout(() => getOrCreateCurrentRound(round.gameSlug), 100);
}

// Initialize rounds for all lottery games on startup
export function initLotteryRounds(): void {
  for (const game of LOTTERY_GAMES) {
    getOrCreateCurrentRound(game.slug);
  }
}

// ---------- Public API ----------
export function getCurrentRound(gameSlug: string): LotteryRound {
  return getOrCreateCurrentRound(gameSlug);
}

export function placeLotteryBet(userId: string, gameSlug: string, betAmount: number, betType: string, betValue: string): object {
  const game = findLotteryGame(gameSlug);
  if (!game) throw new Error(`Game not found: ${gameSlug}`);
  if (betAmount < game.minBet || betAmount > game.maxBet) throw new Error(`Bet must be ${game.minBet}–${game.maxBet}`);

  const round = getOrCreateCurrentRound(gameSlug);
  if (round.status !== "open") throw new Error("Round is not accepting bets");
  if (new Date() > new Date(round.closeAt)) throw new Error("Round is closed for betting");

  debit(userId, betAmount, `${gameSlug} lottery bet`);
  const bet = recordLotteryBet({
    userId,
    roundId: round.id,
    gameSlug,
    betType,
    betValue,
    amount: betAmount,
    multiplier: null,
    payout: 0,
    status: "pending",
  });

  const user = users.get(userId)!;
  return { betId: bet.id, roundId: round.id, period: round.period, drawAt: round.drawAt, betType, betValue, amount: betAmount, status: "pending", balance: user.balance };
}

export function getLotteryHistory(gameSlug: string, limit = 20): LotteryRound[] {
  const settled = [...lotteryRounds.values()]
    .filter((r) => r.gameSlug === gameSlug && r.status === "settled")
    .sort((a, b) => new Date(b.drawAt).getTime() - new Date(a.drawAt).getTime())
    .slice(0, limit);
  return settled;
}

export function getUserLotteryBets(userId: string, gameSlug?: string, limit = 50): LotteryBet[] {
  return lotteryBets
    .filter((b) => b.userId === userId && (!gameSlug || b.gameSlug === gameSlug))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}
