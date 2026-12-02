import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import {
  createSession,
  createUser,
  deleteSession,
  findSessionUser,
  findUserForLogin,
} from "./auth.js";
import type { Role, SessionUser } from "./auth.js";
import { verifyPassword } from "./password.js";

export const authRouter = Router();

function readString(source: unknown, key: string): string | undefined {
  if (typeof source !== "object" || source === null) {
    return undefined;
  }
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (header === undefined) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return rest.join("=");
    }
  }
  return undefined;
}

export async function requireLogin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = readCookie(req, "session");
  const user = token === undefined ? undefined : await findSessionUser(token);
  if (user === undefined) {
    res.status(401).json({ error: "Login required" });
    return;
  }
  res.locals.user = user;
  next();
}

function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  const user: SessionUser | undefined = res.locals.user;
  if (user === undefined || user.role !== "ADMIN") {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  next();
}

authRouter.post("/login", async (req, res) => {
  const username = readString(req.body, "username");
  const password = readString(req.body, "password");
  if (username === undefined || password === undefined) {
    res.status(400).json({ error: "username and password are required" });
    return;
  }
  const user = await findUserForLogin(username);
  const valid =
    user !== undefined && (await verifyPassword(password, user.passwordHash));
  if (user === undefined || !valid) {
    res.status(401).json({ error: "Invalid username or password" });
    return;
  }
  const token = await createSession(user.id);
  res.cookie("session", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ username: user.username, role: user.role });
});

authRouter.post("/logout", async (req, res) => {
  const token = readCookie(req, "session");
  if (token !== undefined) {
    await deleteSession(token);
  }
  res.clearCookie("session");
  res.status(204).send();
});

authRouter.post("/users", requireLogin, requireAdmin, async (req, res) => {
  const username = readString(req.body, "username");
  const password = readString(req.body, "password");
  const roleInput = readString(req.body, "role") ?? "STAFF";
  if (username === undefined || username.trim() === "") {
    res.status(400).json({ error: "username is required" });
    return;
  }
  if (password === undefined || password.length < 8) {
    res.status(400).json({ error: "password must be at least 8 characters" });
    return;
  }
  if (roleInput !== "ADMIN" && roleInput !== "STAFF") {
    res.status(400).json({ error: "role must be ADMIN or STAFF" });
    return;
  }
  const role: Role = roleInput;
  const user = await createUser(username, password, role);
  res.status(201).json(user);
});