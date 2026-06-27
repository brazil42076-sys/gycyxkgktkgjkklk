import { randomUUID, randomBytes } from "node:crypto";
import { createHash } from "node:crypto";

export type CardSuit = "hearts" | "diamonds" | "clubs" | "spades";
export type CardRank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface Card {
  suit: CardSuit;
  rank: CardRank;
  value: number;
}

export interface User {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  apiKey: string;
  balance: number;
  createdAt: string;
}

export interface Bet {
  id: string;
  userId: string;
  gameType: "casino" | "lottery";
  gameName: string;
  amount: number;
  payout: number;
  profit: number;
  multiplier: number;
  status: "won" | "lost" | "pending";
  gameData: Record<string, unknown>;
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  type: "deposit" | "withdrawal" | "bet" | "win" | "refund";
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface LotteryRound {
  id: string;
  gameSlug: string;
  period: string;
  openAt: string;
  closeAt: string;
  drawAt: string;
  result: Record<string, unknown> | null;
  status: "open" | "closed" | "settled";
}

export interface LotteryBet {
  id: string;
  userId: string;
  roundId: string;
  gameSlug: string;
  betType: string;
  betValue: string;
  amount: number;
  multiplier: number | null;
  payout: number;
  status: "pending" | "won" | "lost";
  createdAt: string;
}

export interface MinesSession {
  id: string;
  userId: string;
  betAmount: number;
  mineCount: number;
  mines: Set<number>;
  revealed: Set<number>;
  status: "active" | "won" | "lost";
  createdAt: string;
}

export interface BlackjackSession {
  id: string;
  userId: string;
  betAmount: number;
  playerCards: Card[];
  dealerCards: Card[];
  deck: Card[];
  status: "active" | "won" | "lost" | "push" | "blackjack";
  payout: number;
  createdAt: string;
}

export interface HiLoSession {
  id: string;
  userId: string;
  betAmount: number;
  currentCard: Card;
  deck: Card[];
  multiplier: number;
  round: number;
  status: "active" | "cashed_out" | "lost";
  createdAt: string;
}

export interface VideoPokerSession {
  id: string;
  userId: string;
  betAmount: number;
  hand: Card[];
  deck: Card[];
  held: boolean[];
  phase: "deal" | "draw";
  handRank: string | null;
  payout: number;
  status: "active" | "settled";
  createdAt: string;
}

// ---------- In-memory stores ----------
export const users = new Map<string, User>();
export const usersByUsername = new Map<string, string>();
export const usersByEmail = new Map<string, string>();
export const usersByApiKey = new Map<string, string>();
export const bets: Bet[] = [];
export const transactions: Transaction[] = [];
export const lotteryRounds = new Map<string, LotteryRound>();
export const lotteryBets: LotteryBet[] = [];
export const minesSessions = new Map<string, MinesSession>();
export const blackjackSessions = new Map<string, BlackjackSession>();
export const hiloSessions = new Map<string, HiLoSession>();
export const videoPokerSessions = new Map<string, VideoPokerSession>();

// ---------- Helpers ----------
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = createHash("sha256").update(salt + password).digest("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  const computed = createHash("sha256").update(salt + password).digest("hex");
  return computed === hash;
}

export function createUser(username: string, email: string, passwordHash: string): User {
  const id = randomUUID();
  const apiKey = randomBytes(32).toString("hex");
  const user: User = {
    id,
    username,
    email,
    passwordHash,
    apiKey,
    balance: 1000,
    createdAt: new Date().toISOString(),
  };
  users.set(id, user);
  usersByUsername.set(username.toLowerCase(), id);
  usersByEmail.set(email.toLowerCase(), id);
  usersByApiKey.set(apiKey, id);
  return user;
}

export function getUserByApiKey(apiKey: string): User | undefined {
  const uid = usersByApiKey.get(apiKey);
  return uid ? users.get(uid) : undefined;
}

export function debit(userId: string, amount: number, description: string): Transaction {
  const user = users.get(userId)!;
  if (user.balance < amount) throw Object.assign(new Error("Insufficient balance"), { code: "INSUFFICIENT_BALANCE" });
  user.balance -= amount;
  const tx: Transaction = {
    id: randomUUID(),
    userId,
    type: "bet",
    amount,
    balanceAfter: user.balance,
    description,
    createdAt: new Date().toISOString(),
  };
  transactions.push(tx);
  return tx;
}

export function credit(userId: string, amount: number, description: string, type: Transaction["type"] = "win"): Transaction {
  const user = users.get(userId)!;
  user.balance += amount;
  const tx: Transaction = {
    id: randomUUID(),
    userId,
    type,
    amount,
    balanceAfter: user.balance,
    description,
    createdAt: new Date().toISOString(),
  };
  transactions.push(tx);
  return tx;
}

export function recordBet(data: Omit<Bet, "id" | "createdAt">): Bet {
  const bet: Bet = { ...data, id: randomUUID(), createdAt: new Date().toISOString() };
  bets.push(bet);
  return bet;
}

export function recordLotteryBet(data: Omit<LotteryBet, "id" | "createdAt">): LotteryBet {
  const bet: LotteryBet = { ...data, id: randomUUID(), createdAt: new Date().toISOString() };
  lotteryBets.push(bet);
  return bet;
}
