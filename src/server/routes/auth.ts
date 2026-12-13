import { Router } from 'express';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { emailOtpCodes, producerProfiles, refreshTokens, users } from '../../db/schema.ts';
import {
  COLOMBIA_DEPARTMENTS,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  evaluateOtpAttempt,
  generateSixDigitOtp,
  hashSecretValue,
} from '../../domain/rules.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  type AuthenticatedRequest,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  clearRefreshTokenCookie,
  createRateLimiter,
  generateOpaqueToken,
  getOtpSalt,
  hashPassword,
  hashToken,
  requireAuth,
  requireCsrfCheck,
  setRefreshTokenCookie,
  signAccessToken,
  verifyPassword,
} from '../security.ts';
import { isEmailServiceConfigured, sendOtpEmail } from '../services/email.ts';

export const authRouter = Router();

const authRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, prefix: 'auth' });
const otpRateLimit = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 12, prefix: 'otp' });

const registerSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Ingresa un correo electrónico válido.'),
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres.')
      .max(128, 'La contraseña es demasiado larga.'),
    fullName: z.string().trim().min(2, 'Ingresa tu nombre completo.').max(120),
    phone: z.string().trim().min(7, 'Ingresa un teléfono de contacto válido.').max(30),
    role: z.enum(['BUYER', 'PRODUCER']),
    // Producer-only fields (strictly Department & Municipality, NEVER exact street address)
    farmOrBrandName: z.string().trim().max(160).optional(),
    department: z.string().trim().max(80).optional(),
    municipality: z.string().trim().max(120).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'PRODUCER') {
      if (!data.farmOrBrandName || data.farmOrBrandName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['farmOrBrandName'],
          message: 'Indica el nombre de tu finca, vereda productora o marca.',
        });
      }
      if (!data.department || !(COLOMBIA_DEPARTMENTS as readonly string[]).includes(data.department)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['department'],
          message: 'Selecciona tu departamento.',
        });
      }
      if (!data.municipality || data.municipality.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['municipality'],
          message: 'Indica tu ciudad o municipio.',
        });
      }
    }
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido.'),
  password: z.string().min(1, 'Ingresa tu contraseña.'),
});

const verifyOtpSchema = z.object({
  challengeId: z.string().uuid('Solicitud de verificación inválida.'),
  code: z.string().trim().regex(/^\d{6}$/, 'El código debe tener exactamente 6 dígitos.'),
});

const firebaseSignInSchema = z.object({
  idToken: z.string().min(20),
  role: z.enum(['BUYER', 'PRODUCER']).optional(),
  phone: z.string().trim().max(30).optional(),
  farmOrBrandName: z.string().trim().max(160).optional(),
  department: z.string().trim().max(80).optional(),
  municipality: z.string().trim().max(120).optional(),
});

async function issueSession(
  req: AuthenticatedRequest,
  res: import('express').Response,
  userRow: {
    id: string;
    email: string;
    role: 'BUYER' | 'PRODUCER';
    fullName: string;
    phone: string;
    avatarUrl: string | null;
    themePreference: 'light' | 'dark' | 'system';
    twoFactorEnabled: boolean;
  },
) {
  const rawRefresh = generateOpaqueToken();
  const refreshHash = hashToken(rawRefresh);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await db.insert(refreshTokens).values({
    userId: userRow.id,
    tokenHash: refreshHash,
    expiresAt,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
    ipAddress: String(req.ip || '').slice(0, 64),
  });

  setRefreshTokenCookie(req, res, rawRefresh);

  const accessToken = signAccessToken({
    sub: userRow.id,
    role: userRow.role,
    email: userRow.email,
  });

  let producerProfile = null;
  if (userRow.role === 'PRODUCER') {
    const [profile] = await db
      .select({
        farmOrBrandName: producerProfiles.farmOrBrandName,
        department: producerProfiles.department,
        municipality: producerProfiles.municipality,
        bio: producerProfiles.bio,
        pickupNotes: producerProfiles.pickupNotes,
        payoutBankName: producerProfiles.payoutBankName,
        payoutAccountType: producerProfiles.payoutAccountType,
        payoutAccountLast4: producerProfiles.payoutAccountLast4,
        payoutHolderDocument: producerProfiles.payoutHolderDocument,
      })
      .from(producerProfiles)
      .where(eq(producerProfiles.userId, userRow.id))
      .limit(1);
    producerProfile = profile ?? null;
  }

  return {
    accessToken,
    user: {
      ...userRow,
      producerProfile,
    },
  };
}

authRouter.post('/register', authRateLimit, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const input = parsed.data;
  try {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con este correo electrónico.' });
      return;
    }

    const passwordHash = await hashPassword(input.password);

    const createdUser = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          email: input.email,
          passwordHash,
          role: input.role,
          fullName: input.fullName,
          phone: input.phone,
          themePreference: 'system',
          twoFactorEnabled: false,
        })
        .returning({
          id: users.id,
          email: users.email,
          role: users.role,
          fullName: users.fullName,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          themePreference: users.themePreference,
          twoFactorEnabled: users.twoFactorEnabled,
        });

      if (input.role === 'PRODUCER') {
        await tx.insert(producerProfiles).values({
          userId: inserted.id,
          farmOrBrandName: input.farmOrBrandName!,
          department: input.department!,
          municipality: input.municipality!,
        });
      }

      return inserted;
    });

    const session = await issueSession(req as AuthenticatedRequest, res, createdUser);
    res.status(201).json(session);
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'No fue posible completar el registro. Intenta nuevamente.' });
  }
});

authRouter.post('/login', authRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credenciales inválidas.' });
    return;
  }

  try {
    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (!userRow || !userRow.passwordHash) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    const passwordOk = await verifyPassword(parsed.data.password, userRow.passwordHash);
    if (!passwordOk) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    if (userRow.twoFactorEnabled) {
      const code = generateSixDigitOtp();
      const expiresAt = new Date(Date.now() + OTP_TTL_MS);
      const [otpRecord] = await db
        .insert(emailOtpCodes)
        .values({
          userId: userRow.id,
          purpose: 'LOGIN_2FA',
          codeHash: hashSecretValue(code, getOtpSalt()),
          attempts: 0,
          expiresAt,
        })
        .returning({ id: emailOtpCodes.id });

      await sendOtpEmail({
        to: userRow.email,
        fullName: userRow.fullName,
        code,
        purposeLabel: 'el inicio de sesión en Surco Directo',
      });

      res.json({
        requiresTwoFactor: true,
        challengeId: otpRecord.id,
        expiresAt: expiresAt.toISOString(),
        maskedEmail: userRow.email.replace(/(^.).*(@.*$)/, '$1***$2'),
        maxAttempts: OTP_MAX_ATTEMPTS,
      });
      return;
    }

    const session = await issueSession(req as AuthenticatedRequest, res, {
      id: userRow.id,
      email: userRow.email,
      role: userRow.role,
      fullName: userRow.fullName,
      phone: userRow.phone,
      avatarUrl: userRow.avatarUrl,
      themePreference: userRow.themePreference,
      twoFactorEnabled: userRow.twoFactorEnabled,
    });
    res.json(session);
  } catch (error) {
    console.error('Login error:', error);
    const message =
      error instanceof Error && error.message.includes('2FA')
        ? error.message
        : 'No fue posible iniciar sesión. Intenta nuevamente.';
    res.status(500).json({ error: message });
  }
});

authRouter.post('/2fa/verify-login', otpRateLimit, async (req, res) => {
  const parsed = verifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Código inválido.' });
    return;
  }

  try {
    const [challenge] = await db
      .select()
      .from(emailOtpCodes)
      .where(and(eq(emailOtpCodes.id, parsed.data.challengeId), eq(emailOtpCodes.purpose, 'LOGIN_2FA')))
      .limit(1);

    if (!challenge) {
      res.status(404).json({ error: 'Solicitud de verificación no encontrada.' });
      return;
    }

    const verdict = evaluateOtpAttempt({
      storedHash: challenge.codeHash,
      candidateCode: parsed.data.code,
      salt: getOtpSalt(),
      attempts: challenge.attempts,
      expiresAt: challenge.expiresAt,
      consumedAt: challenge.consumedAt,
    });

    if (!verdict.ok) {
      if (verdict.reason === 'INVALID_CODE') {
        const nextAttempts = challenge.attempts + 1;
        await db
          .update(emailOtpCodes)
          .set({ attempts: nextAttempts })
          .where(eq(emailOtpCodes.id, challenge.id));
        const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
        res.status(401).json({
          error:
            remaining > 0
              ? `Código incorrecto. Te quedan ${remaining} intento(s).`
              : 'Alcanzaste el máximo de 5 intentos. Inicia sesión nuevamente para recibir un código nuevo.',
          attemptsRemaining: remaining,
        });
        return;
      }
      const reasonMessages = {
        CONSUMED: 'Este código ya fue utilizado.',
        EXPIRED: 'El código expiró (límite de 5 minutos). Solicita uno nuevo.',
        MAX_ATTEMPTS: 'Se superó el límite de 5 intentos para este código.',
      };
      res.status(401).json({ error: reasonMessages[verdict.reason] });
      return;
    }

    await db
      .update(emailOtpCodes)
      .set({ consumedAt: new Date() })
      .where(eq(emailOtpCodes.id, challenge.id));

    const [userRow] = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        themePreference: users.themePreference,
        twoFactorEnabled: users.twoFactorEnabled,
      })
      .from(users)
      .where(eq(users.id, challenge.userId))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    const session = await issueSession(req as AuthenticatedRequest, res, userRow);
    res.json(session);
  } catch (error) {
    console.error('2FA verify-login error:', error);
    res.status(500).json({ error: 'Error al validar el código 2FA.' });
  }
});

// Firebase Google Sign-In bridge (required by Cloud SQL Firebase Auth integration)
authRouter.post('/firebase', authRateLimit, async (req, res) => {
  const parsed = firebaseSignInSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Token de Google inválido.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Tu cuenta de Google no proporcionó un correo verificable.' });
      return;
    }

    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        themePreference: users.themePreference,
        twoFactorEnabled: users.twoFactorEnabled,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      const nextAvatar = existing.avatarUrl || decoded.picture || null;
      await db
        .update(users)
        .set({
          firebaseUid: decoded.uid,
          avatarUrl: nextAvatar,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));
      const session = await issueSession(req as AuthenticatedRequest, res, {
        ...existing,
        avatarUrl: nextAvatar,
      });
      res.json(session);
      return;
    }

    // New user via Google must explicitly pick immutable role first
    if (!parsed.data.role) {
      res.status(202).json({
        needsRoleSelection: true,
        email,
        fullName: decoded.name || email.split('@')[0],
        avatarUrl: decoded.picture || null,
      });
      return;
    }

    if (
      parsed.data.role === 'PRODUCER' &&
      (!parsed.data.farmOrBrandName || !parsed.data.department || !parsed.data.municipality)
    ) {
      res.status(400).json({
        error: 'Para cuentas de Productor debes indicar nombre de finca/marca, departamento y municipio.',
      });
      return;
    }

    const createdUser = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          firebaseUid: decoded.uid,
          email,
          role: parsed.data.role!,
          fullName: decoded.name || email.split('@')[0],
          phone: parsed.data.phone || '',
          avatarUrl: decoded.picture || null,
          themePreference: 'system',
          twoFactorEnabled: false,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { firebaseUid: decoded.uid, updatedAt: new Date() },
        })
        .returning({
          id: users.id,
          email: users.email,
          role: users.role,
          fullName: users.fullName,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          themePreference: users.themePreference,
          twoFactorEnabled: users.twoFactorEnabled,
        });

      if (inserted.role === 'PRODUCER' && parsed.data.farmOrBrandName) {
        await tx
          .insert(producerProfiles)
          .values({
            userId: inserted.id,
            farmOrBrandName: parsed.data.farmOrBrandName,
            department: parsed.data.department!,
            municipality: parsed.data.municipality!,
          })
          .onConflictDoNothing({ target: producerProfiles.userId });
      }

      return inserted;
    });

    const session = await issueSession(req as AuthenticatedRequest, res, createdUser);
    res.status(201).json(session);
  } catch (error) {
    console.error('Firebase auth error:', error);
    res.status(401).json({ error: 'No fue posible verificar tu sesión con Google.' });
  }
});

authRouter.post('/refresh', requireCsrfCheck, async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    res.status(200).json({ authenticated: false, accessToken: null, user: null });
    return;
  }

  try {
    const tokenHash = hashToken(rawToken);
    const [stored] = await db
      .select()
      .from(refreshTokens)
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
      .limit(1);

    if (!stored || stored.expiresAt.getTime() <= Date.now()) {
      clearRefreshTokenCookie(req, res);
      res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' });
      return;
    }

    // Rotate refresh token
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, stored.id));

    const [userRow] = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        themePreference: users.themePreference,
        twoFactorEnabled: users.twoFactorEnabled,
      })
      .from(users)
      .where(eq(users.id, stored.userId))
      .limit(1);

    if (!userRow) {
      clearRefreshTokenCookie(req, res);
      res.status(401).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    const session = await issueSession(req as AuthenticatedRequest, res, userRow);
    res.json(session);
  } catch (error) {
    console.error('Refresh error:', error);
    res.status(500).json({ error: 'Error al renovar la sesión.' });
  }
});

authRouter.post('/logout', requireCsrfCheck, async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (rawToken && typeof rawToken === 'string') {
    try {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.tokenHash, hashToken(rawToken)));
    } catch (error) {
      console.error('Logout token revoke error:', error);
    }
  }
  clearRefreshTokenCookie(req, res);
  res.json({ ok: true });
});

authRouter.get('/2fa/status', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const [row] = await db
      .select({ twoFactorEnabled: users.twoFactorEnabled })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    res.json({
      twoFactorEnabled: Boolean(row?.twoFactorEnabled),
      emailServiceConfigured: isEmailServiceConfigured(),
    });
  } catch (error) {
    console.error('2FA status error:', error);
    res.status(500).json({ error: 'Error al consultar estado 2FA.' });
  }
});

authRouter.post('/2fa/request-toggle', requireAuth, otpRateLimit, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ enable: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parámetro inválido.' });
    return;
  }

  try {
    const [userRow] = await db
      .select({ id: users.id, email: users.email, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }

    const code = generateSixDigitOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);
    const purpose = parsed.data.enable ? 'ENABLE_2FA' : 'DISABLE_2FA';

    const [otpRecord] = await db
      .insert(emailOtpCodes)
      .values({
        userId: userRow.id,
        purpose,
        codeHash: hashSecretValue(code, getOtpSalt()),
        attempts: 0,
        expiresAt,
      })
      .returning({ id: emailOtpCodes.id });

    await sendOtpEmail({
      to: userRow.email,
      fullName: userRow.fullName,
      code,
      purposeLabel: parsed.data.enable
        ? 'activar la verificación en dos pasos (2FA)'
        : 'desactivar la verificación en dos pasos (2FA)',
    });

    res.json({
      challengeId: otpRecord.id,
      expiresAt: expiresAt.toISOString(),
      maxAttempts: OTP_MAX_ATTEMPTS,
    });
  } catch (error) {
    console.error('2FA request-toggle error:', error);
    res.status(503).json({
      error:
        error instanceof Error
          ? error.message
          : 'No fue posible enviar el código de verificación por correo.',
    });
  }
});

authRouter.post('/2fa/confirm-toggle', requireAuth, otpRateLimit, async (req: AuthenticatedRequest, res) => {
  const parsed = verifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Código inválido.' });
    return;
  }

  try {
    const [challenge] = await db
      .select()
      .from(emailOtpCodes)
      .where(
        and(
          eq(emailOtpCodes.id, parsed.data.challengeId),
          eq(emailOtpCodes.userId, req.auth!.userId),
        ),
      )
      .orderBy(desc(emailOtpCodes.createdAt))
      .limit(1);

    if (!challenge || (challenge.purpose !== 'ENABLE_2FA' && challenge.purpose !== 'DISABLE_2FA')) {
      res.status(404).json({ error: 'Solicitud 2FA no encontrada.' });
      return;
    }

    const verdict = evaluateOtpAttempt({
      storedHash: challenge.codeHash,
      candidateCode: parsed.data.code,
      salt: getOtpSalt(),
      attempts: challenge.attempts,
      expiresAt: challenge.expiresAt,
      consumedAt: challenge.consumedAt,
    });

    if (!verdict.ok) {
      if (verdict.reason === 'INVALID_CODE') {
        const nextAttempts = challenge.attempts + 1;
        await db
          .update(emailOtpCodes)
          .set({ attempts: nextAttempts })
          .where(eq(emailOtpCodes.id, challenge.id));
        const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
        res.status(401).json({
          error:
            remaining > 0
              ? `Código incorrecto. Te quedan ${remaining} intento(s).`
              : 'Alcanzaste el máximo de 5 intentos. Solicita un código nuevo.',
        });
        return;
      }
      res.status(401).json({ error: 'El código expiró o superó el máximo de intentos.' });
      return;
    }

    const nextEnabled = challenge.purpose === 'ENABLE_2FA';

    await db.transaction(async (tx) => {
      await tx
        .update(emailOtpCodes)
        .set({ consumedAt: new Date() })
        .where(eq(emailOtpCodes.id, challenge.id));

      await tx
        .update(users)
        .set({ twoFactorEnabled: nextEnabled, updatedAt: new Date() })
        .where(eq(users.id, req.auth!.userId));
    });

    res.json({ twoFactorEnabled: nextEnabled });
  } catch (error) {
    console.error('2FA confirm-toggle error:', error);
    res.status(500).json({ error: 'Error al actualizar la configuración 2FA.' });
  }
});
