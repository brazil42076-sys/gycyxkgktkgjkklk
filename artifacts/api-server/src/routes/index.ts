import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import authRouter from "./auth.js";
import walletRouter from "./wallet.js";
import casinoRouter from "./casino.js";
import lotteryRouter from "./lottery.js";
import adminRouter from "./admin.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(walletRouter);
router.use(casinoRouter);
router.use(lotteryRouter);
router.use(adminRouter);

// API documentation root
router.get("/", (_req, res) => {
  res.json({
    name: "Casino & Lottery Games API",
    version: "1.0.0",
    description: "Full-featured API for 13 casino games and 30 lottery games with admin controls",
    authentication: "Bearer token (apiKey from /api/auth/register or /api/auth/login)",
    admin: {
      note: "Admin key is logged on server startup. Pass via X-Admin-Key header.",
      endpoints: {
        "POST /api/admin/auth": "Verify admin key",
        "GET /api/admin/status": "Full dashboard status [admin]",
        "POST /api/admin/mode": "Set global result mode [admin]",
        "POST /api/admin/mode/:gameSlug": "Set per-game mode override [admin]",
        "DELETE /api/admin/mode/:gameSlug": "Reset per-game mode [admin]",
        "POST /api/admin/lottery/:slug/force": "Force next lottery result [admin]",
        "DELETE /api/admin/lottery/:slug/force": "Clear forced lottery result [admin]",
        "POST /api/admin/casino/:slug/override": "Set next casino play override [admin]",
        "DELETE /api/admin/casino/:slug/override": "Clear casino override [admin]",
        "GET /api/admin/users": "List all users [admin]",
        "POST /api/admin/users/:id/balance": "Set user balance [admin]",
        "GET /api/admin/bets": "Live bet feed [admin]",
        "GET /api/admin/rounds": "Lottery rounds [admin]",
        "GET /api/admin/games": "All games with modes [admin]",
      },
    },
    endpoints: {
      auth: {
        "POST /api/auth/register": "Register a new user — returns apiKey",
        "POST /api/auth/login": "Login — returns apiKey",
        "GET /api/auth/me": "Get current user profile [auth]",
      },
      wallet: {
        "GET /api/wallet/balance": "Get balance [auth]",
        "POST /api/wallet/deposit": "Deposit credits [auth]",
        "POST /api/wallet/withdraw": "Withdraw credits [auth]",
        "GET /api/wallet/transactions": "Transaction history [auth]",
        "GET /api/wallet/bet-history": "Bet history [auth]",
        "GET /api/wallet/stats": "Win/loss statistics [auth]",
      },
      casino: {
        "GET /api/casino/games": "List all 13 casino games",
        "GET /api/casino/games/:slug": "Get game info",
        "GET /api/casino/history": "Bet history [auth]",
        "POST /api/casino/crash/play": "Play Crash Pro [auth]",
        "POST /api/casino/mines/start": "Start Mines session [auth]",
        "POST /api/casino/mines/reveal": "Reveal a cell [auth]",
        "POST /api/casino/mines/cashout": "Cash out Mines [auth]",
        "GET /api/casino/mines/session/:id": "Get session state [auth]",
        "POST /api/casino/dice/play": "Play Classic Dice [auth]",
        "POST /api/casino/roulette/play": "Spin European Roulette [auth]",
        "POST /api/casino/coinflip/play": "Flip Coin [auth]",
        "POST /api/casino/blackjack/deal": "Deal Blackjack hand [auth]",
        "POST /api/casino/blackjack/hit": "Hit (Blackjack) [auth]",
        "POST /api/casino/blackjack/stand": "Stand (Blackjack) [auth]",
        "POST /api/casino/wheel/play": "Spin Wheel of Fortune [auth]",
        "POST /api/casino/plinko/play": "Drop Plinko ball [auth]",
        "POST /api/casino/hilo/start": "Start HiLo session [auth]",
        "POST /api/casino/hilo/guess": "Guess higher/lower or cashout [auth]",
        "POST /api/casino/limbo/play": "Play Limbo [auth]",
        "POST /api/casino/dragon-tiger/play": "Play Dragon Tiger [auth]",
        "POST /api/casino/baccarat/play": "Play Baccarat Pro [auth]",
        "POST /api/casino/video-poker/deal": "Deal Video Poker hand [auth]",
        "POST /api/casino/video-poker/draw": "Draw Video Poker [auth]",
      },
      lottery: {
        "GET /api/lottery/games": "List all 30 lottery games",
        "GET /api/lottery/games/:slug": "Get lottery game info",
        "GET /api/lottery/:slug/current": "Current open round",
        "POST /api/lottery/:slug/bet": "Place a bet [auth]",
        "GET /api/lottery/:slug/history": "Past rounds",
        "GET /api/lottery/:slug/my-bets": "My bets for this game [auth]",
        "GET /api/lottery/my-bets": "All my lottery bets [auth]",
        "GET /api/lottery/:slug/rounds/:roundId": "Get specific round",
      },
    },
  });
});

export default router;
