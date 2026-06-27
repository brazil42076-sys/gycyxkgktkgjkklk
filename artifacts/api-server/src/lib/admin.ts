import { randomBytes } from "node:crypto";
import { logger } from "./logger.js";

export type GameMode = "random" | "house_wins" | "player_wins";

export interface AdminState {
  adminKey: string;
  globalMode: GameMode;
  perGameMode: Map<string, GameMode>;       // slug -> override mode
  lotteryForced: Map<string, unknown>;      // gameSlug -> forced draw result for current round
  casinoOverrides: Map<string, unknown>;    // gameSlug -> override for NEXT casino play
}

const defaultKey = process.env["ADMIN_KEY"] ?? "admin-" + randomBytes(8).toString("hex");

export const adminState: AdminState = {
  adminKey: defaultKey,
  globalMode: "random",
  perGameMode: new Map(),
  lotteryForced: new Map(),
  casinoOverrides: new Map(),
};

logger.info({ adminKey: defaultKey }, "Admin key initialized — use this key to access /api/admin/*");

export function getEffectiveMode(gameSlug: string): GameMode {
  return adminState.perGameMode.get(gameSlug) ?? adminState.globalMode;
}

export function setGlobalMode(mode: GameMode): void {
  adminState.globalMode = mode;
}

export function setGameMode(gameSlug: string, mode: GameMode | null): void {
  if (mode === null) {
    adminState.perGameMode.delete(gameSlug);
  } else {
    adminState.perGameMode.set(gameSlug, mode);
  }
}

export function setLotteryForced(gameSlug: string, result: unknown): void {
  adminState.lotteryForced.set(gameSlug, result);
}

export function clearLotteryForced(gameSlug: string): void {
  adminState.lotteryForced.delete(gameSlug);
}

export function setCasinoOverride(gameSlug: string, override: unknown): void {
  adminState.casinoOverrides.set(gameSlug, override);
}

export function popCasinoOverride(gameSlug: string): unknown | undefined {
  const val = adminState.casinoOverrides.get(gameSlug);
  adminState.casinoOverrides.delete(gameSlug);
  return val;
}
