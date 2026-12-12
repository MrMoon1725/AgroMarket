import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['BUYER', 'PRODUCER']);
export const themePreferenceEnum = pgEnum('theme_preference', ['light', 'dark', 'system']);
export const otpPurposeEnum = pgEnum('otp_purpose', ['LOGIN_2FA', 'ENABLE_2FA', 'DISABLE_2FA']);
export const productStatusEnum = pgEnum('product_status', ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK']);
export const logisticsMethodEnum = pgEnum('logistics_method', [
  'LOCAL_DELIVERY',
  'EXTERNAL_CARRIER',
  'PICKUP_POINT',
]);
export const orderStatusEnum = pgEnum('order_status', [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PREPARING',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
]);
export const pseStatusEnum = pgEnum('pse_status', [
  'INITIATED',
  'PENDING',
  'APPROVED',
  'DECLINED',
  'VOIDED',
  'ERROR',
]);
export const escrowStatusEnum = pgEnum('escrow_status', [
  'HELD',
  'RELEASED',
  'PAID_OUT',
  'REFUNDED',
]);

export interface DeliveryAddressSnapshot {
  label: string;
  recipientName: string;
  recipientPhone: string;
  department: string;
  municipality: string;
  formattedAddress: string;
  referenceNotes: string;
  latitude: number;
  longitude: number;
}

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: userRoleEnum('role').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().default(''),
  avatarUrl: text('avatar_url'),
  themePreference: themePreferenceEnum('theme_preference').notNull().default('system'),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Producer privacy enforced at schema level: only Department and Municipality are stored.
export const producerProfiles = pgTable('producer_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  farmOrBrandName: text('farm_or_brand_name').notNull(),
  department: text('department').notNull(),
  municipality: text('municipality').notNull(),
  bio: text('bio').notNull().default(''),
  pickupNotes: text('pickup_notes').notNull().default(''),
  payoutBankName: text('payout_bank_name'),
  payoutAccountType: text('payout_account_type'),
  payoutAccountEncrypted: text('payout_account_encrypted'),
  payoutAccountLast4: text('payout_account_last4'),
  payoutHolderDocument: text('payout_holder_document'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  userAgent: text('user_agent'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailOtpCodes = pgTable('email_otp_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  purpose: otpPurposeEnum('purpose').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const buyerAddresses = pgTable('buyer_addresses', {
  id: uuid('id').defaultRandom().primaryKey(),
  buyerId: uuid('buyer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  recipientName: text('recipient_name').notNull(),
  recipientPhone: text('recipient_phone').notNull(),
  department: text('department').notNull(),
  municipality: text('municipality').notNull(),
  formattedAddress: text('formatted_address').notNull(),
  referenceNotes: text('reference_notes').notNull(),
  latitude: numeric('latitude', { precision: 9, scale: 6 }).notNull(),
  longitude: numeric('longitude', { precision: 9, scale: 6 }).notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  producerId: uuid('producer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  unitLabel: text('unit_label').notNull(),
  priceCop: bigint('price_cop', { mode: 'number' }).notNull(),
  stockQuantity: integer('stock_quantity').notNull(),
  harvestDate: text('harvest_date'),
  imageUrls: jsonb('image_urls').$type<string[]>().notNull().default([]),
  supportsLocalDelivery: boolean('supports_local_delivery').notNull().default(false),
  supportsExternalCarrier: boolean('supports_external_carrier').notNull().default(false),
  supportsPickupPoint: boolean('supports_pickup_point').notNull().default(false),
  pickupPointSummary: text('pickup_point_summary'),
  localDeliveryFeeCop: bigint('local_delivery_fee_cop', { mode: 'number' }).notNull().default(0),
  carrierFeeCop: bigint('carrier_fee_cop', { mode: 'number' }).notNull().default(0),
  status: productStatusEnum('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('cart_items_buyer_product_uq').on(table.buyerId, table.productId)],
);

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  buyerId: uuid('buyer_id')
    .notNull()
    .references(() => users.id),
  producerId: uuid('producer_id')
    .notNull()
    .references(() => users.id),
  deliveryAddressSnapshot: jsonb('delivery_address_snapshot')
    .$type<DeliveryAddressSnapshot>()
    .notNull(),
  logisticsMethod: logisticsMethodEnum('logistics_method').notNull(),
  status: orderStatusEnum('status').notNull().default('PENDING_PAYMENT'),
  carrierName: text('carrier_name'),
  trackingNumber: text('tracking_number'),
  pickupInstructions: text('pickup_instructions'),
  subtotalCop: bigint('subtotal_cop', { mode: 'number' }).notNull(),
  shippingFeeCop: bigint('shipping_fee_cop', { mode: 'number' }).notNull(),
  platformFeeCop: bigint('platform_fee_cop', { mode: 'number' }).notNull(),
  totalCop: bigint('total_cop', { mode: 'number' }).notNull(),
  confirmedAt: timestamp('confirmed_at'),
  shippedAt: timestamp('shipped_at'),
  deliveredAt: timestamp('delivered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  titleSnapshot: text('title_snapshot').notNull(),
  unitLabelSnapshot: text('unit_label_snapshot').notNull(),
  unitPriceCop: bigint('unit_price_cop', { mode: 'number' }).notNull(),
  quantity: integer('quantity').notNull(),
  lineTotalCop: bigint('line_total_cop', { mode: 'number' }).notNull(),
});

export const pseTransactions = pgTable('pse_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  providerReference: text('provider_reference').notNull().unique(),
  bankCode: text('bank_code').notNull(),
  bankName: text('bank_name').notNull(),
  payerPersonType: text('payer_person_type').notNull(),
  payerDocumentType: text('payer_document_type').notNull(),
  payerDocumentNumber: text('payer_document_number').notNull(),
  amountCop: bigint('amount_cop', { mode: 'number' }).notNull(),
  status: pseStatusEnum('status').notNull().default('INITIATED'),
  paymentUrl: text('payment_url'),
  webhookEventId: text('webhook_event_id').unique(),
  webhookSignatureVerified: boolean('webhook_signature_verified').notNull().default(false),
  rawPayloadHash: text('raw_payload_hash'),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const escrowLedger = pgTable('escrow_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .unique()
    .references(() => orders.id, { onDelete: 'cascade' }),
  producerId: uuid('producer_id')
    .notNull()
    .references(() => users.id),
  grossAmountCop: bigint('gross_amount_cop', { mode: 'number' }).notNull(),
  platformFeeCop: bigint('platform_fee_cop', { mode: 'number' }).notNull(),
  netProducerAmountCop: bigint('net_producer_amount_cop', { mode: 'number' }).notNull(),
  status: escrowStatusEnum('status').notNull().default('HELD'),
  heldAt: timestamp('held_at').defaultNow().notNull(),
  releasedAt: timestamp('released_at'),
  paidOutAt: timestamp('paid_out_at'),
});

export const orderReviews = pgTable('order_reviews', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .unique()
    .references(() => orders.id, { onDelete: 'cascade' }),
  buyerId: uuid('buyer_id')
    .notNull()
    .references(() => users.id),
  producerId: uuid('producer_id')
    .notNull()
    .references(() => users.id),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  producerProfile: one(producerProfiles, {
    fields: [users.id],
    references: [producerProfiles.userId],
  }),
  addresses: many(buyerAddresses),
  products: many(products),
  cartItems: many(cartItems),
}));

export const producerProfilesRelations = relations(producerProfiles, ({ one }) => ({
  user: one(users, {
    fields: [producerProfiles.userId],
    references: [users.id],
  }),
}));

export const productsRelations = relations(products, ({ one }) => ({
  producer: one(users, {
    fields: [products.producerId],
    references: [users.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  buyer: one(users, {
    fields: [orders.buyerId],
    references: [users.id],
  }),
  producer: one(users, {
    fields: [orders.producerId],
    references: [users.id],
  }),
  items: many(orderItems),
  escrow: one(escrowLedger, {
    fields: [orders.id],
    references: [escrowLedger.orderId],
  }),
  review: one(orderReviews, {
    fields: [orders.id],
    references: [orderReviews.orderId],
  }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));
