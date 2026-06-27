import { createHmac, randomBytes } from "node:crypto";

export function newServerSeed(): string {
  return randomBytes(32).toString("hex");
}

export function newClientSeed(): string {
  return randomBytes(16).toString("hex");
}

/** Returns a float in [0, 1) derived from the seeds + nonce */
export function seedFloat(serverSeed: string, clientSeed: string, nonce: number): number {
  const hmac = createHmac("sha256", serverSeed);
  hmac.update(`${clientSeed}:${nonce}`);
  const hex = hmac.digest("hex");
  const int = parseInt(hex.slice(0, 8), 16);
  return int / 0x100000000;
}

/** Returns multiple floats in [0,1) for the same seed combo */
export function seedFloats(serverSeed: string, clientSeed: string, nonce: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => seedFloat(serverSeed, clientSeed, nonce + i));
}

/** Shuffle an array using Fisher-Yates with provably fair floats */
export function seedShuffle<T>(arr: T[], serverSeed: string, clientSeed: string, nonce: number): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const f = seedFloat(serverSeed, clientSeed, nonce + i);
    const j = Math.floor(f * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Crash multiplier from a float: E(x) = 0.99 * 1/f → house edge ~1% */
export function crashMultiplier(f: number): number {
  if (f >= 0.99) return 1.0;
  return Math.max(1.0, parseFloat((0.99 / f).toFixed(2)));
}
