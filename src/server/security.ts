import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import type { UserRole } from '../domain/rules.ts';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const REFRESH_COOKIE_NAME = 'sd_refresh_token';

// Ephemeral fallback only when env secret is unset; never hardcoded or stored in files.
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;
}

export function getOtpSalt(): string {
  return process.env.OTP_SECRET?.trim() || getJwtSecret();
}

function getPayoutEncryptionKey(): Buffer {
  const raw = process.env.PAYOUT_ENCRYPTION_KEY?.trim();
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(getJwtSecret()).digest();
}

export function encryptSensitiveText(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getPayoutEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  email: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    issuer: 'surco-directo',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      issuer: 'surco-directo',
    }) as jwt.JwtPayload;
    if (
      typeof decoded.sub === 'string' &&
      (decoded.role === 'BUYER' || decoded.role === 'PRODUCER') &&
      typeof decoded.email === 'string'
    ) {
      return { sub: decoded.sub, role: decoded.role, email: decoded.email };
    }
    return null;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim() === 'https';
  }
  return req.secure;
}

export function setRefreshTokenCookie(req: Request, res: Response, rawToken: string): void {
  const isHttps = isHttpsRequest(req);
  const maxAgeSec = Math.floor(REFRESH_TOKEN_TTL_MS / 1000);
  // In HTTPS preview iframes, Partitioned + SameSite=None keeps HttpOnly cookies working;
  // in direct deployments setting COOKIE_SAMESITE=Strict or on localhost uses SameSite=Strict.
  const forceStrict = process.env.COOKIE_SAMESITE === 'Strict';
  const sameSitePart = isHttps && !forceStrict ? 'SameSite=None; Secure; Partitioned' : `SameSite=Strict${isHttps ? '; Secure' : ''}`;
  const cookieHeader = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/api/auth; HttpOnly; Max-Age=${maxAgeSec}; ${sameSitePart}`;
  res.append('Set-Cookie', cookieHeader);
}

export function clearRefreshTokenCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const forceStrict = process.env.COOKIE_SAMESITE === 'Strict';
  const sameSitePart = isHttps && !forceStrict ? 'SameSite=None; Secure; Partitioned' : `SameSite=Strict${isHttps ? '; Secure' : ''}`;
  const cookieHeader = `${REFRESH_COOKIE_NAME}=; Path=/api/auth; HttpOnly; Max-Age=0; ${sameSitePart}`;
  res.append('Set-Cookie', cookieHeader);
}

export interface AuthContext {
  userId: string;
  role: UserRole;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión no autenticada.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Token de acceso inválido o expirado.' });
    return;
  }
  try {
    const [row] = await db
      .select({ id: users.id, role: users.role, email: users.email })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!row) {
      res.status(401).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    req.auth = {
      userId: row.id,
      role: row.role,
      email: row.email,
    };
    next();
  } catch (error) {
    console.error('Auth verification DB error:', error);
    res.status(503).json({ error: 'Error al verificar la sesión. Intenta nuevamente.' });
  }
}

export function requireRole(expectedRole: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Sesión no autenticada.' });
      return;
    }
    if (req.auth.role !== expectedRole) {
      res.status(403).json({
        error:
          expectedRole === 'PRODUCER'
            ? 'Acceso restringido: esta función es exclusiva para productores independientes.'
            : 'Acceso restringido: los productores no pueden comprar ni acceder al catálogo de compra.',
        code: 'ROLE_FORBIDDEN',
      });
      return;
    }
    next();
  };
}

export function requireCsrfCheck(req: Request, res: Response, next: NextFunction): void {
  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith === 'XMLHttpRequest') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) {
        next();
        return;
      }
    } catch {
      // Invalid origin falls through to 403
    }
  }
  res.status(403).json({ error: 'Solicitud rechazada por verificación de origen (CSRF).' });
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

export function createRateLimiter(options: { windowMs: number; max: number; prefix: string }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${options.prefix}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || now > existing.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Demasiadas solicitudes. Intenta nuevamente en ${retryAfterSec} segundos.`,
      });
      return;
    }

    next();
  };
}
