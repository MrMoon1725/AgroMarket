import crypto from 'node:crypto';
import {
  MAX_IMAGE_BYTES,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
} from './constants.ts';

export * from './constants.ts';

export function generateSixDigitOtp(): string {
  const value = crypto.randomInt(0, 1_000_000);
  return String(value).padStart(6, '0');
}

export function hashSecretValue(value: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(value).digest('hex');
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function evaluateOtpAttempt(params: {
  storedHash: string;
  candidateCode: string;
  salt: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  now?: Date;
}): { ok: true } | { ok: false; reason: 'CONSUMED' | 'EXPIRED' | 'MAX_ATTEMPTS' | 'INVALID_CODE' } {
  const now = params.now ?? new Date();
  if (params.consumedAt) {
    return { ok: false, reason: 'CONSUMED' };
  }
  if (now.getTime() > params.expiresAt.getTime()) {
    return { ok: false, reason: 'EXPIRED' };
  }
  if (params.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, reason: 'MAX_ATTEMPTS' };
  }
  const candidateHash = hashSecretValue(params.candidateCode.trim(), params.salt);
  if (!timingSafeHexEqual(params.storedHash, candidateHash)) {
    return { ok: false, reason: 'INVALID_CODE' };
  }
  return { ok: true };
}

export function detectImageMimeFromMagicBytes(
  buffer: Buffer,
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateImageBuffer(
  buffer: Buffer,
  declaredMime: string,
): { ok: true; mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | { ok: false; error: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'El archivo de imagen está vacío.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'La imagen supera el límite máximo permitido de 5 MB.' };
  }
  const detected = detectImageMimeFromMagicBytes(buffer);
  if (!detected) {
    return { ok: false, error: 'Formato de imagen no válido. Solo se permiten JPEG, PNG o WebP.' };
  }
  const normalizedDeclared = declaredMime.toLowerCase().trim();
  const matchesDeclared =
    normalizedDeclared === detected ||
    (detected === 'image/jpeg' && normalizedDeclared === 'image/jpg');
  if (!matchesDeclared) {
    return {
      ok: false,
      error: 'El contenido binario no coincide con el tipo MIME declarado.',
    };
  }
  const ext = detected === 'image/jpeg' ? 'jpg' : detected === 'image/png' ? 'png' : 'webp';
  return { ok: true, mime: detected, ext };
}

/**
 * Verifies Wompi PSE webhook integrity signature:
 * SHA-256 over concatenated property values + timestamp + eventsSecret.
 */
export function verifyWompiEventSignature(payload: {
  data?: Record<string, unknown>;
  signature?: { properties?: string[]; checksum?: string };
  timestamp?: number | string;
}, eventsSecret: string): boolean {
  if (!eventsSecret || !payload.signature?.checksum || !Array.isArray(payload.signature.properties)) {
    return false;
  }
  const resolvedValues = payload.signature.properties.map((propPath) => {
    const parts = propPath.split('.');
    let current: unknown = payload.data;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
        current = (current as Record<string, unknown>)[part];
      } else {
        return '';
      }
    }
    return String(current ?? '');
  });
  const base = `${resolvedValues.join('')}${payload.timestamp ?? ''}${eventsSecret}`;
  const expected = crypto.createHash('sha256').update(base).digest('hex');
  return timingSafeHexEqual(expected.toLowerCase(), payload.signature.checksum.toLowerCase());
}
