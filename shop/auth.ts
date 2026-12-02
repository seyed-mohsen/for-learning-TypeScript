import { createHash, randomBytes } from "node:crypto";
import { pool } from "./db.js";
import { ConflictError } from "./repo.js";
import { hashPassword } from "./password.js";

export type Role = "ADMIN" | "STAFF";

export interface SessionUser {
  id: number;
  username: string;
  role: Role;
}

export interface LoginRow extends SessionUser {
  passwordHash: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUser(
  username: string,
  password: string,
  role: Role
): Promise<SessionUser> {
  const name = username.trim();
  if (name === "") {
    throw new Error("Username cannot be empty");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }
  const passwordHash = await hashPassword(password);
  try {
    const result = await pool.query<SessionUser>(
      `INSERT INTO users (username, password_hash, role)
       VALUES ($1, $2, $3) RETURNING id, username, role`,
      [name, passwordHash, role]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error("Insert failed");
    }
    return row;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new ConflictError("Username already exists");
    }
    throw error;
  }
}

export async function findUserForLogin(
  username: string
): Promise<LoginRow | undefined> {
  const result = await pool.query<LoginRow>(
    `SELECT id, username, role, password_hash AS "passwordHash"
     FROM users WHERE username = $1`,
    [username.trim()]
  );
  return result.rows[0];
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + interval '7 days')`,
    [hashToken(token), userId]
  );
  return token;
}

export async function findSessionUser(
  token: string
): Promise<SessionUser | undefined> {
  const result = await pool.query<SessionUser>(
    `SELECT u.id, u.username, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)]
  );
  return result.rows[0];
}

export async function deleteSession(token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
    hashToken(token),
  ]);
}