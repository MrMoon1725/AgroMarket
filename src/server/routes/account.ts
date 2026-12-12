import { Router } from 'express';
import { eq, isNull, and } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { producerProfiles, refreshTokens, users } from '../../db/schema.ts';
import { COLOMBIA_DEPARTMENTS, MAX_IMAGE_BYTES } from '../../domain/rules.ts';
import {
  type AuthenticatedRequest,
  createRateLimiter,
  encryptSensitiveText,
  hashPassword,
  requireAuth,
  requireRole,
  verifyPassword,
} from '../security.ts';
import { uploadValidatedImage } from '../services/storage.ts';

export const accountRouter = Router();

const uploadRateLimit = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30, prefix: 'upload' });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('/uploads/') ||
        val.startsWith('https://') ||
        val.startsWith('http://'),
      'URL de foto inválida.',
    )
    .nullable()
    .optional(),
  themePreference: z.enum(['light', 'dark', 'system']).optional(),
  // Producer-only fields (NO exact private address allowed)
  farmOrBrandName: z.string().trim().min(2).max(160).optional(),
  department: z
    .string()
    .trim()
    .refine((v) => (COLOMBIA_DEPARTMENTS as readonly string[]).includes(v), 'Departamento inválido.')
    .optional(),
  municipality: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  pickupNotes: z.string().trim().max(300).optional(),
});

const payoutSchema = z.object({
  payoutBankName: z.string().trim().min(2, 'Selecciona banco o billetera.').max(80),
  payoutAccountType: z.enum(['AHORROS', 'CORRIENTE', 'NEQUI', 'DAVIPLATA']),
  payoutAccountNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{6,22}$/, 'Ingresa un número de cuenta o celular válido (6 a 22 dígitos).'),
  payoutHolderDocument: z
    .string()
    .trim()
    .min(5, 'Ingresa el documento del titular.')
    .max(30),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Ingresa tu contraseña actual.'),
  newPassword: z.string().min(8, 'La nueva contraseña debe tener mínimo 8 caracteres.').max(128),
});

accountRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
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
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'Perfil no encontrado.' });
      return;
    }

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

    res.json({ user: { ...userRow, producerProfile } });
  } catch (error) {
    console.error('GET /account/me error:', error);
    res.status(500).json({ error: 'No fue posible cargar el perfil.' });
  }
});

accountRouter.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  // Reject any attempt to mutate immutable role
  if ('role' in (req.body || {})) {
    res.status(403).json({ error: 'El rol de la cuenta es inmutable y no puede modificarse.' });
    return;
  }

  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
    return;
  }

  const data = parsed.data;
  try {
    await db.transaction(async (tx) => {
      const userUpdates: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (data.fullName !== undefined) userUpdates.fullName = data.fullName;
      if (data.phone !== undefined) userUpdates.phone = data.phone;
      if (data.avatarUrl !== undefined) userUpdates.avatarUrl = data.avatarUrl || null;
      if (data.themePreference !== undefined) userUpdates.themePreference = data.themePreference;

      await tx.update(users).set(userUpdates).where(eq(users.id, req.auth!.userId));

      if (
        req.auth!.role === 'PRODUCER' &&
        (data.farmOrBrandName !== undefined ||
          data.department !== undefined ||
          data.municipality !== undefined ||
          data.bio !== undefined ||
          data.pickupNotes !== undefined)
      ) {
        const producerUpdates: Partial<typeof producerProfiles.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (data.farmOrBrandName !== undefined) producerUpdates.farmOrBrandName = data.farmOrBrandName;
        if (data.department !== undefined) producerUpdates.department = data.department;
        if (data.municipality !== undefined) producerUpdates.municipality = data.municipality;
        if (data.bio !== undefined) producerUpdates.bio = data.bio;
        if (data.pickupNotes !== undefined) producerUpdates.pickupNotes = data.pickupNotes;

        await tx
          .update(producerProfiles)
          .set(producerUpdates)
          .where(eq(producerProfiles.userId, req.auth!.userId));
      }
    });

    const [updatedUser] = await db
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
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    let producerProfile = null;
    if (req.auth!.role === 'PRODUCER') {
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
        .where(eq(producerProfiles.userId, req.auth!.userId))
        .limit(1);
      producerProfile = profile ?? null;
    }

    res.json({ user: { ...updatedUser, producerProfile } });
  } catch (error) {
    console.error('PATCH /account/profile error:', error);
    res.status(500).json({ error: 'No fue posible guardar los cambios del perfil.' });
  }
});

accountRouter.patch(
  '/payout',
  requireAuth,
  requireRole('PRODUCER'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = payoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos bancarios inválidos.' });
      return;
    }

    try {
      const encrypted = encryptSensitiveText(parsed.data.payoutAccountNumber);
      const last4 = parsed.data.payoutAccountNumber.slice(-4);

      await db
        .update(producerProfiles)
        .set({
          payoutBankName: parsed.data.payoutBankName,
          payoutAccountType: parsed.data.payoutAccountType,
          payoutAccountEncrypted: encrypted,
          payoutAccountLast4: last4,
          payoutHolderDocument: parsed.data.payoutHolderDocument,
          updatedAt: new Date(),
        })
        .where(eq(producerProfiles.userId, req.auth!.userId));

      res.json({
        payout: {
          payoutBankName: parsed.data.payoutBankName,
          payoutAccountType: parsed.data.payoutAccountType,
          payoutAccountLast4: last4,
          payoutHolderDocument: parsed.data.payoutHolderDocument,
        },
      });
    } catch (error) {
      console.error('PATCH /account/payout error:', error);
      res.status(500).json({ error: 'No fue posible actualizar tu cuenta de cobro.' });
    }
  },
);

accountRouter.patch('/password', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Contraseña inválida.' });
    return;
  }

  try {
    const [row] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!row?.passwordHash) {
      res.status(400).json({
        error: 'Tu cuenta fue creada con Google y no tiene contraseña local configurada.',
      });
      return;
    }

    const valid = await verifyPassword(parsed.data.currentPassword, row.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'La contraseña actual no es correcta.' });
      return;
    }

    const nextHash = await hashPassword(parsed.data.newPassword);
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: nextHash, updatedAt: new Date() })
        .where(eq(users.id, req.auth!.userId));

      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, req.auth!.userId), isNull(refreshTokens.revokedAt)));
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /account/password error:', error);
    res.status(500).json({ error: 'No fue posible cambiar la contraseña.' });
  }
});

accountRouter.post(
  '/upload-image',
  requireAuth,
  uploadRateLimit,
  upload.single('file'),
  async (req: AuthenticatedRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Debes adjuntar una imagen (JPEG, PNG o WebP).' });
      return;
    }

    const folderParam = req.query.folder === 'products' ? 'products' : 'avatars';
    if (folderParam === 'products' && req.auth!.role !== 'PRODUCER') {
      res.status(403).json({ error: 'Solo los productores pueden subir fotografías de lotes.' });
      return;
    }

    try {
      const uploaded = await uploadValidatedImage({
        buffer: file.buffer,
        declaredMime: file.mimetype,
        folder: folderParam,
        ownerId: req.auth!.userId,
      });
      res.status(201).json(uploaded);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Archivo de imagen rechazado.',
      });
    }
  },
);
