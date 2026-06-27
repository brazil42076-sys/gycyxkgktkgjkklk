import { randomUUID } from "node:crypto";
import {
  users, bets, minesSessions, blackjackSessions, hiloSessions, videoPokerSessions,
  debit, credit, recordBet,
  type MinesSession, type BlackjackSession, type HiLoSession, type VideoPokerSession,
} from "../store.js";
import { seedFloat, seedFloats, newServerSeed, newClientSeed, crashMultiplier, seedShuffle } from "../provably-fair.js";
import { freshDeck, shuffleDeck, dealCards, handTotal, isBlackjack, rankOrder, evaluatePokerHand, POKER_PAYOUTS } from "../cards.js";
import { getEffectiveMode, popCasinoOverride } from "../admin.js";

// ---------- CRASH PRO ----------
export function playCrash(userId: string, betAmount: number, autoCashout: number, clientSeed?: string): object {
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);

  const mode = getEffectiveMode("crash");
  const override = popCasinoOverride("crash") as { crashAt?: number } | undefined;

  let crashAt: number;
  if (override?.crashAt !== undefined) {
    crashAt = override.crashAt;
  } else if (mode === "house_wins") {
    crashAt = 1.0;
  } else if (mode === "player_wins") {
    crashAt = Math.max(autoCashout * 10, 100);
  } else {
    crashAt = crashMultiplier(f);
  }

  const cashedOut = autoCashout <= crashAt;
  const multiplier = cashedOut ? autoCashout : 0;
  const payout = cashedOut ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Crash bet`);
  if (payout > 0) credit(userId, payout, `Crash win`);

  const bet = recordBet({ userId, gameType: "casino", gameName: "crash", amount: betAmount, payout, profit, multiplier, status: cashedOut ? "won" : "lost", gameData: { crashAt, autoCashout, serverSeed, clientSeed: cs, mode } });
  return { betId: bet.id, crashAt, autoCashout, cashedOut, multiplier, payout, profit, balance: user.balance, serverSeed, clientSeed: cs };
}

// ---------- MINES ----------
export function startMines(userId: string, betAmount: number, mineCount: number, clientSeed?: string): object {
  if (mineCount < 1 || mineCount > 24) throw new Error("mineCount must be 1–24");
  debit(userId, betAmount, `Mines bet`);

  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const mode = getEffectiveMode("mines");
  const override = popCasinoOverride("mines") as { minePositions?: number[] } | undefined;

  let mineSet: Set<number>;
  if (override?.minePositions) {
    mineSet = new Set(override.minePositions.slice(0, mineCount));
  } else if (mode === "house_wins") {
    // Mines clustered in first half — very likely to hit on first reveals
    const positions = Array.from({ length: 25 }, (_, i) => i);
    mineSet = new Set(positions.slice(0, mineCount));
  } else if (mode === "player_wins") {
    // Mines only in the last positions — player can safely reveal most of the board
    const positions = Array.from({ length: 25 }, (_, i) => i);
    mineSet = new Set(positions.slice(25 - mineCount));
  } else {
    const positions = Array.from({ length: 25 }, (_, i) => i);
    const shuffled = seedShuffle(positions, serverSeed, cs, 0);
    mineSet = new Set(shuffled.slice(0, mineCount));
  }

  const session: MinesSession = { id: randomUUID(), userId, betAmount, mineCount, mines: mineSet, revealed: new Set(), status: "active", createdAt: new Date().toISOString() };
  minesSessions.set(session.id, session);
  return { sessionId: session.id, mineCount, gridSize: 25, status: "active", serverSeed: "(hidden until cashout)", clientSeed: cs, mode };
}

function minesMultiplier(safe: number, mines: number, revealed: number): number {
  let m = 1;
  for (let i = 0; i < revealed; i++) {
    const remaining = 25 - i;
    const safeRemaining = safe - i;
    m *= remaining / safeRemaining;
  }
  return parseFloat((m * 0.99).toFixed(4));
}

export function revealMines(sessionId: string, userId: string, cellIndex: number): object {
  const session = minesSessions.get(sessionId);
  if (!session || session.userId !== userId) throw new Error("Session not found");
  if (session.status !== "active") throw new Error("Session is not active");
  if (cellIndex < 0 || cellIndex > 24) throw new Error("Cell index must be 0–24");
  if (session.revealed.has(cellIndex)) throw new Error("Cell already revealed");

  const user = users.get(userId)!;
  const isMine = session.mines.has(cellIndex);

  if (isMine) {
    session.status = "lost";
    recordBet({ userId, gameType: "casino", gameName: "mines", amount: session.betAmount, payout: 0, profit: -session.betAmount, multiplier: 0, status: "lost", gameData: { mineCount: session.mineCount, revealed: [...session.revealed], hitMine: cellIndex } });
    return { sessionId, cellIndex, isMine: true, status: "lost", payout: 0, mines: [...session.mines], balance: user.balance };
  }

  session.revealed.add(cellIndex);
  const safeCount = 25 - session.mineCount;
  const multiplier = minesMultiplier(safeCount, session.mineCount, session.revealed.size);
  const potentialPayout = parseFloat((session.betAmount * multiplier).toFixed(2));
  return { sessionId, cellIndex, isMine: false, revealed: [...session.revealed], multiplier, potentialPayout, status: "active" };
}

export function cashoutMines(sessionId: string, userId: string): object {
  const session = minesSessions.get(sessionId);
  if (!session || session.userId !== userId) throw new Error("Session not found");
  if (session.status !== "active") throw new Error("Session is not active");
  if (session.revealed.size === 0) throw new Error("Reveal at least one cell before cashing out");

  const user = users.get(userId)!;
  const safeCount = 25 - session.mineCount;
  const multiplier = minesMultiplier(safeCount, session.mineCount, session.revealed.size);
  const payout = parseFloat((session.betAmount * multiplier).toFixed(2));
  const profit = parseFloat((payout - session.betAmount).toFixed(2));

  session.status = "won";
  credit(userId, payout, `Mines cashout`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "mines", amount: session.betAmount, payout, profit, multiplier, status: "won", gameData: { mineCount: session.mineCount, revealed: [...session.revealed] } });
  return { betId: bet.id, sessionId, multiplier, payout, profit, balance: user.balance };
}

// ---------- CLASSIC DICE ----------
export function playDice(userId: string, betAmount: number, target: number, mode: "over" | "under", clientSeed?: string): object {
  if (target < 2 || target > 98) throw new Error("target must be 2–98");
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);
  const rawRoll = parseFloat((f * 100).toFixed(2));

  const adminMode = getEffectiveMode("dice");
  const override = popCasinoOverride("dice") as { roll?: number } | undefined;

  let roll: number;
  if (override?.roll !== undefined) {
    roll = override.roll;
  } else if (adminMode === "house_wins") {
    roll = mode === "over" ? Math.max(0, target - 1) : Math.min(100, target + 1);
  } else if (adminMode === "player_wins") {
    roll = mode === "over" ? Math.min(99.99, target + 1) : Math.max(0.01, target - 1);
  } else {
    roll = rawRoll;
  }

  const won = mode === "over" ? roll > target : roll < target;
  const chance = mode === "over" ? 100 - target : target;
  const multiplier = won ? parseFloat((99 / chance).toFixed(4)) : 0;
  const payout = won ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Dice bet`);
  if (payout > 0) credit(userId, payout, `Dice win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "dice", amount: betAmount, payout, profit, multiplier, status: won ? "won" : "lost", gameData: { roll, target, mode, serverSeed, clientSeed: cs } });
  return { betId: bet.id, roll, target, mode, won, multiplier, payout, profit, balance: user.balance, serverSeed, clientSeed: cs };
}

// ---------- EUROPEAN ROULETTE ----------
const ROULETTE_REDS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
type RouletteBetType = "number"|"red"|"black"|"odd"|"even"|"low"|"high"|"dozen1"|"dozen2"|"dozen3"|"column1"|"column2"|"column3";

function rouletteMultiplier(betType: RouletteBetType): number {
  if (betType === "number") return 35;
  if (["dozen1","dozen2","dozen3","column1","column2","column3"].includes(betType)) return 2;
  return 1;
}

function rouletteWon(betType: RouletteBetType, betValue: string, spin: number): boolean {
  if (spin === 0) return betType === "number" && parseInt(betValue) === 0;
  if (betType === "number") return spin === parseInt(betValue);
  if (betType === "red") return ROULETTE_REDS.has(spin);
  if (betType === "black") return !ROULETTE_REDS.has(spin);
  if (betType === "odd") return spin % 2 !== 0;
  if (betType === "even") return spin % 2 === 0;
  if (betType === "low") return spin >= 1 && spin <= 18;
  if (betType === "high") return spin >= 19 && spin <= 36;
  if (betType === "dozen1") return spin >= 1 && spin <= 12;
  if (betType === "dozen2") return spin >= 13 && spin <= 24;
  if (betType === "dozen3") return spin >= 25 && spin <= 36;
  if (betType === "column1") return spin % 3 === 1;
  if (betType === "column2") return spin % 3 === 2;
  if (betType === "column3") return spin % 3 === 0;
  return false;
}

function findWinningSpin(betType: RouletteBetType, betValue: string): number {
  if (betType === "number") return parseInt(betValue);
  if (betType === "red") return 1;
  if (betType === "black") return 2;
  if (betType === "odd") return 1;
  if (betType === "even") return 2;
  if (betType === "low") return 1;
  if (betType === "high") return 19;
  if (betType === "dozen1") return 1;
  if (betType === "dozen2") return 13;
  if (betType === "dozen3") return 25;
  if (betType === "column1") return 1;
  if (betType === "column2") return 2;
  if (betType === "column3") return 3;
  return 0;
}

function findLosingSpin(betType: RouletteBetType, betValue: string): number {
  // Return 0 (green) which loses all even-chance bets and most others
  if (betType === "number") return parseInt(betValue) === 0 ? 1 : 0;
  return 0;
}

export function playRoulette(userId: string, betAmount: number, betType: RouletteBetType, betValue: string, clientSeed?: string): object {
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);
  const rawSpin = Math.floor(f * 37);

  const adminMode = getEffectiveMode("roulette");
  const override = popCasinoOverride("roulette") as { spin?: number } | undefined;

  let spin: number;
  if (override?.spin !== undefined) {
    spin = override.spin;
  } else if (adminMode === "house_wins") {
    spin = findLosingSpin(betType, betValue);
  } else if (adminMode === "player_wins") {
    spin = findWinningSpin(betType, betValue);
  } else {
    spin = rawSpin;
  }

  const won = rouletteWon(betType, betValue, spin);
  const multi = rouletteMultiplier(betType);
  const multiplier = won ? multi + 1 : 0;
  const payout = won ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));
  const color = spin === 0 ? "green" : ROULETTE_REDS.has(spin) ? "red" : "black";

  debit(userId, betAmount, `Roulette bet`);
  if (payout > 0) credit(userId, payout, `Roulette win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "roulette", amount: betAmount, payout, profit, multiplier, status: won ? "won" : "lost", gameData: { spin, color, betType, betValue } });
  return { betId: bet.id, spin, color, betType, betValue, won, multiplier, payout, profit, balance: user.balance };
}

// ---------- COIN FLIP ----------
export function playCoinFlip(userId: string, betAmount: number, choice: "heads" | "tails", clientSeed?: string): object {
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);

  const adminMode = getEffectiveMode("coinflip");
  const override = popCasinoOverride("coinflip") as { result?: "heads" | "tails" } | undefined;

  let result: "heads" | "tails";
  if (override?.result) {
    result = override.result;
  } else if (adminMode === "house_wins") {
    result = choice === "heads" ? "tails" : "heads";
  } else if (adminMode === "player_wins") {
    result = choice;
  } else {
    result = f < 0.5 ? "heads" : "tails";
  }

  const won = result === choice;
  const multiplier = won ? 1.96 : 0;
  const payout = won ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Coin flip bet`);
  if (payout > 0) credit(userId, payout, `Coin flip win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "coinflip", amount: betAmount, payout, profit, multiplier, status: won ? "won" : "lost", gameData: { result, choice } });
  return { betId: bet.id, result, choice, won, multiplier, payout, profit, balance: user.balance };
}

// ---------- BLACKJACK VIP ----------
export function startBlackjack(userId: string, betAmount: number): object {
  debit(userId, betAmount, `Blackjack bet`);
  const adminMode = getEffectiveMode("blackjack");

  // Build 6-deck shoe; mode affects card order
  let deck = shuffleDeck([...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck()]);

  if (adminMode === "player_wins") {
    // Put A,10 as first two player cards → natural blackjack
    const aceIdx = deck.findIndex(c => c.rank === "A");
    const tenIdx = deck.findIndex((c, i) => i !== aceIdx && c.value === 10);
    if (aceIdx !== -1) { [deck[0], deck[aceIdx]] = [deck[aceIdx], deck[0]]; }
    if (tenIdx !== -1) { [deck[2], deck[tenIdx]] = [deck[tenIdx], deck[2]]; }
  } else if (adminMode === "house_wins") {
    // Dealer gets 10,10 = 20; player gets 2,3 = 5
    const ten1 = deck.findIndex(c => c.value === 10);
    const ten2 = deck.findIndex((c, i) => i !== ten1 && c.value === 10);
    if (ten1 !== -1) { [deck[1], deck[ten1]] = [deck[ten1], deck[1]]; }
    if (ten2 !== -1) { [deck[3], deck[ten2]] = [deck[ten2], deck[3]]; }
  }

  const { dealt: p1, remaining: d1 } = dealCards(deck, 1);
  const { dealt: dC1, remaining: d2 } = dealCards(d1, 1);
  const { dealt: p2, remaining: d3 } = dealCards(d2, 1);
  const { dealt: dC2, remaining } = dealCards(d3, 1);
  const playerCards = [...p1, ...p2];
  const dealerCards = [...dC1, ...dC2];

  let status: BlackjackSession["status"] = "active";
  let payout = 0;
  const user = users.get(userId)!;

  if (isBlackjack(playerCards) && !isBlackjack(dealerCards)) {
    status = "blackjack";
    payout = parseFloat((betAmount * 2.5).toFixed(2));
    credit(userId, payout, `Blackjack natural`);
    recordBet({ userId, gameType: "casino", gameName: "blackjack", amount: betAmount, payout, profit: payout - betAmount, multiplier: 2.5, status: "won", gameData: { playerCards, dealerCards, result: "natural blackjack" } });
  }

  const session: BlackjackSession = { id: randomUUID(), userId, betAmount, playerCards, dealerCards, deck: remaining, status, payout, createdAt: new Date().toISOString() };
  blackjackSessions.set(session.id, session);
  return { sessionId: session.id, playerCards, dealerUpcard: dealerCards[0], playerTotal: handTotal(playerCards), status, payout: status !== "active" ? payout : undefined, balance: user.balance };
}

export function blackjackHit(sessionId: string, userId: string): object {
  const s = blackjackSessions.get(sessionId);
  if (!s || s.userId !== userId) throw new Error("Session not found");
  if (s.status !== "active") throw new Error("Game already over");
  const { dealt, remaining } = dealCards(s.deck, 1);
  s.playerCards.push(dealt[0]);
  s.deck = remaining;
  const total = handTotal(s.playerCards);
  const user = users.get(userId)!;
  if (total > 21) {
    s.status = "lost";
    recordBet({ userId, gameType: "casino", gameName: "blackjack", amount: s.betAmount, payout: 0, profit: -s.betAmount, multiplier: 0, status: "lost", gameData: { playerCards: s.playerCards, dealerCards: s.dealerCards, result: "bust" } });
    return { sessionId, playerCards: s.playerCards, dealerCards: s.dealerCards, playerTotal: total, status: "lost", payout: 0, balance: user.balance };
  }
  return { sessionId, playerCards: s.playerCards, dealerUpcard: s.dealerCards[0], playerTotal: total, status: "active" };
}

export function blackjackStand(sessionId: string, userId: string): object {
  const s = blackjackSessions.get(sessionId);
  if (!s || s.userId !== userId) throw new Error("Session not found");
  if (s.status !== "active") throw new Error("Game already over");
  while (handTotal(s.dealerCards) < 17) {
    const { dealt, remaining } = dealCards(s.deck, 1);
    s.dealerCards.push(dealt[0]);
    s.deck = remaining;
  }
  const playerTotal = handTotal(s.playerCards);
  const dealerTotal = handTotal(s.dealerCards);
  const user = users.get(userId)!;
  let result: string;
  if (dealerTotal > 21 || playerTotal > dealerTotal) {
    s.status = "won"; s.payout = parseFloat((s.betAmount * 2).toFixed(2));
    credit(userId, s.payout, `Blackjack win`); result = dealerTotal > 21 ? "dealer bust" : "player wins";
  } else if (playerTotal === dealerTotal) {
    s.status = "push"; s.payout = s.betAmount;
    credit(userId, s.payout, `Blackjack push`); result = "push";
  } else {
    s.status = "lost"; s.payout = 0; result = "dealer wins";
  }
  recordBet({ userId, gameType: "casino", gameName: "blackjack", amount: s.betAmount, payout: s.payout, profit: s.payout - s.betAmount, multiplier: s.status === "won" ? 2 : s.status === "push" ? 1 : 0, status: s.status === "push" ? "won" : s.status, gameData: { playerCards: s.playerCards, dealerCards: s.dealerCards, playerTotal, dealerTotal, result } });
  return { sessionId, playerCards: s.playerCards, dealerCards: s.dealerCards, playerTotal, dealerTotal, result, status: s.status, payout: s.payout, profit: s.payout - s.betAmount, balance: user.balance };
}

// ---------- WHEEL OF FORTUNE ----------
const WHEEL_SEGMENTS = [
  { label: "1.2×", multiplier: 1.2, weight: 30 },
  { label: "1.5×", multiplier: 1.5, weight: 20 },
  { label: "2×",   multiplier: 2,   weight: 15 },
  { label: "3×",   multiplier: 3,   weight: 10 },
  { label: "5×",   multiplier: 5,   weight: 8  },
  { label: "10×",  multiplier: 10,  weight: 5  },
  { label: "20×",  multiplier: 20,  weight: 3  },
  { label: "50×",  multiplier: 50,  weight: 1  },
  { label: "0×",   multiplier: 0,   weight: 8  },
];
const WHEEL_TOTAL = WHEEL_SEGMENTS.reduce((s, seg) => s + seg.weight, 0);

export function playWheel(userId: string, betAmount: number, clientSeed?: string): object {
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);

  const adminMode = getEffectiveMode("wheel");
  const override = popCasinoOverride("wheel") as { segmentIndex?: number } | undefined;

  let segment: typeof WHEEL_SEGMENTS[0];
  if (override?.segmentIndex !== undefined) {
    segment = WHEEL_SEGMENTS[Math.min(override.segmentIndex, WHEEL_SEGMENTS.length - 1)];
  } else if (adminMode === "house_wins") {
    segment = WHEEL_SEGMENTS.find(s => s.multiplier === 0)!;
  } else if (adminMode === "player_wins") {
    segment = WHEEL_SEGMENTS.find(s => s.multiplier === 50)!;
  } else {
    let pick = f * WHEEL_TOTAL;
    segment = WHEEL_SEGMENTS[WHEEL_SEGMENTS.length - 1];
    for (const seg of WHEEL_SEGMENTS) { if (pick < seg.weight) { segment = seg; break; } pick -= seg.weight; }
  }

  const won = segment.multiplier > 0;
  const payout = won ? parseFloat((betAmount * segment.multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Wheel bet`);
  if (payout > 0) credit(userId, payout, `Wheel win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "wheel", amount: betAmount, payout, profit, multiplier: segment.multiplier, status: won ? "won" : "lost", gameData: { segment: segment.label } });
  return { betId: bet.id, segment: segment.label, multiplier: segment.multiplier, won, payout, profit, balance: user.balance };
}

// ---------- PLINKO ----------
const PLINKO_MULTIPLIERS: Record<string, number[]> = {
  low:    [5.6, 2.1, 1.1, 1.0, 0.5, 1.0, 1.1, 2.1, 5.6],
  medium: [13,  3.0, 1.3, 0.7, 0.4, 0.7, 1.3, 3.0, 13],
  high:   [29,  4.0, 1.5, 0.3, 0.2, 0.3, 1.5, 4.0, 29],
};

export function playPlinko(userId: string, betAmount: number, risk: "low" | "medium" | "high", rows: number, clientSeed?: string): object {
  if (rows < 8 || rows > 16) throw new Error("rows must be 8–16");
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const floats = seedFloats(serverSeed, cs, 0, rows);

  const adminMode = getEffectiveMode("plinko");
  const override = popCasinoOverride("plinko") as { bucketIndex?: number } | undefined;

  const buckets = PLINKO_MULTIPLIERS[risk];
  let pos = 0;
  const path: ("L" | "R")[] = [];
  for (const f of floats) { if (f < 0.5) { path.push("L"); } else { pos++; path.push("R"); } }

  let bucketIndex: number;
  if (override?.bucketIndex !== undefined) {
    bucketIndex = Math.min(override.bucketIndex, buckets.length - 1);
  } else if (adminMode === "house_wins") {
    // Find the bucket with the lowest multiplier
    bucketIndex = buckets.indexOf(Math.min(...buckets));
  } else if (adminMode === "player_wins") {
    // Find the bucket with the highest multiplier
    bucketIndex = buckets.indexOf(Math.max(...buckets));
  } else {
    bucketIndex = Math.min(pos, buckets.length - 1);
  }

  const multiplier = buckets[bucketIndex];
  const payout = parseFloat((betAmount * multiplier).toFixed(2));
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Plinko bet`);
  if (payout > 0) credit(userId, payout, `Plinko win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "plinko", amount: betAmount, payout, profit, multiplier, status: multiplier > 0 ? "won" : "lost", gameData: { risk, rows, path, bucketIndex } });
  return { betId: bet.id, path, bucketIndex, multiplier, payout, profit, balance: user.balance };
}

// ---------- HILO ----------
export function startHiLo(userId: string, betAmount: number): object {
  debit(userId, betAmount, `HiLo bet`);
  const deck = shuffleDeck(freshDeck());
  const { dealt, remaining } = dealCards(deck, 1);
  const session: HiLoSession = { id: randomUUID(), userId, betAmount, currentCard: dealt[0], deck: remaining, multiplier: 1, round: 0, status: "active", createdAt: new Date().toISOString() };
  hiloSessions.set(session.id, session);
  return { sessionId: session.id, currentCard: dealt[0], multiplier: 1, round: 0, status: "active" };
}

export function guessHiLo(sessionId: string, userId: string, guess: "higher" | "lower" | "cashout"): object {
  const s = hiloSessions.get(sessionId);
  if (!s || s.userId !== userId) throw new Error("Session not found");
  if (s.status !== "active") throw new Error("Game already over");
  const user = users.get(userId)!;

  if (guess === "cashout") {
    s.status = "cashed_out";
    const payout = parseFloat((s.betAmount * s.multiplier).toFixed(2));
    credit(userId, payout, `HiLo cashout`);
    recordBet({ userId, gameType: "casino", gameName: "hilo", amount: s.betAmount, payout, profit: payout - s.betAmount, multiplier: s.multiplier, status: "won", gameData: { rounds: s.round } });
    return { sessionId, status: "cashed_out", multiplier: s.multiplier, payout, profit: payout - s.betAmount, balance: user.balance };
  }

  const adminMode = getEffectiveMode("hilo");
  let nextCard = s.deck[0];
  const remaining = s.deck.slice(1);

  if (adminMode === "player_wins") {
    // Force a card that makes the guess correct
    const current = rankOrder(s.currentCard.rank);
    const correctCard = s.deck.find(c => guess === "higher" ? rankOrder(c.rank) > current : rankOrder(c.rank) < current);
    if (correctCard) {
      const idx = s.deck.indexOf(correctCard);
      s.deck.splice(idx, 1);
      nextCard = correctCard;
    }
  } else if (adminMode === "house_wins") {
    // Force a card that makes the guess wrong
    const current = rankOrder(s.currentCard.rank);
    const wrongCard = s.deck.find(c => guess === "higher" ? rankOrder(c.rank) <= current : rankOrder(c.rank) >= current);
    if (wrongCard) {
      const idx = s.deck.indexOf(wrongCard);
      s.deck.splice(idx, 1);
      nextCard = wrongCard;
    }
  } else {
    s.deck = remaining;
  }

  if (!nextCard) { s.status = "cashed_out"; const p = parseFloat((s.betAmount * s.multiplier).toFixed(2)); credit(userId, p, "HiLo deck end"); return { sessionId, status: "cashed_out", reason: "deck exhausted", payout: p }; }

  const currentRank = rankOrder(s.currentCard.rank);
  const nextRank = rankOrder(nextCard.rank);
  const won = guess === "higher" ? nextRank > currentRank : nextRank < currentRank;
  s.round++;

  if (!won) {
    s.status = "lost";
    recordBet({ userId, gameType: "casino", gameName: "hilo", amount: s.betAmount, payout: 0, profit: -s.betAmount, multiplier: 0, status: "lost", gameData: { rounds: s.round, lostOn: nextCard } });
    return { sessionId, guess, previousCard: s.currentCard, nextCard, won: false, status: "lost", payout: 0, balance: user.balance };
  }

  const rankCount = guess === "higher" ? 14 - currentRank : currentRank - 2;
  const prob = rankCount / 13;
  const roundMult = parseFloat((0.97 / Math.max(prob, 0.01)).toFixed(4));
  s.multiplier = parseFloat((s.multiplier * roundMult).toFixed(4));
  s.currentCard = nextCard;

  return { sessionId, guess, previousCard: s.currentCard, nextCard, won: true, multiplier: s.multiplier, potentialPayout: parseFloat((s.betAmount * s.multiplier).toFixed(2)), round: s.round, status: "active" };
}

// ---------- LIMBO ----------
export function playLimbo(userId: string, betAmount: number, targetMultiplier: number, clientSeed?: string): object {
  if (targetMultiplier < 1.01) throw new Error("targetMultiplier must be >= 1.01");
  const user = users.get(userId)!;
  const serverSeed = newServerSeed();
  const cs = clientSeed ?? newClientSeed();
  const f = seedFloat(serverSeed, cs, 0);

  const adminMode = getEffectiveMode("limbo");
  const override = popCasinoOverride("limbo") as { result?: number } | undefined;

  let result: number;
  if (override?.result !== undefined) {
    result = override.result;
  } else if (adminMode === "house_wins") {
    result = 1.0;
  } else if (adminMode === "player_wins") {
    result = targetMultiplier * 100;
  } else {
    result = parseFloat((0.99 / Math.max(f, 0.0001)).toFixed(4));
  }

  const won = result >= targetMultiplier;
  const payout = won ? parseFloat((betAmount * targetMultiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Limbo bet`);
  if (payout > 0) credit(userId, payout, `Limbo win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "limbo", amount: betAmount, payout, profit, multiplier: won ? targetMultiplier : 0, status: won ? "won" : "lost", gameData: { result, targetMultiplier } });
  return { betId: bet.id, result, targetMultiplier, won, payout, profit, balance: user.balance };
}

// ---------- DRAGON TIGER ----------
export function playDragonTiger(userId: string, betAmount: number, choice: "dragon" | "tiger" | "tie", clientSeed?: string): object {
  const user = users.get(userId)!;
  const deck = shuffleDeck(freshDeck());
  const dragon = deck[0];
  const tiger = deck[1];
  const dragonRank = rankOrder(dragon.rank);
  const tigerRank = rankOrder(tiger.rank);

  const adminMode = getEffectiveMode("dragon-tiger");
  const override = popCasinoOverride("dragon-tiger") as { outcome?: "dragon" | "tiger" | "tie" } | undefined;

  let outcome: "dragon" | "tiger" | "tie";
  if (override?.outcome) {
    outcome = override.outcome;
  } else if (adminMode === "player_wins") {
    outcome = choice === "tie" ? "tie" : choice;
  } else if (adminMode === "house_wins") {
    outcome = choice === "dragon" ? "tiger" : choice === "tiger" ? "dragon" : "dragon";
  } else {
    if (dragonRank > tigerRank) outcome = "dragon";
    else if (tigerRank > dragonRank) outcome = "tiger";
    else outcome = "tie";
  }

  const won = choice === outcome;
  const multiplier = won ? (choice === "tie" ? 8 : 1.97) : 0;
  const payout = won ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Dragon Tiger bet`);
  if (payout > 0) credit(userId, payout, `Dragon Tiger win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "dragon-tiger", amount: betAmount, payout, profit, multiplier, status: won ? "won" : "lost", gameData: { dragon, tiger, outcome, choice } });
  return { betId: bet.id, dragonCard: dragon, tigerCard: tiger, outcome, choice, won, multiplier, payout, profit, balance: user.balance };
}

// ---------- BACCARAT PRO ----------
function baccaratValue(cards: import("../store.js").Card[]): number {
  return cards.reduce((s, c) => (s + c.value) % 10, 0);
}

export function playBaccarat(userId: string, betAmount: number, choice: "player" | "banker" | "tie", clientSeed?: string): object {
  const user = users.get(userId)!;
  const deck = shuffleDeck([...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck(),...freshDeck()]);

  const playerCards = [deck[0], deck[2]];
  const bankerCards = [deck[1], deck[3]];
  let drawIndex = 4;
  if (baccaratValue(playerCards) <= 5) { playerCards.push(deck[drawIndex++]); }
  const bankerThird = playerCards.length === 3;
  if (!bankerThird && baccaratValue(bankerCards) <= 5) { bankerCards.push(deck[drawIndex++]); }
  else if (bankerThird) {
    const pV = playerCards[2].value % 10;
    const bV = baccaratValue(bankerCards);
    if (bV <= 2) bankerCards.push(deck[drawIndex++]);
    else if (bV === 3 && pV !== 8) bankerCards.push(deck[drawIndex++]);
    else if (bV === 4 && [2,3,4,5,6,7].includes(pV)) bankerCards.push(deck[drawIndex++]);
    else if (bV === 5 && [4,5,6,7].includes(pV)) bankerCards.push(deck[drawIndex++]);
    else if (bV === 6 && [6,7].includes(pV)) bankerCards.push(deck[drawIndex++]);
  }
  const finalPlayer = baccaratValue(playerCards);
  const finalBanker = baccaratValue(bankerCards);

  const adminMode = getEffectiveMode("baccarat");
  const override = popCasinoOverride("baccarat") as { outcome?: "player" | "banker" | "tie" } | undefined;

  let outcome: "player" | "banker" | "tie";
  if (override?.outcome) {
    outcome = override.outcome;
  } else if (adminMode === "player_wins") {
    outcome = choice;
  } else if (adminMode === "house_wins") {
    outcome = choice === "player" ? "banker" : choice === "banker" ? "player" : "player";
  } else {
    if (finalPlayer > finalBanker) outcome = "player";
    else if (finalBanker > finalPlayer) outcome = "banker";
    else outcome = "tie";
  }

  const won = choice === outcome;
  let multiplier = 0;
  if (won) { if (choice === "player") multiplier = 2; else if (choice === "banker") multiplier = 1.95; else multiplier = 9; }
  const payout = won ? parseFloat((betAmount * multiplier).toFixed(2)) : 0;
  const profit = parseFloat((payout - betAmount).toFixed(2));

  debit(userId, betAmount, `Baccarat bet`);
  if (payout > 0) credit(userId, payout, `Baccarat win`);
  const bet = recordBet({ userId, gameType: "casino", gameName: "baccarat", amount: betAmount, payout, profit, multiplier, status: won ? "won" : "lost", gameData: { playerCards, bankerCards, finalPlayer, finalBanker, outcome, choice } });
  return { betId: bet.id, playerCards, bankerCards, playerTotal: finalPlayer, bankerTotal: finalBanker, outcome, choice, won, multiplier, payout, profit, balance: user.balance };
}

// ---------- VIDEO POKER ----------
export function dealVideoPoker(userId: string, betAmount: number): object {
  debit(userId, betAmount, `Video Poker bet`);
  const adminMode = getEffectiveMode("video-poker");
  let deck = shuffleDeck(freshDeck());

  if (adminMode === "player_wins") {
    // Force royal flush: A K Q J 10 of spades
    const royalRanks = ["A", "K", "Q", "J", "10"] as const;
    const royal = royalRanks.map(r => deck.find(c => c.rank === r && c.suit === "spades")!).filter(Boolean);
    if (royal.length === 5) {
      royal.forEach(card => { const i = deck.indexOf(card); deck.splice(i, 1); });
      deck = [...royal, ...deck];
    }
  } else if (adminMode === "house_wins") {
    // Force high card (2,4,7,9,J all different suits, no pairs)
    const badHand = [
      deck.find(c => c.rank === "2" && c.suit === "hearts")!,
      deck.find(c => c.rank === "4" && c.suit === "spades")!,
      deck.find(c => c.rank === "7" && c.suit === "clubs")!,
      deck.find(c => c.rank === "9" && c.suit === "diamonds")!,
      deck.find(c => c.rank === "J" && c.suit === "hearts")!,
    ].filter(Boolean);
    if (badHand.length === 5) {
      badHand.forEach(card => { const i = deck.indexOf(card); deck.splice(i, 1); });
      deck = [...badHand, ...deck];
    }
  }

  const { dealt: hand, remaining } = dealCards(deck, 5);
  const session: VideoPokerSession = { id: randomUUID(), userId, betAmount, hand, deck: remaining, held: [false,false,false,false,false], phase: "deal", handRank: null, payout: 0, status: "active", createdAt: new Date().toISOString() };
  videoPokerSessions.set(session.id, session);
  return { sessionId: session.id, hand, phase: "deal", payTable: POKER_PAYOUTS };
}

export function drawVideoPoker(sessionId: string, userId: string, held: boolean[]): object {
  const s = videoPokerSessions.get(sessionId);
  if (!s || s.userId !== userId) throw new Error("Session not found");
  if (s.phase !== "deal") throw new Error("Already in draw phase");
  if (held.length !== 5) throw new Error("held must be array of 5 booleans");

  s.held = held;
  const newHand = [...s.hand];
  let deckIndex = 0;
  for (let i = 0; i < 5; i++) { if (!held[i]) { newHand[i] = s.deck[deckIndex++]; } }
  s.hand = newHand;
  s.phase = "draw";
  s.status = "settled";

  const handRank = evaluatePokerHand(newHand);
  const multiplier = POKER_PAYOUTS[handRank];
  const payout = parseFloat((s.betAmount * multiplier).toFixed(2));
  const profit = parseFloat((payout - s.betAmount).toFixed(2));
  s.handRank = handRank;
  s.payout = payout;

  const user = users.get(userId)!;
  if (payout > 0) credit(userId, payout, `Video Poker win`);
  recordBet({ userId, gameType: "casino", gameName: "video-poker", amount: s.betAmount, payout, profit, multiplier, status: multiplier > 0 ? "won" : "lost", gameData: { hand: newHand, handRank, held } });
  return { sessionId, hand: newHand, held, handRank, multiplier, payout, profit, balance: user.balance };
}
