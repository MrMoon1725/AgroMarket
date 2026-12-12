import crypto from 'node:crypto';
import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { escrowLedger, orderItems, orders, products, pseTransactions } from '../../db/schema.ts';
import { verifyWompiEventSignature } from '../../domain/rules.ts';

export interface PseBank {
  code: string;
  name: string;
}

const COLOMBIA_PSE_DIRECTORY: PseBank[] = [
  { code: '1007', name: 'Bancolombia' },
  { code: '1051', name: 'Banco Davivienda' },
  { code: '1001', name: 'Banco de Bogotá' },
  { code: '1013', name: 'BBVA Colombia' },
  { code: '1023', name: 'Banco de Occidente' },
  { code: '1002', name: 'Banco Popular' },
  { code: '1052', name: 'Banco AV Villas' },
  { code: '1019', name: 'Scotiabank Colpatria' },
  { code: '1040', name: 'Banco Agrario de Colombia' },
  { code: '1507', name: 'Nequi' },
  { code: '1551', name: 'Daviplata' },
  { code: '1066', name: 'Banco Cooperativo Coopcentral' },
  { code: '1062', name: 'Banco Falabella' },
  { code: '1012', name: 'Banco GNB Sudameris' },
  { code: '1006', name: 'Itaú Colombia' },
];

export function isWompiConfigured(): boolean {
  return Boolean(
    process.env.WOMPI_PUBLIC_KEY?.trim() &&
      process.env.WOMPI_PRIVATE_KEY?.trim() &&
      process.env.WOMPI_EVENTS_SECRET?.trim(),
  );
}

function getWompiBaseUrl(): string {
  return (process.env.WOMPI_API_BASE_URL?.trim() || 'https://production.wompi.co/v1').replace(
    /\/+$/,
    '',
  );
}

export async function getPseFinancialInstitutions(): Promise<{
  banks: PseBank[];
  gatewayConfigured: boolean;
}> {
  const pubKey = process.env.WOMPI_PUBLIC_KEY?.trim();
  if (!pubKey) {
    return { banks: COLOMBIA_PSE_DIRECTORY, gatewayConfigured: false };
  }
  try {
    const res = await fetch(`${getWompiBaseUrl()}/pse/financial_institutions`, {
      headers: { Authorization: `Bearer ${pubKey}` },
    });
    if (!res.ok) {
      return { banks: COLOMBIA_PSE_DIRECTORY, gatewayConfigured: isWompiConfigured() };
    }
    const json = (await res.json()) as {
      data?: Array<{ financial_institution_code: string; financial_institution_name: string }>;
    };
    const banks =
      json.data?.map((b) => ({
        code: b.financial_institution_code,
        name: b.financial_institution_name,
      })) ?? COLOMBIA_PSE_DIRECTORY;
    return {
      banks: banks.length > 0 ? banks : COLOMBIA_PSE_DIRECTORY,
      gatewayConfigured: isWompiConfigured(),
    };
  } catch (error) {
    console.error('Failed to load Wompi PSE institutions:', error);
    return { banks: COLOMBIA_PSE_DIRECTORY, gatewayConfigured: isWompiConfigured() };
  }
}

export async function createWompiPseTransaction(params: {
  reference: string;
  amountCop: number;
  customerEmail: string;
  customerFullName: string;
  customerPhone: string;
  bankCode: string;
  payerPersonType: 'NATURAL' | 'JURIDICA';
  payerDocumentType: 'CC' | 'CE' | 'NIT';
  payerDocumentNumber: string;
  description: string;
  redirectUrl: string;
}): Promise<{ paymentUrl: string | null; providerTransactionId: string | null; configured: boolean }> {
  if (!isWompiConfigured()) {
    return { paymentUrl: null, providerTransactionId: null, configured: false };
  }

  const pubKey = process.env.WOMPI_PUBLIC_KEY!.trim();
  const privKey = process.env.WOMPI_PRIVATE_KEY!.trim();
  const baseUrl = getWompiBaseUrl();

  const merchantRes = await fetch(`${baseUrl}/merchants/${encodeURIComponent(pubKey)}`);
  if (!merchantRes.ok) {
    throw new Error('No fue posible obtener el token de aceptación de la pasarela PSE.');
  }
  const merchantJson = (await merchantRes.json()) as {
    data?: { presigned_acceptance?: { acceptance_token?: string } };
  };
  const acceptanceToken = merchantJson.data?.presigned_acceptance?.acceptance_token;
  if (!acceptanceToken) {
    throw new Error('La pasarela PSE no devolvió token de aceptación válido.');
  }

  const amountInCents = Math.round(params.amountCop) * 100;
  const integritySecret = process.env.WOMPI_INTEGRITY_SECRET?.trim();
  const signature = integritySecret
    ? crypto
        .createHash('sha256')
        .update(`${params.reference}${amountInCents}COP${integritySecret}`)
        .digest('hex')
    : undefined;

  const txRes = await fetch(`${baseUrl}/transactions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${privKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      acceptance_token: acceptanceToken,
      amount_in_cents: amountInCents,
      currency: 'COP',
      ...(signature ? { signature } : {}),
      customer_email: params.customerEmail,
      reference: params.reference,
      redirect_url: params.redirectUrl,
      customer_data: {
        phone_number: params.customerPhone,
        full_name: params.customerFullName,
      },
      payment_method: {
        type: 'PSE',
        user_type: params.payerPersonType === 'JURIDICA' ? 1 : 0,
        user_legal_id_type: params.payerDocumentType,
        user_legal_id: params.payerDocumentNumber,
        financial_institution_code: params.bankCode,
        payment_description: params.description.slice(0, 64),
      },
    }),
  });

  if (!txRes.ok) {
    const detail = await txRes.text();
    console.error('Wompi PSE transaction error:', txRes.status, detail);
    throw new Error('La pasarela PSE rechazó la inicialización del pago.');
  }

  const txJson = (await txRes.json()) as {
    data?: {
      id?: string;
      payment_method?: { extra?: { async_payment_url?: string } };
    };
  };

  const txId = txJson.data?.id ?? null;
  let paymentUrl = txJson.data?.payment_method?.extra?.async_payment_url ?? null;

  // Wompi PSE often populates async_payment_url asynchronously ~1-2s after creation
  if (!paymentUrl && txId) {
    for (let attempt = 0; attempt < 3; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      const pollRes = await fetch(`${baseUrl}/transactions/${encodeURIComponent(txId)}`, {
        headers: { Authorization: `Bearer ${privKey}` },
      });
      if (pollRes.ok) {
        const pollJson = (await pollRes.json()) as {
          data?: { payment_method?: { extra?: { async_payment_url?: string } } };
        };
        paymentUrl = pollJson.data?.payment_method?.extra?.async_payment_url ?? null;
        if (paymentUrl) break;
      }
    }
  }

  return {
    configured: true,
    providerTransactionId: txId,
    paymentUrl,
  };
}

/**
 * Processes a signed Wompi PSE webhook with ACID row locks, idempotency,
 * atomic stock deduction, and Escrow HELD creation.
 */
export async function processSignedPseWebhook(rawBody: Record<string, unknown>): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const eventsSecret = process.env.WOMPI_EVENTS_SECRET?.trim();
  if (!eventsSecret) {
    return {
      status: 503,
      body: { error: 'WOMPI_EVENTS_SECRET no está configurado en el servidor.' },
    };
  }

  const isSignatureValid = verifyWompiEventSignature(
    rawBody as {
      data?: Record<string, unknown>;
      signature?: { properties?: string[]; checksum?: string };
      timestamp?: number | string;
    },
    eventsSecret,
  );

  if (!isSignatureValid) {
    return {
      status: 401,
      body: { error: 'Firma de webhook PSE inválida.' },
    };
  }

  const txData = (rawBody.data as { transaction?: Record<string, unknown> } | undefined)?.transaction;
  if (!txData || typeof txData.reference !== 'string' || typeof txData.status !== 'string') {
    return { status: 400, body: { error: 'Payload de webhook PSE incompleto.' } };
  }

  const providerReference = txData.reference;
  const gatewayStatus = String(txData.status).toUpperCase();
  const webhookEventId = String(
    txData.id || `${providerReference}:${rawBody.timestamp ?? Date.now()}`,
  );
  const rawPayloadHash = crypto.createHash('sha256').update(JSON.stringify(rawBody)).digest('hex');

  return db.transaction(async (tx) => {
    const [existingEvent] = await tx
      .select({ id: pseTransactions.id })
      .from(pseTransactions)
      .where(eq(pseTransactions.webhookEventId, webhookEventId))
      .limit(1);

    if (existingEvent) {
      return { status: 200, body: { received: true, idempotent: true } };
    }

    const [pseRow] = await tx
      .select()
      .from(pseTransactions)
      .where(eq(pseTransactions.providerReference, providerReference))
      .limit(1);

    if (!pseRow) {
      return { status: 404, body: { error: 'Referencia PSE no encontrada.' } };
    }

    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, pseRow.orderId))
      .limit(1);

    if (!orderRow) {
      return { status: 404, body: { error: 'Pedido asociado no encontrado.' } };
    }

    if (gatewayStatus !== 'APPROVED') {
      const mappedStatus =
        gatewayStatus === 'DECLINED'
          ? 'DECLINED'
          : gatewayStatus === 'VOIDED'
            ? 'VOIDED'
            : gatewayStatus === 'PENDING'
              ? 'PENDING'
              : 'ERROR';

      await tx
        .update(pseTransactions)
        .set({
          status: mappedStatus,
          webhookEventId,
          webhookSignatureVerified: true,
          rawPayloadHash,
          processedAt: new Date(),
        })
        .where(eq(pseTransactions.id, pseRow.id));

      if (mappedStatus === 'DECLINED' || mappedStatus === 'VOIDED') {
        await tx
          .update(orders)
          .set({ status: 'CANCELLED' })
          .where(eq(orders.id, orderRow.id));
      }

      return { status: 200, body: { received: true, pseStatus: mappedStatus } };
    }

    // Lock product rows in deterministic UUID order to prevent deadlocks
    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderRow.id))
      .orderBy(asc(orderItems.productId));

    const productIds = items.map((i) => i.productId);
    const lockedProducts = await tx
      .select()
      .from(products)
      .where(inArray(products.id, productIds))
      .orderBy(asc(products.id))
      .for('update');

    const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

    for (const item of items) {
      const prod = productMap.get(item.productId);
      if (!prod || prod.stockQuantity < item.quantity) {
        await tx
          .update(pseTransactions)
          .set({
            status: 'VOIDED',
            webhookEventId,
            webhookSignatureVerified: true,
            rawPayloadHash,
            processedAt: new Date(),
          })
          .where(eq(pseTransactions.id, pseRow.id));

        await tx
          .update(orders)
          .set({ status: 'CANCELLED' })
          .where(eq(orders.id, orderRow.id));

        return {
          status: 409,
          body: {
            received: true,
            error: 'Stock insuficiente al confirmar el pago; pedido cancelado para reembolso.',
          },
        };
      }
    }

    // Atomic stock deduction
    for (const item of items) {
      const prod = productMap.get(item.productId)!;
      const nextStock = prod.stockQuantity - item.quantity;
      await tx
        .update(products)
        .set({
          stockQuantity: nextStock,
          status: nextStock === 0 ? 'OUT_OF_STOCK' : prod.status,
          updatedAt: new Date(),
        })
        .where(eq(products.id, prod.id));
    }

    const now = new Date();
    await tx
      .update(pseTransactions)
      .set({
        status: 'APPROVED',
        webhookEventId,
        webhookSignatureVerified: true,
        rawPayloadHash,
        processedAt: now,
      })
      .where(eq(pseTransactions.id, pseRow.id));

    await tx
      .update(orders)
      .set({
        status: 'CONFIRMED',
        confirmedAt: now,
      })
      .where(eq(orders.id, orderRow.id));

    const netProducerAmountCop = Math.max(0, orderRow.totalCop - orderRow.platformFeeCop);

    await tx
      .insert(escrowLedger)
      .values({
        orderId: orderRow.id,
        producerId: orderRow.producerId,
        grossAmountCop: orderRow.totalCop,
        platformFeeCop: orderRow.platformFeeCop,
        netProducerAmountCop,
        status: 'HELD',
        heldAt: now,
      })
      .onConflictDoNothing({ target: escrowLedger.orderId });

    return {
      status: 200,
      body: {
        received: true,
        orderId: orderRow.id,
        orderStatus: 'CONFIRMED',
        escrowStatus: 'HELD',
      },
    };
  });
}
