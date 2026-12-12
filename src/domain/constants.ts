export type UserRole = 'BUYER' | 'PRODUCER';
export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CANCELLED';
export type LogisticsMethod = 'LOCAL_DELIVERY' | 'EXTERNAL_CARRIER' | 'PICKUP_POINT';
export type EscrowStatus = 'HELD' | 'RELEASED' | 'PAID_OUT' | 'REFUNDED';

export const COLOMBIA_DEPARTMENTS = [
  'Antioquia',
  'Atlántico',
  'Bogotá D.C.',
  'Bolívar',
  'Boyacá',
  'Caldas',
  'Caquetá',
  'Casanare',
  'Cauca',
  'Cesar',
  'Chocó',
  'Córdoba',
  'Cundinamarca',
  'Huila',
  'La Guajira',
  'Magdalena',
  'Meta',
  'Nariño',
  'Norte de Santander',
  'Putumayo',
  'Quindío',
  'Risaralda',
  'Santander',
  'Sucre',
  'Tolima',
  'Valle del Cauca',
] as const;

export const AGRICULTURAL_CATEGORIES = [
  'Frutas frescas',
  'Verduras y hortalizas',
  'Café de origen',
  'Tubérculos y raíces',
  'Granos y leguminosas',
  'Cacao y derivados',
  'Lácteos y huevos campesinos',
  'Miel y apicultura',
  'Hierbas aromáticas',
] as const;

export const UNIT_LABELS = [
  'Kilogramo (kg)',
  'Arroba (12.5 kg)',
  'Bulto (50 kg)',
  'Canastilla (20 kg)',
  'Caja (10 kg)',
  'Libra (500 g)',
  'Atado / Manojo',
  'Cubeta (30 und)',
  'Frasco (500 ml)',
] as const;

export const COLOMBIA_PAYOUT_INSTITUTIONS = [
  'Bancolombia',
  'Banco Agrario de Colombia',
  'Davivienda',
  'Banco de Bogotá',
  'BBVA Colombia',
  'Nequi',
  'Daviplata',
  'Banco de Occidente',
  'Banco Popular',
  'Scotiabank Colpatria',
] as const;

export const PLATFORM_FEE_RATE = 0.04; // 4% transparent platform & escrow fee
export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function getRoleHomePath(role: UserRole): string {
  return role === 'PRODUCER' ? '/producer/overview' : '/market';
}

export function isRoleAllowedForPath(role: UserRole, pathname: string): boolean {
  if (pathname.startsWith('/settings') || pathname.startsWith('/auth')) {
    return true;
  }
  if (pathname.startsWith('/producer')) {
    return role === 'PRODUCER';
  }
  if (
    pathname.startsWith('/market') ||
    pathname.startsWith('/cart') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/orders') ||
    pathname.startsWith('/addresses')
  ) {
    return role === 'BUYER';
  }
  return true;
}

const VALID_PRODUCER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: [],
  CONFIRMED: ['PREPARING'],
  PREPARING: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_PRODUCER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function validateLogisticsTransitionPayload(input: {
  from: OrderStatus;
  to: OrderStatus;
  logisticsMethod: LogisticsMethod;
  carrierName?: string | null;
  trackingNumber?: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!canTransitionOrderStatus(input.from, input.to)) {
    return {
      ok: false,
      error: `Transición logística inválida de ${input.from} a ${input.to}.`,
    };
  }
  if (input.to === 'IN_TRANSIT' && input.logisticsMethod === 'EXTERNAL_CARRIER') {
    if (!input.carrierName?.trim() || !input.trackingNumber?.trim()) {
      return {
        ok: false,
        error:
          'Para transportadora externa debes registrar el nombre de la transportadora y el número de guía.',
      };
    }
  }
  return { ok: true };
}

export function calculateOrderFinancials(
  items: Array<{ unitPriceCop: number; quantity: number }>,
  shippingFeeCop: number,
): {
  subtotalCop: number;
  shippingFeeCop: number;
  platformFeeCop: number;
  totalCop: number;
  netProducerAmountCop: number;
} {
  const subtotalCop = items.reduce((sum, item) => {
    if (item.unitPriceCop <= 0 || item.quantity <= 0) {
      throw new Error('Precio y cantidad deben ser positivos.');
    }
    return sum + Math.round(item.unitPriceCop) * Math.round(item.quantity);
  }, 0);
  const safeShipping = Math.max(0, Math.round(shippingFeeCop));
  const grossCop = subtotalCop + safeShipping;
  const platformFeeCop = Math.round(subtotalCop * PLATFORM_FEE_RATE);
  const netProducerAmountCop = Math.max(0, grossCop - platformFeeCop);
  return {
    subtotalCop,
    shippingFeeCop: safeShipping,
    platformFeeCop,
    totalCop: grossCop,
    netProducerAmountCop,
  };
}

export function formatCop(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: 'success' | 'warning' | 'info' | 'danger' | 'neutral' }
> = {
  PENDING_PAYMENT: { label: 'Pendiente de confirmación PSE', tone: 'warning' },
  CONFIRMED: { label: 'Confirmado (Pago en custodia)', tone: 'info' },
  PREPARING: { label: 'En alistamiento', tone: 'warning' },
  IN_TRANSIT: { label: 'En tránsito', tone: 'info' },
  DELIVERED: { label: 'Entregado', tone: 'success' },
  CANCELLED: { label: 'Cancelado', tone: 'danger' },
};

export const LOGISTICS_METHOD_LABELS: Record<LogisticsMethod, string> = {
  LOCAL_DELIVERY: 'Envío propio / local',
  EXTERNAL_CARRIER: 'Transportadora externa',
  PICKUP_POINT: 'Recogida en punto acordado',
};

export const ESCROW_STATUS_META: Record<
  EscrowStatus,
  { label: string; tone: 'success' | 'warning' | 'info' | 'danger' | 'neutral' }
> = {
  HELD: { label: 'Retenido en custodia', tone: 'warning' },
  RELEASED: { label: 'Liberado por entrega', tone: 'success' },
  PAID_OUT: { label: 'Transferido a cuenta', tone: 'success' },
  REFUNDED: { label: 'Reembolsado', tone: 'neutral' },
};
