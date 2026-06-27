import type { Request, Response, NextFunction } from "express";
import type { User } from "./store.js";
import { getUserByApiKey } from "./store.js";

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header. Use: Bearer <apiKey>" });
    return;
  }
  const apiKey = header.slice(7).trim();
  const user = getUserByApiKey(apiKey);
  if (!user) {
    res.status(401).json({ error: "Invalid API key" });
    return;
  }
  req.user = user;
  next();
}
