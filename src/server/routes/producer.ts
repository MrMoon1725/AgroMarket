import { Router } from 'express';
import { and, desc, eq, inArray, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  escrowLedger,
  orderItems,
  orders,
  producerProfiles,
  products,
  users,
} from '../../db/schema.ts';
import {
  AGRICULTURAL_CATEGORIES,
  validateLogisticsTransitionPayload,
} from '../../domain/rules.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../security.ts';

export const producerRouter = Router();

// Strict RBAC barrier: BUYER receives HTTP 403 on EVERY producer route
producerRouter.use(requireAuth, requireRole('PRODUCER'));

const productPayloadSchema = z
  .object({
    title: z.string().trim().min(3, 'Ingresa un nombre claro para el lote.').max(140),
    category: z
      .string()
      .trim()
      .refine((v) => (AGRICULTURAL_CATEGORIES as readonly string[]).includes(v), 'Categoría inválida.'),
    description: z.string().trim().min(10, 'Describe variedad, calidad o proceso de cosecha.').max(1200),
    unitLabel: z.string().trim().min(2, 'Indica la unidad de venta.').max(50),
    priceCop: z.number().int().min(500, 'El precio mínimo es $500 COP.').max(500_000_000),
    stockQuantity: z.number().int().min(0, 'El inventario no puede ser negativo.').max(1_000_000),
    harvestDate: z.string().trim().max(30).nullable().optional(),
    imageUrls: z
      .array(
        z
          .string()
          .trim()
          .refine(
            (u) => u.startsWith('/uploads/') || u.startsWith('https://') || u.startsWith('http://'),
            'URL de imagen inválida.',
          ),
      )
      .max(4)
      .optional(),
    supportsLocalDelivery: z.boolean(),
    supportsExternalCarrier: z.boolean(),
    supportsPickupPoint: z.boolean(),
    pickupPointSummary: z.string().trim().max(240).nullable().optional(),
    localDeliveryFeeCop: z.number().int().min(0).max(5_000_000).default(0),
    carrierFeeCop: z.number().int().min(0).max(5_000_000).default(0),
    status: z.enum(['ACTIVE', 'PAUSED', 'OUT_OF_STOCK']).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.supportsLocalDelivery && !data.supportsExternalCarrier && !data.supportsPickupPoint) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['supportsLocalDelivery'],
        message: 'Habilita al menos una modalidad logística (propio, transportadora o recogida).',
      });
    }
    if (data.supportsPickupPoint && (!data.pickupPointSummary || data.pickupPointSummary.length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pickupPointSummary'],
        message: 'Describe el punto acordado público de recogida (sin revelar domicilio privado).',
      });
    }
  });

const orderStatusPatchSchema = z.object({
  status: z.enum(['PREPARING', 'IN_TRANSIT', 'DELIVERED']),
  carrierName: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  pickupInstructions: z.string().trim().max(300).optional(),
});

// 1. Operational Dashboard (Real PostgreSQL figures — $0 on new accounts)
producerRouter.get('/overview', async (req: AuthenticatedRequest, res) => {
  try {
    const producerId = req.auth!.userId;

    const [allOrders, ledgerRows, lowStockProducts, allProducts] = await Promise.all([
      db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          logisticsMethod: orders.logisticsMethod,
          totalCop: orders.totalCop,
          createdAt: orders.createdAt,
          confirmedAt: orders.confirmedAt,
        })
        .from(orders)
        .where(eq(orders.producerId, producerId))
        .orderBy(desc(orders.createdAt)),
      db.select().from(escrowLedger).where(eq(escrowLedger.producerId, producerId)),
      db
        .select({
          id: products.id,
          title: products.title,
          unitLabel: products.unitLabel,
          stockQuantity: products.stockQuantity,
          status: products.status,
        })
        .from(products)
        .where(and(eq(products.producerId, producerId), lte(products.stockQuantity, 5)))
        .orderBy(products.stockQuantity)
        .limit(8),
      db
        .select({ id: products.id, status: products.status })
        .from(products)
        .where(eq(products.producerId, producerId)),
    ]);

    const confirmedSalesCop = allOrders
      .filter((o) => ['CONFIRMED', 'PREPARING', 'IN_TRANSIT', 'DELIVERED'].includes(o.status))
      .reduce((acc, o) => acc + o.totalCop, 0);

    const escrowHeldCop = ledgerRows
      .filter((l) => l.status === 'HELD')
      .reduce((acc, l) => acc + l.netProducerAmountCop, 0);

    const escrowReleasedCop = ledgerRows
      .filter((l) => l.status === 'RELEASED' || l.status === 'PAID_OUT')
      .reduce((acc, l) => acc + l.netProducerAmountCop, 0);

    const pendingDispatchOrders = allOrders.filter(
      (o) => o.status === 'CONFIRMED' || o.status === 'PREPARING',
    );

    res.json({
      metrics: {
        confirmedSalesCop,
        escrowHeldCop,
        escrowReleasedCop,
        pendingDispatchesCount: pendingDispatchOrders.length,
        activeProductsCount: allProducts.filter((p) => p.status === 'ACTIVE').length,
        totalProductsCount: allProducts.length,
      },
      pendingOrders: pendingDispatchOrders.slice(0, 6),
      lowStockProducts,
    });
  } catch (error) {
    console.error('GET /producer/overview error:', error);
    res.status(500).json({ error: 'No fue posible cargar el resumen operativo.' });
  }
});

// 2. Inventory / Product Lots CRUD (Anti-IDOR enforced)
producerRouter.get('/products', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(products)
      .where(eq(products.producerId, req.auth!.userId))
      .orderBy(desc(products.updatedAt));
    res.json({ products: rows });
  } catch (error) {
    console.error('GET /producer/products error:', error);
    res.status(500).json({ error: 'No fue posible cargar tus lotes.' });
  }
});

producerRouter.post('/products', async (req: AuthenticatedRequest, res) => {
  const parsed = productPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos del lote inválidos.' });
    return;
  }

  const d = parsed.data;
  try {
    const computedStatus =
      d.stockQuantity === 0 ? 'OUT_OF_STOCK' : d.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE';

    const [created] = await db
      .insert(products)
      .values({
        producerId: req.auth!.userId,
        title: d.title,
        category: d.category,
        description: d.description,
        unitLabel: d.unitLabel,
        priceCop: d.priceCop,
        stockQuantity: d.stockQuantity,
        harvestDate: d.harvestDate || null,
        imageUrls: d.imageUrls ?? [],
        supportsLocalDelivery: d.supportsLocalDelivery,
        supportsExternalCarrier: d.supportsExternalCarrier,
        supportsPickupPoint: d.supportsPickupPoint,
        pickupPointSummary: d.supportsPickupPoint ? d.pickupPointSummary || null : null,
        localDeliveryFeeCop: d.supportsLocalDelivery ? d.localDeliveryFeeCop : 0,
        carrierFeeCop: d.supportsExternalCarrier ? d.carrierFeeCop : 0,
        status: computedStatus,
      })
      .returning();

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('POST /producer/products error:', error);
    res.status(500).json({ error: 'No fue posible publicar el lote.' });
  }
});

producerRouter.patch('/products/:id', async (req: AuthenticatedRequest, res) => {
  const productId = req.params.id;
  if (!z.string().uuid().safeParse(productId).success) {
    res.status(400).json({ error: 'Identificador de lote inválido.' });
    return;
  }

  const parsed = productPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
    return;
  }

  const d = parsed.data;
  try {
    const computedStatus =
      d.stockQuantity === 0 ? 'OUT_OF_STOCK' : d.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE';

    const [updated] = await db
      .update(products)
      .set({
        title: d.title,
        category: d.category,
        description: d.description,
        unitLabel: d.unitLabel,
        priceCop: d.priceCop,
        stockQuantity: d.stockQuantity,
        harvestDate: d.harvestDate || null,
        imageUrls: d.imageUrls ?? [],
        supportsLocalDelivery: d.supportsLocalDelivery,
        supportsExternalCarrier: d.supportsExternalCarrier,
        supportsPickupPoint: d.supportsPickupPoint,
        pickupPointSummary: d.supportsPickupPoint ? d.pickupPointSummary || null : null,
        localDeliveryFeeCop: d.supportsLocalDelivery ? d.localDeliveryFeeCop : 0,
        carrierFeeCop: d.supportsExternalCarrier ? d.carrierFeeCop : 0,
        status: computedStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, productId), eq(products.producerId, req.auth!.userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Lote no encontrado.' });
      return;
    }
    res.json({ product: updated });
  } catch (error) {
    console.error('PATCH /producer/products/:id error:', error);
    res.status(500).json({ error: 'No fue posible actualizar el lote.' });
  }
});

producerRouter.delete('/products/:id', async (req: AuthenticatedRequest, res) => {
  const productId = req.params.id;
  if (!z.string().uuid().safeParse(productId).success) {
    res.status(400).json({ error: 'Identificador de lote inválido.' });
    return;
  }
  try {
    const [referencedItem] = await db
      .select({ id: orderItems.id })
      .from(orderItems)
      .where(eq(orderItems.productId, productId))
      .limit(1);

    if (referencedItem) {
      res.status(409).json({
        error: 'Este lote ya tiene pedidos asociados; puedes pausarlo en lugar de eliminarlo.',
      });
      return;
    }

    const deleted = await db
      .delete(products)
      .where(and(eq(products.id, productId), eq(products.producerId, req.auth!.userId)))
      .returning({ id: products.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Lote no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /producer/products/:id error:', error);
    res.status(500).json({
      error: 'No fue posible eliminar el lote.',
    });
  }
});

// 3. Producer Dispatch & Order Fulfillment (Anti-IDOR + Strict Logistics State Machine)
producerRouter.get('/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select({
        order: orders,
        buyerName: users.fullName,
        escrowStatus: escrowLedger.status,
        netProducerAmountCop: escrowLedger.netProducerAmountCop,
      })
      .from(orders)
      .innerJoin(users, eq(orders.buyerId, users.id))
      .leftJoin(escrowLedger, eq(orders.id, escrowLedger.orderId))
      .where(eq(orders.producerId, req.auth!.userId))
      .orderBy(desc(orders.createdAt));

    const orderIds = rows.map((r) => r.order.id);
    const items =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const itemsByOrder = new Map<string, typeof items>();
    for (const item of items) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    res.json({
      orders: rows.map((r) => ({
        ...r.order,
        // Mask buyer delivery details until PSE payment is confirmed
        deliveryAddressSnapshot:
          r.order.status === 'PENDING_PAYMENT' ? null : r.order.deliveryAddressSnapshot,
        buyerName: r.buyerName,
        escrowStatus: r.escrowStatus,
        netProducerAmountCop: r.netProducerAmountCop,
        items: itemsByOrder.get(r.order.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('GET /producer/orders error:', error);
    res.status(500).json({ error: 'No fue posible cargar tus despachos.' });
  }
});

producerRouter.patch('/orders/:id/status', async (req: AuthenticatedRequest, res) => {
  const orderId = req.params.id;
  if (!z.string().uuid().safeParse(orderId).success) {
    res.status(400).json({ error: 'Pedido inválido.' });
    return;
  }

  const parsed = orderStatusPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Estado inválido.' });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [orderRow] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.producerId, req.auth!.userId)))
        .limit(1);

      if (!orderRow) return { status: 404, error: 'Pedido no encontrado.' };

      const validation = validateLogisticsTransitionPayload({
        from: orderRow.status,
        to: parsed.data.status,
        logisticsMethod: orderRow.logisticsMethod,
        carrierName: parsed.data.carrierName ?? orderRow.carrierName,
        trackingNumber: parsed.data.trackingNumber ?? orderRow.trackingNumber,
      });

      if (!validation.ok) {
        return { status: 400, error: validation.error };
      }

      const now = new Date();
      const updates: Partial<typeof orders.$inferInsert> = {
        status: parsed.data.status,
      };
      if (parsed.data.carrierName !== undefined) updates.carrierName = parsed.data.carrierName;
      if (parsed.data.trackingNumber !== undefined) updates.trackingNumber = parsed.data.trackingNumber;
      if (parsed.data.pickupInstructions !== undefined) {
        updates.pickupInstructions = parsed.data.pickupInstructions;
      }
      if (parsed.data.status === 'IN_TRANSIT') updates.shippedAt = now;
      if (parsed.data.status === 'DELIVERED') updates.deliveredAt = now;

      await tx.update(orders).set(updates).where(eq(orders.id, orderId));

      if (parsed.data.status === 'DELIVERED') {
        await tx
          .update(escrowLedger)
          .set({ status: 'RELEASED', releasedAt: now })
          .where(and(eq(escrowLedger.orderId, orderId), eq(escrowLedger.status, 'HELD')));
      }

      return { status: 200, ok: true };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({ ok: true, status: parsed.data.status });
  } catch (error) {
    console.error('PATCH /producer/orders/:id/status error:', error);
    res.status(500).json({ error: 'No fue posible actualizar el estado del despacho.' });
  }
});

// 4. Sales & Escrow Settlements Ledger
producerRouter.get('/settlements', async (req: AuthenticatedRequest, res) => {
  try {
    const producerId = req.auth!.userId;
    const [ledgerRows, [profile]] = await Promise.all([
      db
        .select({
          id: escrowLedger.id,
          orderId: escrowLedger.orderId,
          orderNumber: orders.orderNumber,
          orderStatus: orders.status,
          grossAmountCop: escrowLedger.grossAmountCop,
          platformFeeCop: escrowLedger.platformFeeCop,
          netProducerAmountCop: escrowLedger.netProducerAmountCop,
          status: escrowLedger.status,
          heldAt: escrowLedger.heldAt,
          releasedAt: escrowLedger.releasedAt,
          paidOutAt: escrowLedger.paidOutAt,
        })
        .from(escrowLedger)
        .innerJoin(orders, eq(escrowLedger.orderId, orders.id))
        .where(eq(escrowLedger.producerId, producerId))
        .orderBy(desc(escrowLedger.heldAt)),
      db
        .select({
          payoutBankName: producerProfiles.payoutBankName,
          payoutAccountType: producerProfiles.payoutAccountType,
          payoutAccountLast4: producerProfiles.payoutAccountLast4,
          payoutHolderDocument: producerProfiles.payoutHolderDocument,
        })
        .from(producerProfiles)
        .where(eq(producerProfiles.userId, producerId))
        .limit(1),
    ]);

    const summary = {
      heldCop: ledgerRows
        .filter((r) => r.status === 'HELD')
        .reduce((acc, r) => acc + r.netProducerAmountCop, 0),
      releasedCop: ledgerRows
        .filter((r) => r.status === 'RELEASED')
        .reduce((acc, r) => acc + r.netProducerAmountCop, 0),
      paidOutCop: ledgerRows
        .filter((r) => r.status === 'PAID_OUT')
        .reduce((acc, r) => acc + r.netProducerAmountCop, 0),
    };

    res.json({
      summary,
      payoutAccount: profile ?? null,
      ledger: ledgerRows,
    });
  } catch (error) {
    console.error('GET /producer/settlements error:', error);
    res.status(500).json({ error: 'No fue posible cargar tus liquidaciones.' });
  }
});
