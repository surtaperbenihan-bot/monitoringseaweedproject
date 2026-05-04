import { type Request, type Response, type NextFunction } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret-change-me";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";
const TOKEN_EXPIRY = "1h"; // 1 hour — matches idle timeout on client

interface JwtPayload {
  username: string;
  iat: number;
  exp: number;
}

/**
 * POST /api/auth/login
 * Validates credentials and returns a JWT token.
 */
export async function loginHandler(req: Request, res: Response) {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: "Username dan password harus diisi" });
  }

  if (username !== ADMIN_USERNAME) {
    return res.status(401).json({ message: "Username atau password salah" });
  }

  const isPasswordValid = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
  if (!isPasswordValid) {
    return res.status(401).json({ message: "Username atau password salah" });
  }

  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });

  return res.json({ token, username });
}

/**
 * POST /api/auth/verify
 * Checks if a token is still valid (used on page load).
 */
export function verifyHandler(req: Request, res: Response) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ valid: false });
  }

  try {
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    return res.json({ valid: true, username: decoded.username });
  } catch {
    return res.status(401).json({ valid: false });
  }
}

/**
 * POST /api/auth/refresh
 * Issues a fresh JWT if the current token is still valid.
 * Called silently by the frontend before the token expires.
 */
export function refreshHandler(req: Request, res: Response) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Token tidak ditemukan." });
  }

  try {
    const oldToken = authHeader.slice(7);
    const decoded = jwt.verify(oldToken, JWT_SECRET) as JwtPayload;

    // Issue a fresh token with a new expiry
    const newToken = jwt.sign({ username: decoded.username }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
    return res.json({ token: newToken });
  } catch {
    return res.status(401).json({ message: "Token tidak valid atau sudah expired." });
  }
}

/**
 * POST /api/auth/verify-password
 * Verifies the admin password without creating a new session.
 * Used for bypass lock confirmation on delayed projects.
 */
export async function verifyPasswordHandler(req: Request, res: Response) {
  const { password } = req.body;

  if (!password) {
    return res.status(400).json({ valid: false, message: "Password harus diisi" });
  }

  const isPasswordValid = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
  return res.json({ valid: isPasswordValid });
}

/**
 * Middleware that protects all /api/* routes except auth routes.
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Allow auth endpoints through without token
  if (req.path === "/api/auth/login" || req.path === "/api/auth/verify" || req.path === "/api/auth/refresh") {
    return next();
  }

  // Only protect /api/* routes
  if (!req.path.startsWith("/api/")) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Token tidak ditemukan. Silakan login." });
  }

  try {
    const token = authHeader.slice(7);
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ message: "Token tidak valid atau sudah expired. Silakan login kembali." });
  }
}
