import { Router, type IRouter } from "express";
import { randomUUID } from "node:crypto";
import {
  users, usersByUsername, usersByEmail, usersByApiKey,
  hashPassword, verifyPassword, createUser, credit,
} from "../lib/store.js";
import { requireAuth } from "../lib/auth-middleware.js";

const router: IRouter = Router();

/**
 * POST /api/auth/register
 * Body: { username, email, password }
 * Returns: user object with apiKey
 */
router.post("/auth/register", (req, res) => {
  const { username, email, password } = req.body as { username?: string; email?: string; password?: string };
  if (!username || !email || !password) {
    res.status(400).json({ error: "username, email, and password are required" });
    return;
  }
  if (username.length < 3 || username.length > 30) {
    res.status(400).json({ error: "username must be 3–30 characters" });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "password must be at least 6 characters" });
    return;
  }
  if (usersByUsername.has(username.toLowerCase())) {
    res.status(409).json({ error: "Username already taken" });
    return;
  }
  if (usersByEmail.has(email.toLowerCase())) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }
  const passwordHash = hashPassword(password);
  const user = createUser(username, email, passwordHash);
  res.status(201).json({
    id: user.id,
    username: user.username,
    email: user.email,
    apiKey: user.apiKey,
    balance: user.balance,
    createdAt: user.createdAt,
    message: "Registration successful. Use apiKey as Bearer token for all authenticated requests.",
  });
});

/**
 * POST /api/auth/login
 * Body: { username, password }
 */
router.post("/auth/login", (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ error: "username and password are required" });
    return;
  }
  const userId = usersByUsername.get(username.toLowerCase());
  if (!userId) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const user = users.get(userId)!;
  if (!verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  res.json({
    id: user.id,
    username: user.username,
    email: user.email,
    apiKey: user.apiKey,
    balance: user.balance,
    createdAt: user.createdAt,
  });
});

/**
 * GET /api/auth/me
 * Returns current user profile
 */
router.get("/auth/me", requireAuth, (req, res) => {
  const user = req.user!;
  res.json({
    id: user.id,
    username: user.username,
    email: user.email,
    balance: user.balance,
    createdAt: user.createdAt,
  });
});

export default router;
