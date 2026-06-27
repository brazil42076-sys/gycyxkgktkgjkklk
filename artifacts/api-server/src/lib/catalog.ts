export interface GameInfo {
  slug: string;
  name: string;
  category: "casino" | "lottery";
  intervalSeconds?: number;
  description: string;
  minBet: number;
  maxBet: number;
  houseEdge: number;
}

export const CASINO_GAMES: GameInfo[] = [
  { slug: "crash", name: "Crash Pro", category: "casino", description: "Watch the multiplier grow — cash out before it crashes!", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "mines", name: "Mines", category: "casino", description: "Reveal safe cells on a 5×5 grid while avoiding hidden mines.", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "dice", name: "Classic Dice", category: "casino", description: "Roll 0–100 and bet over/under a target.", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "roulette", name: "European Roulette", category: "casino", description: "Single-zero roulette with all classic bet types.", minBet: 1, maxBet: 5000, houseEdge: 0.027 },
  { slug: "coinflip", name: "Coin Flip", category: "casino", description: "Heads or tails — 50/50 with near 2× payout.", minBet: 1, maxBet: 10000, houseEdge: 0.02 },
  { slug: "blackjack", name: "Blackjack VIP", category: "casino", description: "Classic 6-deck blackjack. Dealer stands on soft 17.", minBet: 5, maxBet: 5000, houseEdge: 0.005 },
  { slug: "wheel", name: "Wheel of Fortune", category: "casino", description: "Spin the wheel for multipliers from 1.2× to 50×.", minBet: 1, maxBet: 10000, houseEdge: 0.04 },
  { slug: "plinko", name: "Plinko", category: "casino", description: "Drop a ball through a peg board and land on a multiplier.", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "hilo", name: "HiLo", category: "casino", description: "Guess if the next card is higher or lower — compound your winnings.", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "limbo", name: "Limbo", category: "casino", description: "Set a target multiplier and hope the result exceeds it.", minBet: 1, maxBet: 10000, houseEdge: 0.01 },
  { slug: "dragon-tiger", name: "Dragon Tiger", category: "casino", description: "One card each for Dragon and Tiger — bet on which is higher.", minBet: 1, maxBet: 10000, houseEdge: 0.032 },
  { slug: "baccarat", name: "Baccarat Pro", category: "casino", description: "Bet on Player, Banker, or Tie in classic mini-baccarat.", minBet: 5, maxBet: 10000, houseEdge: 0.011 },
  { slug: "video-poker", name: "Video Poker", category: "casino", description: "5-card draw Jacks or Better video poker.", minBet: 1, maxBet: 1000, houseEdge: 0.005 },
];

export const LOTTERY_GAMES: GameInfo[] = [
  { slug: "wingo-30s",   name: "WinGo 30s",         category: "lottery", intervalSeconds: 30,   description: "Pick a number 0–9 or color every 30 seconds.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "wingo-1m",    name: "WinGo 1 Min",        category: "lottery", intervalSeconds: 60,   description: "Pick a number 0–9 or color every 1 minute.",   minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "wingo-3m",    name: "WinGo 3 Min",        category: "lottery", intervalSeconds: 180,  description: "Pick a number 0–9 or color every 3 minutes.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "wingo-5m",    name: "WinGo 5 Min",        category: "lottery", intervalSeconds: 300,  description: "Pick a number 0–9 or color every 5 minutes.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "wingo-10m",   name: "WinGo 10 Min",       category: "lottery", intervalSeconds: 600,  description: "Pick a number 0–9 or color every 10 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "k3-1m",       name: "K3 1 Min",           category: "lottery", intervalSeconds: 60,   description: "Three-dice lottery every 1 minute.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "k3-3m",       name: "K3 3 Min",           category: "lottery", intervalSeconds: 180,  description: "Three-dice lottery every 3 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "k3-5m",       name: "K3 5 Min",           category: "lottery", intervalSeconds: 300,  description: "Three-dice lottery every 5 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "k3-10m",      name: "K3 10 Min",          category: "lottery", intervalSeconds: 600,  description: "Three-dice lottery every 10 minutes.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "5d-1m",       name: "5D 1 Min",           category: "lottery", intervalSeconds: 60,   description: "Five-digit lottery every 1 minute.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "5d-3m",       name: "5D 3 Min",           category: "lottery", intervalSeconds: 180,  description: "Five-digit lottery every 3 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "5d-5m",       name: "5D 5 Min",           category: "lottery", intervalSeconds: 300,  description: "Five-digit lottery every 5 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "5d-10m",      name: "5D 10 Min",          category: "lottery", intervalSeconds: 600,  description: "Five-digit lottery every 10 minutes.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "trxwin-30s",  name: "Trx Win 30s",        category: "lottery", intervalSeconds: 30,   description: "TRON-hash based WinGo every 30 seconds.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "trxwin-1m",   name: "Trx Win 1 Min",      category: "lottery", intervalSeconds: 60,   description: "TRON-hash based WinGo every 1 minute.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "trxwin-3m",   name: "Trx Win 3 Min",      category: "lottery", intervalSeconds: 180,  description: "TRON-hash based WinGo every 3 minutes.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "trxwin-5m",   name: "Trx Win 5 Min",      category: "lottery", intervalSeconds: 300,  description: "TRON-hash based WinGo every 5 minutes.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "quickrace-1m",name: "Quick Race 1 Min",   category: "lottery", intervalSeconds: 60,   description: "8-horse quick race every 1 minute.",  minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "quickrace-3m",name: "Quick Race 3 Min",   category: "lottery", intervalSeconds: 180,  description: "8-horse quick race every 3 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "quickrace-5m",name: "Quick Race 5 Min",   category: "lottery", intervalSeconds: 300,  description: "8-horse quick race every 5 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "andarbahar-1m",name: "Andar Bahar 1 Min", category: "lottery", intervalSeconds: 60,   description: "Indian card game every 1 minute.",    minBet: 1, maxBet: 10000, houseEdge: 0.03 },
  { slug: "andarbahar-3m",name: "Andar Bahar 3 Min", category: "lottery", intervalSeconds: 180,  description: "Indian card game every 3 minutes.",   minBet: 1, maxBet: 10000, houseEdge: 0.03 },
  { slug: "colorpredict-30s",name: "Color Predict 30s",  category: "lottery", intervalSeconds: 30,  description: "Red/Green/Violet prediction every 30s.", minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "colorpredict-1m", name: "Color Predict 1 Min", category: "lottery", intervalSeconds: 60,  description: "Red/Green/Violet prediction every 1 min.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "colorpredict-3m", name: "Color Predict 3 Min", category: "lottery", intervalSeconds: 180, description: "Red/Green/Violet prediction every 3 min.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "lucky7-1m",   name: "Lucky 7 1 Min",      category: "lottery", intervalSeconds: 60,   description: "Bet under/equal/over 7 every 1 minute.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "lucky7-3m",   name: "Lucky 7 3 Min",      category: "lottery", intervalSeconds: 180,  description: "Bet under/equal/over 7 every 3 minutes.",minBet: 1, maxBet: 10000, houseEdge: 0.05 },
  { slug: "jackpot-1m",  name: "Jackpot 1 Min",      category: "lottery", intervalSeconds: 60,   description: "Jackpot lottery every 1 minute.",  minBet: 1, maxBet: 10000, houseEdge: 0.1 },
  { slug: "jackpot-3m",  name: "Jackpot 3 Min",      category: "lottery", intervalSeconds: 180,  description: "Jackpot lottery every 3 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.1 },
  { slug: "jackpot-5m",  name: "Jackpot 5 Min",      category: "lottery", intervalSeconds: 300,  description: "Jackpot lottery every 5 minutes.", minBet: 1, maxBet: 10000, houseEdge: 0.1 },
];

export const ALL_GAMES: GameInfo[] = [...CASINO_GAMES, ...LOTTERY_GAMES];

export function findGame(slug: string): GameInfo | undefined {
  return ALL_GAMES.find((g) => g.slug === slug);
}

export function findCasinoGame(slug: string): GameInfo | undefined {
  return CASINO_GAMES.find((g) => g.slug === slug);
}

export function findLotteryGame(slug: string): GameInfo | undefined {
  return LOTTERY_GAMES.find((g) => g.slug === slug);
}
