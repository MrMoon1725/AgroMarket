import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateOrderFinancials,
  canTransitionOrderStatus,
  evaluateOtpAttempt,
  generateSixDigitOtp,
  hashSecretValue,
  isRoleAllowedForPath,
  validateImageBuffer,
  validateLogisticsTransitionPayload,
  verifyWompiEventSignature,
} from './rules';

test('RBAC path guards strictly separate PRODUCER and BUYER', () => {
  assert.equal(isRoleAllowedForPath('PRODUCER', '/producer/overview'), true);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/producer/inventory'), true);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/market'), false);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/cart'), false);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/checkout'), false);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/addresses'), false);

  assert.equal(isRoleAllowedForPath('BUYER', '/market'), true);
  assert.equal(isRoleAllowedForPath('BUYER', '/cart'), true);
  assert.equal(isRoleAllowedForPath('BUYER', '/checkout'), true);
  assert.equal(isRoleAllowedForPath('BUYER', '/orders'), true);
  assert.equal(isRoleAllowedForPath('BUYER', '/addresses'), true);
  assert.equal(isRoleAllowedForPath('BUYER', '/producer/overview'), false);
  assert.equal(isRoleAllowedForPath('BUYER', '/producer/orders'), false);

  assert.equal(isRoleAllowedForPath('BUYER', '/settings'), true);
  assert.equal(isRoleAllowedForPath('PRODUCER', '/settings'), true);
});

test('Logistics state machine enforces sequential steps and carrier tracking requirements', () => {
  assert.equal(canTransitionOrderStatus('CONFIRMED', 'PREPARING'), true);
  assert.equal(canTransitionOrderStatus('PREPARING', 'IN_TRANSIT'), true);
  assert.equal(canTransitionOrderStatus('IN_TRANSIT', 'DELIVERED'), true);
  assert.equal(canTransitionOrderStatus('CONFIRMED', 'DELIVERED'), false);
  assert.equal(canTransitionOrderStatus('PENDING_PAYMENT', 'PREPARING'), false);

  const missingGuide = validateLogisticsTransitionPayload({
    from: 'PREPARING',
    to: 'IN_TRANSIT',
    logisticsMethod: 'EXTERNAL_CARRIER',
    carrierName: 'Servientrega',
    trackingNumber: '',
  });
  assert.equal(missingGuide.ok, false);

  const validCarrier = validateLogisticsTransitionPayload({
    from: 'PREPARING',
    to: 'IN_TRANSIT',
    logisticsMethod: 'EXTERNAL_CARRIER',
    carrierName: 'Servientrega',
    trackingNumber: 'SV-99281726',
  });
  assert.equal(validCarrier.ok, true);

  const validLocal = validateLogisticsTransitionPayload({
    from: 'PREPARING',
    to: 'IN_TRANSIT',
    logisticsMethod: 'LOCAL_DELIVERY',
  });
  assert.equal(validLocal.ok, true);
});

test('Order financial & escrow breakdown computes exact COP amounts', () => {
  const result = calculateOrderFinancials(
    [
      { unitPriceCop: 45000, quantity: 2 },
      { unitPriceCop: 10000, quantity: 1 },
    ],
    12000,
  );
  assert.equal(result.subtotalCop, 100000);
  assert.equal(result.shippingFeeCop, 12000);
  assert.equal(result.platformFeeCop, 4000);
  assert.equal(result.totalCop, 112000);
  assert.equal(result.netProducerAmountCop, 108000);
});

test('OTP 2FA validation enforces 6-digit match, 5-minute TTL, and max 5 attempts', () => {
  const salt = 'test-salt';
  const code = generateSixDigitOtp();
  assert.match(code, /^\d{6}$/);
  const storedHash = hashSecretValue(code, salt);
  const now = new Date('2026-11-23T12:00:00Z');
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);

  assert.deepEqual(
    evaluateOtpAttempt({
      storedHash,
      candidateCode: code,
      salt,
      attempts: 0,
      expiresAt,
      consumedAt: null,
      now,
    }),
    { ok: true },
  );

  assert.deepEqual(
    evaluateOtpAttempt({
      storedHash,
      candidateCode: '000000' === code ? '111111' : '000000',
      salt,
      attempts: 2,
      expiresAt,
      consumedAt: null,
      now,
    }),
    { ok: false, reason: 'INVALID_CODE' },
  );

  assert.deepEqual(
    evaluateOtpAttempt({
      storedHash,
      candidateCode: code,
      salt,
      attempts: 5,
      expiresAt,
      consumedAt: null,
      now,
    }),
    { ok: false, reason: 'MAX_ATTEMPTS' },
  );

  assert.deepEqual(
    evaluateOtpAttempt({
      storedHash,
      candidateCode: code,
      salt,
      attempts: 0,
      expiresAt,
      consumedAt: null,
      now: new Date(expiresAt.getTime() + 1000),
    }),
    { ok: false, reason: 'EXPIRED' },
  );
});

test('MIME + magic-byte validator accepts real PNG/JPEG/WebP and rejects spoofed files', () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const validPng = validateImageBuffer(pngHeader, 'image/png');
  assert.equal(validPng.ok, true);

  const spoofedHtml = Buffer.from('<script>alert(1)</script>');
  const rejected = validateImageBuffer(spoofedHtml, 'image/png');
  assert.equal(rejected.ok, false);

  const mismatchedMime = validateImageBuffer(pngHeader, 'image/jpeg');
  assert.equal(mismatchedMime.ok, false);
});

test('Wompi PSE webhook signature verification validates SHA-256 checksums', () => {
  const secret = 'test_events_secret_123';
  const timestamp = 1732382000;
  const data = {
    transaction: {
      id: 'tx_123',
      status: 'APPROVED',
      amount_in_cents: 11200000,
    },
  };
  const properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const checksum = crypto
    .createHash('sha256')
    .update(`tx_123APPROVED11200000${timestamp}${secret}`)
    .digest('hex');

  assert.equal(
    verifyWompiEventSignature({ data, timestamp, signature: { properties, checksum } }, secret),
    true,
  );
  assert.equal(
    verifyWompiEventSignature(
      { data, timestamp, signature: { properties, checksum: 'deadbeef' } },
      secret,
    ),
    false,
  );
});
