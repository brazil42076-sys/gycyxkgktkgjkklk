import type { Card, CardRank, CardSuit } from "./store.js";

const SUITS: CardSuit[] = ["hearts", "diamonds", "clubs", "spades"];
const RANKS: CardRank[] = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function cardValue(rank: CardRank): number {
  if (rank === "A") return 11;
  if (["J", "Q", "K"].includes(rank)) return 10;
  return parseInt(rank, 10);
}

export function freshDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank, value: cardValue(rank) });
    }
  }
  return deck;
}

export function shuffleDeck(deck: Card[]): Card[] {
  const d = [...deck];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export function dealCards(deck: Card[], n: number): { dealt: Card[]; remaining: Card[] } {
  return { dealt: deck.slice(0, n), remaining: deck.slice(n) };
}

/** Blackjack hand total (handles aces) */
export function handTotal(cards: Card[]): number {
  let total = cards.reduce((s, c) => s + c.value, 0);
  let aces = cards.filter((c) => c.rank === "A").length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

export function isBlackjack(cards: Card[]): boolean {
  return cards.length === 2 && handTotal(cards) === 21;
}

/** Numeric rank for hi-lo comparisons (A=14, K=13 … 2=2) */
export function rankOrder(rank: CardRank): number {
  if (rank === "A") return 14;
  if (rank === "K") return 13;
  if (rank === "Q") return 12;
  if (rank === "J") return 11;
  return parseInt(rank, 10);
}

// ---------- Poker hand evaluation ----------
export type PokerRank =
  | "Royal Flush"
  | "Straight Flush"
  | "Four of a Kind"
  | "Full House"
  | "Flush"
  | "Straight"
  | "Three of a Kind"
  | "Two Pair"
  | "Jacks or Better"
  | "High Card";

export const POKER_PAYOUTS: Record<PokerRank, number> = {
  "Royal Flush": 800,
  "Straight Flush": 50,
  "Four of a Kind": 25,
  "Full House": 9,
  "Flush": 6,
  "Straight": 4,
  "Three of a Kind": 3,
  "Two Pair": 2,
  "Jacks or Better": 1,
  "High Card": 0,
};

export function evaluatePokerHand(cards: Card[]): PokerRank {
  const ranks = cards.map((c) => rankOrder(c.rank));
  const suits = cards.map((c) => c.suit);

  const isFlush = suits.every((s) => s === suits[0]);
  const sorted = [...ranks].sort((a, b) => a - b);

  // Straight detection (handle A-low: A,2,3,4,5)
  const uniqueSorted = [...new Set(sorted)];
  let isStraight =
    uniqueSorted.length === 5 &&
    uniqueSorted[4] - uniqueSorted[0] === 4;
  if (!isStraight && uniqueSorted.join() === "2,3,4,5,14") {
    isStraight = true;
    sorted[sorted.indexOf(14)] = 1;
    sorted.sort((a, b) => a - b);
  }

  // Counts
  const countMap = new Map<number, number>();
  for (const r of ranks) countMap.set(r, (countMap.get(r) ?? 0) + 1);
  const counts = [...countMap.values()].sort((a, b) => b - a);

  if (isFlush && isStraight && sorted[4] === 14) return "Royal Flush";
  if (isFlush && isStraight) return "Straight Flush";
  if (counts[0] === 4) return "Four of a Kind";
  if (counts[0] === 3 && counts[1] === 2) return "Full House";
  if (isFlush) return "Flush";
  if (isStraight) return "Straight";
  if (counts[0] === 3) return "Three of a Kind";
  if (counts[0] === 2 && counts[1] === 2) return "Two Pair";

  // Jacks or Better (one pair with rank >= 11)
  if (counts[0] === 2) {
    const pairedRanks = [...countMap.entries()]
      .filter(([, c]) => c === 2)
      .map(([r]) => r);
    if (pairedRanks.some((r) => r >= 11)) return "Jacks or Better";
  }

  return "High Card";
}
