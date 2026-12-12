import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  buyerAddresses,
  cartItems,
  escrowLedger,
  orderItems,
  orderReviews,
  orders,
  producerProfiles,
  products,
  pseTransactions,
  users,
} from '../../db/schema.ts';
import { COLOMBIA_DEPARTMENTS, calculateOrderFinancials } from '../../domain/rules.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../security.ts';
import {
  createWompiPseTransaction,
  getPseFinancialInstitutions,
  isWompiConfigured,
} from '../services/pse.ts';

export const buyerRouter = Router();

// Strict RBAC barrier: PRODUCER receives HTTP 403 on EVERY buyer route
buyerRouter.use(requireAuth, requireRole('BUYER'));

const addressSchema = z.object({
  label: z.string().trim().min(2, 'Asigna un nombre corto (ej. Casa, Restaurante).').max(60),
  recipientName: z.string().trim().min(2, 'Indica quién recibe el pedido.').max(120),
  recipientPhone: z.string().trim().min(7, 'Ingresa un teléfono de entrega.').max(30),
  department: z
    .string()
    .trim()
    .refine((v) => (COLOMBIA_DEPARTMENTS as readonly string[]).includes(v), 'Selecciona departamento.'),
  municipality: z.string().trim().min(2, 'Indica ciudad o municipio.').max(120),
  formattedAddress: z.string().trim().min(4, 'Ingresa la dirección o punto ubicado en el mapa.').max(250),
  referenceNotes: z.string().trim().min(4, 'Agrega referencias de llegada para el repartidor.').max(300),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
});

const cartMutateSchema = z.object({
  productId: z.string().uuid('Lote inválido.'),
  quantity: z.number().int().min(1, 'La cantidad mínima es 1.').max(10000),
});

const checkoutSchema = z.object({
  addressId: z.string().uuid('Selecciona una dirección de entrega guardada.'),
  logisticsByProducer: z.record(
    z.string().uuid(),
    z.enum(['LOCAL_DELIVERY', 'EXTERNAL_CARRIER', 'PICKUP_POINT']),
  ),
  pse: z.object({
    bankCode: z.string().trim().min(2, 'Selecciona tu banco PSE.'),
    bankName: z.string().trim().min(2),
    payerPersonType: z.enum(['NATURAL', 'JURIDICA']),
    payerDocumentType: z.enum(['CC', 'CE', 'NIT']),
    payerDocumentNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{5,15}$/, 'Ingresa un número de documento válido.'),
  }),
});

const reviewSchema = z.object({
  orderId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(4, 'Escribe un breve comentario sobre la cosecha y entrega.').max(600),
});

// 1. Marketplace Catalog (Exposes ONLY Producer Department & Municipality — NEVER exact address)
buyerRouter.get('/catalog', async (req, res) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';

    const rows = await db
      .select({
        id: products.id,
        producerId: products.producerId,
        title: products.title,
        category: products.category,
        description: products.description,
        unitLabel: products.unitLabel,
        priceCop: products.priceCop,
        stockQuantity: products.stockQuantity,
        harvestDate: products.harvestDate,
        imageUrls: products.imageUrls,
        supportsLocalDelivery: products.supportsLocalDelivery,
        supportsExternalCarrier: products.supportsExternalCarrier,
        supportsPickupPoint: products.supportsPickupPoint,
        pickupPointSummary: products.pickupPointSummary,
        localDeliveryFeeCop: products.localDeliveryFeeCop,
        carrierFeeCop: products.carrierFeeCop,
        createdAt: products.createdAt,
        producerFarmName: producerProfiles.farmOrBrandName,
        producerDepartment: producerProfiles.department,
        producerMunicipality: producerProfiles.municipality,
      })
      .from(products)
      .innerJoin(producerProfiles, eq(products.producerId, producerProfiles.userId))
      .where(and(eq(products.status, 'ACTIVE'), gt(products.stockQuantity, 0)))
      .orderBy(desc(products.createdAt));

    const ratings = await db
      .select({
        producerId: orderReviews.producerId,
        avgRating: sql<number>`avg(${orderReviews.rating})::float`,
        reviewCount: sql<number>`count(*)::int`,
      })
      .from(orderReviews)
      .groupBy(orderReviews.producerId);

    const ratingMap = new Map(ratings.map((r) => [r.producerId, r]));

    const filtered = rows
      .filter((row) => {
        if (category && row.category !== category) return false;
        if (department && row.producerDepartment !== department) return false;
        if (search) {
          const haystack = `${row.title} ${row.category} ${row.producerFarmName} ${row.producerMunicipality} ${row.producerDepartment}`.toLowerCase();
          if (!haystack.includes(search)) return false;
        }
        return true;
      })
      .map((row) => {
        const stats = ratingMap.get(row.producerId);
        return {
          ...row,
          producerRatingAvg: stats ? Number(stats.avgRating.toFixed(1)) : null,
          producerReviewCount: stats ? stats.reviewCount : 0,
        };
      });

    res.json({ products: filtered });
  } catch (error) {
    console.error('GET /buyer/catalog error:', error);
    res.status(500).json({ error: 'No fue posible cargar el mercado agrícola.' });
  }
});

buyerRouter.get('/catalog/:id', async (req, res) => {
  const productId = req.params.id;
  if (!z.string().uuid().safeParse(productId).success) {
    res.status(400).json({ error: 'Identificador de lote inválido.' });
    return;
  }

  try {
    const [row] = await db
      .select({
        id: products.id,
        producerId: products.producerId,
        title: products.title,
        category: products.category,
        description: products.description,
        unitLabel: products.unitLabel,
        priceCop: products.priceCop,
        stockQuantity: products.stockQuantity,
        harvestDate: products.harvestDate,
        imageUrls: products.imageUrls,
        supportsLocalDelivery: products.supportsLocalDelivery,
        supportsExternalCarrier: products.supportsExternalCarrier,
        supportsPickupPoint: products.supportsPickupPoint,
        pickupPointSummary: products.pickupPointSummary,
        localDeliveryFeeCop: products.localDeliveryFeeCop,
        carrierFeeCop: products.carrierFeeCop,
        status: products.status,
        producerFarmName: producerProfiles.farmOrBrandName,
        producerDepartment: producerProfiles.department,
        producerMunicipality: producerProfiles.municipality,
        producerBio: producerProfiles.bio,
      })
      .from(products)
      .innerJoin(producerProfiles, eq(products.producerId, producerProfiles.userId))
      .where(eq(products.id, productId))
      .limit(1);

    if (!row || row.status !== 'ACTIVE') {
      res.status(404).json({ error: 'Lote agrícola no disponible.' });
      return;
    }

    const recentReviews = await db
      .select({
        id: orderReviews.id,
        rating: orderReviews.rating,
        comment: orderReviews.comment,
        createdAt: orderReviews.createdAt,
        buyerName: users.fullName,
      })
      .from(orderReviews)
      .innerJoin(users, eq(orderReviews.buyerId, users.id))
      .where(eq(orderReviews.producerId, row.producerId))
      .orderBy(desc(orderReviews.createdAt))
      .limit(5);

    res.json({ product: row, reviews: recentReviews });
  } catch (error) {
    console.error('GET /buyer/catalog/:id error:', error);
    res.status(500).json({ error: 'Error al consultar el detalle del lote.' });
  }
});

// 2. Cart Management (Grouped by Producer)
buyerRouter.get('/cart', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select({
        cartItemId: cartItems.id,
        quantity: cartItems.quantity,
        productId: products.id,
        producerId: products.producerId,
        title: products.title,
        unitLabel: products.unitLabel,
        priceCop: products.priceCop,
        stockQuantity: products.stockQuantity,
        status: products.status,
        imageUrls: products.imageUrls,
        supportsLocalDelivery: products.supportsLocalDelivery,
        supportsExternalCarrier: products.supportsExternalCarrier,
        supportsPickupPoint: products.supportsPickupPoint,
        pickupPointSummary: products.pickupPointSummary,
        localDeliveryFeeCop: products.localDeliveryFeeCop,
        carrierFeeCop: products.carrierFeeCop,
        producerFarmName: producerProfiles.farmOrBrandName,
        producerDepartment: producerProfiles.department,
        producerMunicipality: producerProfiles.municipality,
      })
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .innerJoin(producerProfiles, eq(products.producerId, producerProfiles.userId))
      .where(eq(cartItems.buyerId, req.auth!.userId));

    res.json({ items: rows });
  } catch (error) {
    console.error('GET /buyer/cart error:', error);
    res.status(500).json({ error: 'No fue posible cargar tu carrito.' });
  }
});

buyerRouter.post('/cart', async (req: AuthenticatedRequest, res) => {
  const parsed = cartMutateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Solicitud inválida.' });
    return;
  }

  try {
    const [prod] = await db
      .select({
        id: products.id,
        stockQuantity: products.stockQuantity,
        status: products.status,
      })
      .from(products)
      .where(eq(products.id, parsed.data.productId))
      .limit(1);

    if (!prod || prod.status !== 'ACTIVE' || prod.stockQuantity <= 0) {
      res.status(404).json({ error: 'Este lote ya no está disponible.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(cartItems)
      .where(
        and(eq(cartItems.buyerId, req.auth!.userId), eq(cartItems.productId, parsed.data.productId)),
      )
      .limit(1);

    const desiredQty = (existing?.quantity ?? 0) + parsed.data.quantity;
    if (desiredQty > prod.stockQuantity) {
      res.status(409).json({
        error: `Solo hay ${prod.stockQuantity} unidad(es) disponibles en inventario.`,
      });
      return;
    }

    await db
      .insert(cartItems)
      .values({
        buyerId: req.auth!.userId,
        productId: parsed.data.productId,
        quantity: desiredQty,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [cartItems.buyerId, cartItems.productId],
        set: { quantity: desiredQty, updatedAt: new Date() },
      });

    res.status(201).json({ ok: true, quantity: desiredQty });
  } catch (error) {
    console.error('POST /buyer/cart error:', error);
    res.status(500).json({ error: 'No fue posible agregar el lote al carrito.' });
  }
});

buyerRouter.patch('/cart/:productId', async (req: AuthenticatedRequest, res) => {
  const productId = req.params.productId;
  const qtySchema = z.object({ quantity: z.number().int().min(1).max(10000) });
  const parsed = qtySchema.safeParse(req.body);
  if (!z.string().uuid().safeParse(productId).success || !parsed.success) {
    res.status(400).json({ error: 'Cantidad inválida.' });
    return;
  }

  try {
    const [prod] = await db
      .select({ stockQuantity: products.stockQuantity, status: products.status })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!prod || prod.status !== 'ACTIVE' || parsed.data.quantity > prod.stockQuantity) {
      res.status(409).json({
        error: `Inventario máximo disponible: ${prod?.stockQuantity ?? 0} unidad(es).`,
      });
      return;
    }

    await db
      .update(cartItems)
      .set({ quantity: parsed.data.quantity, updatedAt: new Date() })
      .where(and(eq(cartItems.buyerId, req.auth!.userId), eq(cartItems.productId, productId)));

    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /buyer/cart error:', error);
    res.status(500).json({ error: 'No fue posible actualizar la cantidad.' });
  }
});

buyerRouter.delete('/cart/:productId', async (req: AuthenticatedRequest, res) => {
  const productId = req.params.productId;
  if (!z.string().uuid().safeParse(productId).success) {
    res.status(400).json({ error: 'Producto inválido.' });
    return;
  }
  try {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.buyerId, req.auth!.userId), eq(cartItems.productId, productId)));
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /buyer/cart error:', error);
    res.status(500).json({ error: 'No fue posible quitar el lote del carrito.' });
  }
});

// 3. Buyer Map Delivery Addresses (Anti-IDOR enforced)
buyerRouter.get('/addresses', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(buyerAddresses)
      .where(eq(buyerAddresses.buyerId, req.auth!.userId))
      .orderBy(desc(buyerAddresses.isDefault), desc(buyerAddresses.createdAt));
    res.json({
      addresses: rows.map((a) => ({
        ...a,
        latitude: Number(a.latitude),
        longitude: Number(a.longitude),
      })),
    });
  } catch (error) {
    console.error('GET /buyer/addresses error:', error);
    res.status(500).json({ error: 'No fue posible cargar tus direcciones.' });
  }
});

buyerRouter.post('/addresses', async (req: AuthenticatedRequest, res) => {
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dirección inválida.' });
    return;
  }

  try {
    const created = await db.transaction(async (tx) => {
      const existingCount = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(buyerAddresses)
        .where(eq(buyerAddresses.buyerId, req.auth!.userId));

      const shouldBeDefault = Boolean(parsed.data.isDefault) || (existingCount[0]?.count ?? 0) === 0;
      if (shouldBeDefault) {
        await tx
          .update(buyerAddresses)
          .set({ isDefault: false })
          .where(eq(buyerAddresses.buyerId, req.auth!.userId));
      }

      const [inserted] = await tx
        .insert(buyerAddresses)
        .values({
          buyerId: req.auth!.userId,
          label: parsed.data.label,
          recipientName: parsed.data.recipientName,
          recipientPhone: parsed.data.recipientPhone,
          department: parsed.data.department,
          municipality: parsed.data.municipality,
          formattedAddress: parsed.data.formattedAddress,
          referenceNotes: parsed.data.referenceNotes,
          latitude: parsed.data.latitude.toFixed(6),
          longitude: parsed.data.longitude.toFixed(6),
          isDefault: shouldBeDefault,
        })
        .returning();
      return inserted;
    });

    res.status(201).json({
      address: {
        ...created,
        latitude: Number(created.latitude),
        longitude: Number(created.longitude),
      },
    });
  } catch (error) {
    console.error('POST /buyer/addresses error:', error);
    res.status(500).json({ error: 'No fue posible guardar la dirección.' });
  }
});

buyerRouter.patch('/addresses/:id', async (req: AuthenticatedRequest, res) => {
  const addressId = req.params.id;
  if (!z.string().uuid().safeParse(addressId).success) {
    res.status(400).json({ error: 'Identificador inválido.' });
    return;
  }
  const parsed = addressSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
    return;
  }

  try {
    const updated = await db.transaction(async (tx) => {
      const [owned] = await tx
        .select()
        .from(buyerAddresses)
        .where(and(eq(buyerAddresses.id, addressId), eq(buyerAddresses.buyerId, req.auth!.userId)))
        .limit(1);

      if (!owned) return null;

      if (parsed.data.isDefault) {
        await tx
          .update(buyerAddresses)
          .set({ isDefault: false })
          .where(eq(buyerAddresses.buyerId, req.auth!.userId));
      }

      const updates: Partial<typeof buyerAddresses.$inferInsert> = {};
      if (parsed.data.label !== undefined) updates.label = parsed.data.label;
      if (parsed.data.recipientName !== undefined) updates.recipientName = parsed.data.recipientName;
      if (parsed.data.recipientPhone !== undefined) updates.recipientPhone = parsed.data.recipientPhone;
      if (parsed.data.department !== undefined) updates.department = parsed.data.department;
      if (parsed.data.municipality !== undefined) updates.municipality = parsed.data.municipality;
      if (parsed.data.formattedAddress !== undefined) updates.formattedAddress = parsed.data.formattedAddress;
      if (parsed.data.referenceNotes !== undefined) updates.referenceNotes = parsed.data.referenceNotes;
      if (parsed.data.latitude !== undefined) updates.latitude = parsed.data.latitude.toFixed(6);
      if (parsed.data.longitude !== undefined) updates.longitude = parsed.data.longitude.toFixed(6);
      if (parsed.data.isDefault !== undefined) updates.isDefault = parsed.data.isDefault;

      const [row] = await tx
        .update(buyerAddresses)
        .set(updates)
        .where(and(eq(buyerAddresses.id, addressId), eq(buyerAddresses.buyerId, req.auth!.userId)))
        .returning();
      return row;
    });

    if (!updated) {
      res.status(404).json({ error: 'Dirección no encontrada.' });
      return;
    }

    res.json({
      address: {
        ...updated,
        latitude: Number(updated.latitude),
        longitude: Number(updated.longitude),
      },
    });
  } catch (error) {
    console.error('PATCH /buyer/addresses/:id error:', error);
    res.status(500).json({ error: 'No fue posible actualizar la dirección.' });
  }
});

buyerRouter.delete('/addresses/:id', async (req: AuthenticatedRequest, res) => {
  const addressId = req.params.id;
  if (!z.string().uuid().safeParse(addressId).success) {
    res.status(400).json({ error: 'Identificador inválido.' });
    return;
  }
  try {
    const deleted = await db
      .delete(buyerAddresses)
      .where(and(eq(buyerAddresses.id, addressId), eq(buyerAddresses.buyerId, req.auth!.userId)))
      .returning({ id: buyerAddresses.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Dirección no encontrada.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /buyer/addresses/:id error:', error);
    res.status(500).json({ error: 'No fue posible eliminar la dirección.' });
  }
});

// 4. PSE Banks & Checkout
buyerRouter.get('/pse/banks', async (_req, res) => {
  const result = await getPseFinancialInstitutions();
  res.json(result);
});

buyerRouter.post('/checkout/pse', async (req: AuthenticatedRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de checkout inválidos.' });
    return;
  }

  try {
    const [address] = await db
      .select()
      .from(buyerAddresses)
      .where(
        and(
          eq(buyerAddresses.id, parsed.data.addressId),
          eq(buyerAddresses.buyerId, req.auth!.userId),
        ),
      )
      .limit(1);

    if (!address) {
      res.status(404).json({ error: 'La dirección seleccionada no pertenece a tu cuenta.' });
      return;
    }

    const [buyerUser] = await db
      .select({ email: users.email, fullName: users.fullName, phone: users.phone })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    const cartRows = await db
      .select({
        cartItemId: cartItems.id,
        quantity: cartItems.quantity,
        product: products,
      })
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .where(eq(cartItems.buyerId, req.auth!.userId));

    if (cartRows.length === 0) {
      res.status(400).json({ error: 'Tu carrito está vacío.' });
      return;
    }

    // Group by producer
    const groups = new Map<string, typeof cartRows>();
    for (const row of cartRows) {
      if (row.product.status !== 'ACTIVE' || row.product.stockQuantity < row.quantity) {
        res.status(409).json({
          error: `Stock insuficiente para "${row.product.title}". Disponible: ${row.product.stockQuantity}.`,
        });
        return;
      }
      const list = groups.get(row.product.producerId) ?? [];
      list.push(row);
      groups.set(row.product.producerId, list);
    }

    const createdOrders: Array<{
      orderId: string;
      orderNumber: string;
      providerReference: string;
      totalCop: number;
      paymentUrl: string | null;
      gatewayConfigured: boolean;
    }> = [];

    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

    await db.transaction(async (tx) => {
      for (const [producerId, producerRows] of groups.entries()) {
        const method = parsed.data.logisticsByProducer[producerId];
        if (!method) {
          throw new Error('Debes elegir una modalidad logística para cada productor del carrito.');
        }

        // Verify all items in group support chosen logistics method
        for (const r of producerRows) {
          if (method === 'LOCAL_DELIVERY' && !r.product.supportsLocalDelivery) {
            throw new Error(`"${r.product.title}" no ofrece envío propio/local.`);
          }
          if (method === 'EXTERNAL_CARRIER' && !r.product.supportsExternalCarrier) {
            throw new Error(`"${r.product.title}" no ofrece envío por transportadora externa.`);
          }
          if (method === 'PICKUP_POINT' && !r.product.supportsPickupPoint) {
            throw new Error(`"${r.product.title}" no ofrece recogida en punto acordado.`);
          }
        }

        const shippingFeeCop =
          method === 'LOCAL_DELIVERY'
            ? Math.max(...producerRows.map((r) => r.product.localDeliveryFeeCop))
            : method === 'EXTERNAL_CARRIER'
              ? Math.max(...producerRows.map((r) => r.product.carrierFeeCop))
              : 0;

        const financials = calculateOrderFinancials(
          producerRows.map((r) => ({ unitPriceCop: r.product.priceCop, quantity: r.quantity })),
          shippingFeeCop,
        );

        const orderNumber = `SD-${Date.now().toString(36).toUpperCase()}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;
        const providerReference = `PSE-${orderNumber}`;

        const pickupInstructions =
          method === 'PICKUP_POINT'
            ? producerRows.find((r) => r.product.pickupPointSummary)?.product.pickupPointSummary ||
              'Punto acordado en cabecera municipal.'
            : null;

        const [orderRow] = await tx
          .insert(orders)
          .values({
            orderNumber,
            buyerId: req.auth!.userId,
            producerId,
            deliveryAddressSnapshot: {
              label: address.label,
              recipientName: address.recipientName,
              recipientPhone: address.recipientPhone,
              department: address.department,
              municipality: address.municipality,
              formattedAddress: address.formattedAddress,
              referenceNotes: address.referenceNotes,
              latitude: Number(address.latitude),
              longitude: Number(address.longitude),
            },
            logisticsMethod: method,
            status: 'PENDING_PAYMENT',
            pickupInstructions,
            subtotalCop: financials.subtotalCop,
            shippingFeeCop: financials.shippingFeeCop,
            platformFeeCop: financials.platformFeeCop,
            totalCop: financials.totalCop,
          })
          .returning();

        await tx.insert(orderItems).values(
          producerRows.map((r) => ({
            orderId: orderRow.id,
            productId: r.product.id,
            titleSnapshot: r.product.title,
            unitLabelSnapshot: r.product.unitLabel,
            unitPriceCop: r.product.priceCop,
            quantity: r.quantity,
            lineTotalCop: r.product.priceCop * r.quantity,
          })),
        );

        await tx.insert(pseTransactions).values({
          orderId: orderRow.id,
          provider: 'WOMPI_PSE',
          providerReference,
          bankCode: parsed.data.pse.bankCode,
          bankName: parsed.data.pse.bankName,
          payerPersonType: parsed.data.pse.payerPersonType,
          payerDocumentType: parsed.data.pse.payerDocumentType,
          payerDocumentNumber: parsed.data.pse.payerDocumentNumber,
          amountCop: financials.totalCop,
          status: 'INITIATED',
        });

        createdOrders.push({
          orderId: orderRow.id,
          orderNumber,
          providerReference,
          totalCop: financials.totalCop,
          paymentUrl: null,
          gatewayConfigured: isWompiConfigured(),
        });
      }

      await tx.delete(cartItems).where(eq(cartItems.buyerId, req.auth!.userId));
    });

    // Initiate real Wompi PSE sessions if credentials are configured in server secrets
    if (isWompiConfigured()) {
      for (const order of createdOrders) {
        const wompi = await createWompiPseTransaction({
          reference: order.providerReference,
          amountCop: order.totalCop,
          customerEmail: buyerUser.email,
          customerFullName: buyerUser.fullName,
          customerPhone: buyerUser.phone || address.recipientPhone,
          bankCode: parsed.data.pse.bankCode,
          payerPersonType: parsed.data.pse.payerPersonType,
          payerDocumentType: parsed.data.pse.payerDocumentType,
          payerDocumentNumber: parsed.data.pse.payerDocumentNumber,
          description: `Pedido agrícola ${order.orderNumber}`,
          redirectUrl: `${appUrl}/orders`,
        });

        if (wompi.paymentUrl) {
          order.paymentUrl = wompi.paymentUrl;
          await db
            .update(pseTransactions)
            .set({ paymentUrl: wompi.paymentUrl, status: 'PENDING' })
            .where(eq(pseTransactions.providerReference, order.providerReference));
        }
      }
    }

    res.status(201).json({
      orders: createdOrders,
      gatewayConfigured: isWompiConfigured(),
      webhookEndpoint: '/api/webhooks/pse',
    });
  } catch (error) {
    console.error('POST /buyer/checkout/pse error:', error);
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No fue posible iniciar el checkout PSE.',
    });
  }
});

// 5. Buyer Orders & Delivery Confirmation (Releases Escrow HELD -> RELEASED)
buyerRouter.get('/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const orderRows = await db
      .select({
        order: orders,
        producerFarmName: producerProfiles.farmOrBrandName,
        producerDepartment: producerProfiles.department,
        producerMunicipality: producerProfiles.municipality,
        escrowStatus: escrowLedger.status,
        escrowReleasedAt: escrowLedger.releasedAt,
        reviewId: orderReviews.id,
        reviewRating: orderReviews.rating,
        reviewComment: orderReviews.comment,
      })
      .from(orders)
      .innerJoin(producerProfiles, eq(orders.producerId, producerProfiles.userId))
      .leftJoin(escrowLedger, eq(orders.id, escrowLedger.orderId))
      .leftJoin(orderReviews, eq(orders.id, orderReviews.orderId))
      .where(eq(orders.buyerId, req.auth!.userId))
      .orderBy(desc(orders.createdAt));

    const orderIds = orderRows.map((r) => r.order.id);
    const items =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];
    const pseRows =
      orderIds.length > 0
        ? await db.select().from(pseTransactions).where(inArray(pseTransactions.orderId, orderIds))
        : [];

    const itemsByOrder = new Map<string, typeof items>();
    for (const item of items) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    const pseByOrder = new Map(pseRows.map((p) => [p.orderId, p]));

    res.json({
      orders: orderRows.map((row) => ({
        ...row.order,
        producerFarmName: row.producerFarmName,
        producerDepartment: row.producerDepartment,
        producerMunicipality: row.producerMunicipality,
        escrowStatus: row.escrowStatus,
        escrowReleasedAt: row.escrowReleasedAt,
        review: row.reviewId
          ? { id: row.reviewId, rating: row.reviewRating, comment: row.reviewComment }
          : null,
        items: itemsByOrder.get(row.order.id) ?? [],
        pseTransaction: pseByOrder.get(row.order.id)
          ? {
              providerReference: pseByOrder.get(row.order.id)!.providerReference,
              bankName: pseByOrder.get(row.order.id)!.bankName,
              status: pseByOrder.get(row.order.id)!.status,
              paymentUrl: pseByOrder.get(row.order.id)!.paymentUrl,
            }
          : null,
      })),
    });
  } catch (error) {
    console.error('GET /buyer/orders error:', error);
    res.status(500).json({ error: 'No fue posible cargar tus pedidos.' });
  }
});

buyerRouter.post('/orders/:id/confirm-delivery', async (req: AuthenticatedRequest, res) => {
  const orderId = req.params.id;
  if (!z.string().uuid().safeParse(orderId).success) {
    res.status(400).json({ error: 'Pedido inválido.' });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [orderRow] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.buyerId, req.auth!.userId)))
        .limit(1);

      if (!orderRow) return { status: 404, error: 'Pedido no encontrado.' };
      if (orderRow.status !== 'IN_TRANSIT') {
        return {
          status: 409,
          error: 'Solo puedes confirmar recepción cuando el pedido se encuentra EN TRÁNSITO.',
        };
      }

      const now = new Date();
      await tx
        .update(orders)
        .set({ status: 'DELIVERED', deliveredAt: now })
        .where(eq(orders.id, orderId));

      await tx
        .update(escrowLedger)
        .set({ status: 'RELEASED', releasedAt: now })
        .where(and(eq(escrowLedger.orderId, orderId), eq(escrowLedger.status, 'HELD')));

      return { status: 200, ok: true };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, status: 'DELIVERED', escrowStatus: 'RELEASED' });
  } catch (error) {
    console.error('POST /buyer/orders/:id/confirm-delivery error:', error);
    res.status(500).json({ error: 'No fue posible confirmar la entrega.' });
  }
});

// 6. Ratings & Review History (Strictly DELIVERED orders only)
buyerRouter.get('/reviews', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db
      .select({
        id: orderReviews.id,
        orderId: orderReviews.orderId,
        orderNumber: orders.orderNumber,
        rating: orderReviews.rating,
        comment: orderReviews.comment,
        createdAt: orderReviews.createdAt,
        producerFarmName: producerProfiles.farmOrBrandName,
        producerDepartment: producerProfiles.department,
        producerMunicipality: producerProfiles.municipality,
      })
      .from(orderReviews)
      .innerJoin(orders, eq(orderReviews.orderId, orders.id))
      .innerJoin(producerProfiles, eq(orderReviews.producerId, producerProfiles.userId))
      .where(eq(orderReviews.buyerId, req.auth!.userId))
      .orderBy(desc(orderReviews.createdAt));

    res.json({ reviews: rows });
  } catch (error) {
    console.error('GET /buyer/reviews error:', error);
    res.status(500).json({ error: 'No fue posible cargar tu historial de calificaciones.' });
  }
});

buyerRouter.post('/reviews', async (req: AuthenticatedRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Calificación inválida.' });
    return;
  }

  try {
    const [orderRow] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, parsed.data.orderId), eq(orders.buyerId, req.auth!.userId)))
      .limit(1);

    if (!orderRow) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    if (orderRow.status !== 'DELIVERED') {
      res.status(409).json({
        error: 'Solo puedes calificar pedidos que ya hayan sido marcados como ENTREGADOS.',
      });
      return;
    }

    const [existing] = await db
      .select({ id: orderReviews.id })
      .from(orderReviews)
      .where(eq(orderReviews.orderId, orderRow.id))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'Este pedido ya fue calificado.' });
      return;
    }

    const [created] = await db
      .insert(orderReviews)
      .values({
        orderId: orderRow.id,
        buyerId: req.auth!.userId,
        producerId: orderRow.producerId,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
      })
      .returning();

    res.status(201).json({ review: created });
  } catch (error) {
    console.error('POST /buyer/reviews error:', error);
    res.status(500).json({ error: 'No fue posible guardar tu calificación.' });
  }
});
