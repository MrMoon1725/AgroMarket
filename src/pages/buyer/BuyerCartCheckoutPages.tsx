import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBasket,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  calculateOrderFinancials,
  formatCop,
  type LogisticsMethod,
} from '../../domain/constants.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import {
  Button,
  EmptyState,
  Field,
  Input,
  ProductMedia,
  Select,
} from '../../components/ui/Primitives.tsx';

interface CartItemRow {
  cartItemId: string;
  quantity: number;
  productId: string;
  producerId: string;
  title: string;
  unitLabel: string;
  priceCop: number;
  stockQuantity: number;
  status: string;
  imageUrls: string[];
  supportsLocalDelivery: boolean;
  supportsExternalCarrier: boolean;
  supportsPickupPoint: boolean;
  pickupPointSummary: string | null;
  localDeliveryFeeCop: number;
  carrierFeeCop: number;
  producerFarmName: string;
  producerDepartment: string;
  producerMunicipality: string;
}

interface BuyerAddress {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  department: string;
  municipality: string;
  formattedAddress: string;
  referenceNotes: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
}

interface PseBank {
  code: string;
  name: string;
}

function groupCartByProducer(items: CartItemRow[]) {
  const map = new Map<
    string,
    {
      producerId: string;
      producerFarmName: string;
      producerDepartment: string;
      producerMunicipality: string;
      items: CartItemRow[];
      supportsLocalDelivery: boolean;
      supportsExternalCarrier: boolean;
      supportsPickupPoint: boolean;
      localDeliveryFeeCop: number;
      carrierFeeCop: number;
      pickupPointSummary: string | null;
    }
  >();

  for (const item of items) {
    const existing = map.get(item.producerId);
    if (!existing) {
      map.set(item.producerId, {
        producerId: item.producerId,
        producerFarmName: item.producerFarmName,
        producerDepartment: item.producerDepartment,
        producerMunicipality: item.producerMunicipality,
        items: [item],
        supportsLocalDelivery: item.supportsLocalDelivery,
        supportsExternalCarrier: item.supportsExternalCarrier,
        supportsPickupPoint: item.supportsPickupPoint,
        localDeliveryFeeCop: item.localDeliveryFeeCop,
        carrierFeeCop: item.carrierFeeCop,
        pickupPointSummary: item.pickupPointSummary,
      });
    } else {
      existing.items.push(item);
      existing.supportsLocalDelivery = existing.supportsLocalDelivery && item.supportsLocalDelivery;
      existing.supportsExternalCarrier =
        existing.supportsExternalCarrier && item.supportsExternalCarrier;
      existing.supportsPickupPoint = existing.supportsPickupPoint && item.supportsPickupPoint;
      existing.localDeliveryFeeCop = Math.max(
        existing.localDeliveryFeeCop,
        item.localDeliveryFeeCop,
      );
      existing.carrierFeeCop = Math.max(existing.carrierFeeCop, item.carrierFeeCop);
      if (!existing.pickupPointSummary && item.pickupPointSummary) {
        existing.pickupPointSummary = item.pickupPointSummary;
      }
    }
  }
  return Array.from(map.values());
}

export function BuyerCartPage() {
  const { refreshCartCount } = useAuth();
  const [items, setItems] = useState<CartItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCart = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ items: CartItemRow[] }>('/api/buyer/cart');
      setItems(res.items);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar el carrito.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  const groups = useMemo(() => groupCartByProducer(items), [items]);
  const grandSubtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.priceCop * item.quantity, 0),
    [items],
  );

  const updateQty = async (productId: string, nextQty: number) => {
    try {
      setBusyId(productId);
      await apiFetch(`/api/buyer/cart/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: nextQty }),
      });
      await Promise.all([loadCart(), refreshCartCount()]);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Cantidad no disponible.');
    } finally {
      setBusyId(null);
    }
  };

  const removeItem = async (productId: string) => {
    try {
      setBusyId(productId);
      await apiFetch(`/api/buyer/cart/${productId}`, { method: 'DELETE' });
      await Promise.all([loadCart(), refreshCartCount()]);
      toast.success('Lote retirado del carrito.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible retirar el lote.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          Resumen agrupado por productor
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
          Tu carrito agrícola
        </h1>
      </div>

      {!loading && items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBasket className="w-5 h-5" />}
          title="Tu carrito está vacío"
          description="Explora el mercado para agregar lotes frescos directamente de productores independientes."
          action={
            <Link to="/market">
              <Button>Explorar mercado</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-5">
            {groups.map((group) => (
              <section
                key={group.producerId}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-surface)]"
              >
                <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-5 py-3.5">
                  <p className="text-sm font-bold text-[var(--fg-primary)] truncate">
                    {group.producerFarmName}
                  </p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Origen: {group.producerMunicipality}, {group.producerDepartment}
                  </p>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {group.items.map((item) => (
                    <div
                      key={item.cartItemId}
                      className="flex flex-col sm:flex-row sm:items-center gap-4 p-4"
                    >
                      <div className="w-24 shrink-0 overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                        <ProductMedia src={item.imageUrls[0]} alt={item.title} aspect="4/3" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <Link
                          to={`/market/${item.productId}`}
                          className="text-sm font-bold text-[var(--fg-primary)] hover:text-[var(--brand-primary)] line-clamp-1"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-[var(--fg-muted)]">
                          {formatCop(item.priceCop)} / {item.unitLabel} · Stock: {item.stockQuantity}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <div className="flex items-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
                          <button
                            type="button"
                            disabled={busyId === item.productId || item.quantity <= 1}
                            aria-label="Reducir cantidad"
                            onClick={() => void updateQty(item.productId, item.quantity - 1)}
                            className="flex h-11 w-11 items-center justify-center text-[var(--fg-primary)] disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="min-w-[36px] text-center font-mono-tabular text-sm font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={
                              busyId === item.productId || item.quantity >= item.stockQuantity
                            }
                            aria-label="Aumentar cantidad"
                            onClick={() => void updateQty(item.productId, item.quantity + 1)}
                            className="flex h-11 w-11 items-center justify-center text-[var(--fg-primary)] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <p className="min-w-[88px] text-right font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                          {formatCop(item.priceCop * item.quantity)}
                        </p>

                        <button
                          type="button"
                          disabled={busyId === item.productId}
                          aria-label={`Quitar ${item.title}`}
                          onClick={() => void removeItem(item.productId)}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)] space-y-4">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">Resumen de compra</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--fg-secondary)]">Productores</span>
                <span className="font-mono-tabular font-semibold">{groups.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--fg-secondary)]">Subtotal cosecha</span>
                <span className="font-mono-tabular font-bold text-[var(--fg-primary)]">
                  {formatCop(grandSubtotal)}
                </span>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                El costo logístico exacto se calcula en el siguiente paso según la modalidad elegida
                para cada productor.
              </p>
            </div>
            <Link to="/checkout" className="block">
              <Button fullWidth size="lg" data-testid="proceed-checkout-button">
                Continuar al pago PSE
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}

export function BuyerCheckoutPage() {
  const { refreshCartCount } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState<CartItemRow[]>([]);
  const [addresses, setAddresses] = useState<BuyerAddress[]>([]);
  const [banks, setBanks] = useState<PseBank[]>([]);
  const [gatewayConfigured, setGatewayConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [logisticsByProducer, setLogisticsByProducer] = useState<Record<string, LogisticsMethod>>({});
  const [bankCode, setBankCode] = useState('');
  const [payerPersonType, setPayerPersonType] = useState<'NATURAL' | 'JURIDICA'>('NATURAL');
  const [payerDocumentType, setPayerDocumentType] = useState<'CC' | 'CE' | 'NIT'>('CC');
  const [payerDocumentNumber, setPayerDocumentNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [createdResult, setCreatedResult] = useState<{
    orders: Array<{
      orderId: string;
      orderNumber: string;
      providerReference: string;
      totalCop: number;
      paymentUrl: string | null;
      gatewayConfigured: boolean;
    }>;
    gatewayConfigured: boolean;
    webhookEndpoint: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const [cartRes, addrRes, bankRes] = await Promise.all([
          apiFetch<{ items: CartItemRow[] }>('/api/buyer/cart'),
          apiFetch<{ addresses: BuyerAddress[] }>('/api/buyer/addresses'),
          apiFetch<{ banks: PseBank[]; gatewayConfigured: boolean }>('/api/buyer/pse/banks'),
        ]);
        if (!active) return;
        setItems(cartRes.items);
        setAddresses(addrRes.addresses);
        setBanks(bankRes.banks);
        setGatewayConfigured(bankRes.gatewayConfigured);

        const defAddr = addrRes.addresses.find((a) => a.isDefault) || addrRes.addresses[0];
        if (defAddr) setSelectedAddressId(defAddr.id);
        if (bankRes.banks[0]) setBankCode(bankRes.banks[0].code);

        const initialLogistics: Record<string, LogisticsMethod> = {};
        for (const group of groupCartByProducer(cartRes.items)) {
          if (group.supportsLocalDelivery) initialLogistics[group.producerId] = 'LOCAL_DELIVERY';
          else if (group.supportsExternalCarrier)
            initialLogistics[group.producerId] = 'EXTERNAL_CARRIER';
          else initialLogistics[group.producerId] = 'PICKUP_POINT';
        }
        setLogisticsByProducer(initialLogistics);
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'No fue posible iniciar checkout.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => groupCartByProducer(items), [items]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let shipping = 0;
    for (const group of groups) {
      const method = logisticsByProducer[group.producerId] || 'LOCAL_DELIVERY';
      const fee =
        method === 'LOCAL_DELIVERY'
          ? group.localDeliveryFeeCop
          : method === 'EXTERNAL_CARRIER'
            ? group.carrierFeeCop
            : 0;
      const fin = calculateOrderFinancials(
        group.items.map((i) => ({ unitPriceCop: i.priceCop, quantity: i.quantity })),
        fee,
      );
      subtotal += fin.subtotalCop;
      shipping += fin.shippingFeeCop;
    }
    return { subtotal, shipping, total: subtotal + shipping };
  }, [groups, logisticsByProducer]);

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAddressId) {
      toast.error('Debes seleccionar o crear una dirección de entrega con pin en el mapa.');
      return;
    }
    const chosenBank = banks.find((b) => b.code === bankCode);
    if (!chosenBank) {
      toast.error('Selecciona tu banco PSE.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiFetch<NonNullable<typeof createdResult>>('/api/buyer/checkout/pse', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddressId,
          logisticsByProducer,
          pse: {
            bankCode: chosenBank.code,
            bankName: chosenBank.name,
            payerPersonType,
            payerDocumentType,
            payerDocumentNumber,
          },
        }),
      });
      await refreshCartCount();
      setCreatedResult(res);
      toast.success('Orden registrada con transacción PSE iniciada.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible crear la orden PSE.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdResult) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-[var(--brand-primary)]">
            <ShieldCheck className="w-6 h-6" />
            <h1 className="font-display text-2xl font-bold text-[var(--fg-primary)]">
              Orden PSE creada en espera de confirmación
            </h1>
          </div>
          <p className="text-sm text-[var(--fg-secondary)] leading-relaxed">
            Por seguridad transaccional, el inventario se descuenta atómicamente y los fondos pasan a
            custodia (Escrow <strong>HELD</strong>) únicamente cuando la pasarela PSE firma y
            confirma el webhook en <code className="font-mono-tabular">{createdResult.webhookEndpoint}</code>.
          </p>

          <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)]">
            {createdResult.orders.map((ord) => (
              <div
                key={ord.orderId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                    {ord.orderNumber}
                  </p>
                  <p className="font-mono-tabular text-xs text-[var(--fg-muted)]">
                    Ref. PSE: {ord.providerReference}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                    {formatCop(ord.totalCop)}
                  </span>
                  {ord.paymentUrl && (
                    <a
                      href={ord.paymentUrl}
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-[var(--brand-primary-fg)]"
                    >
                      Ir al banco PSE
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>

          {!createdResult.gatewayConfigured && (
            <div className="rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 p-3.5 text-xs text-[var(--status-warning)]">
              Pasarela Wompi PSE pendiente de credenciales en el servidor (`WOMPI_PUBLIC_KEY`,
              `WOMPI_PRIVATE_KEY`, `WOMPI_EVENTS_SECRET`). La orden quedó guardada en PostgreSQL en
              estado <strong>PENDING_PAYMENT</strong> esperando webhook firmado real.
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <Button onClick={() => navigate('/orders')}>Ver mis pedidos</Button>
            <Button variant="outline" onClick={() => navigate('/market')}>
              Seguir explorando
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!loading && items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBasket className="w-5 h-5" />}
        title="No tienes lotes en el carrito para pagar"
        description="Agrega productos agrícolas al carrito antes de iniciar el pago PSE."
        action={
          <Link to="/market">
            <Button>Ir al mercado</Button>
          </Link>
        }
      />
    );
  }

  return (
    <form onSubmit={(e) => void handleCheckoutSubmit(e)} className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          Pago seguro con custodia Escrow
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
          Checkout PSE
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Delivery Address */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--fg-primary)] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--brand-primary)]" />
                1. Dirección de entrega
              </h2>
              <Link
                to="/addresses"
                className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
              >
                Administrar direcciones
              </Link>
            </div>

            {addresses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm text-[var(--fg-secondary)] space-y-3">
                <p>Debes registrar al menos una dirección de entrega con pin en el mapa antes de pagar.</p>
                <Link to="/addresses">
                  <Button variant="secondary" size="sm">
                    Crear dirección de entrega
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      selectedAddressId === addr.id
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkout-address"
                      value={addr.id}
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="sr-only"
                    />
                    <p className="text-sm font-bold text-[var(--fg-primary)]">{addr.label}</p>
                    <p className="mt-0.5 text-xs text-[var(--fg-secondary)] line-clamp-1">
                      {addr.formattedAddress}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {addr.municipality}, {addr.department}
                    </p>
                  </label>
                ))}
              </div>
            )}
          </section>

          {/* 2. Per-Producer Hybrid Logistics */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">
              2. Modalidad logística por productor
            </h2>
            <div className="space-y-4">
              {groups.map((group) => (
                <div
                  key={group.producerId}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--fg-primary)]">
                      {group.producerFarmName}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      Origen: {group.producerMunicipality}, {group.producerDepartment}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {group.supportsLocalDelivery && (
                      <button
                        type="button"
                        onClick={() =>
                          setLogisticsByProducer((prev) => ({
                            ...prev,
                            [group.producerId]: 'LOCAL_DELIVERY',
                          }))
                        }
                        className={`rounded-xl border p-3 text-left text-xs cursor-pointer ${
                          logisticsByProducer[group.producerId] === 'LOCAL_DELIVERY'
                            ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <p className="font-bold text-[var(--fg-primary)]">Envío propio / local</p>
                        <p className="mt-0.5 font-mono-tabular text-[var(--fg-secondary)]">
                          {formatCop(group.localDeliveryFeeCop)}
                        </p>
                      </button>
                    )}
                    {group.supportsExternalCarrier && (
                      <button
                        type="button"
                        onClick={() =>
                          setLogisticsByProducer((prev) => ({
                            ...prev,
                            [group.producerId]: 'EXTERNAL_CARRIER',
                          }))
                        }
                        className={`rounded-xl border p-3 text-left text-xs cursor-pointer ${
                          logisticsByProducer[group.producerId] === 'EXTERNAL_CARRIER'
                            ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <p className="font-bold text-[var(--fg-primary)]">Transportadora externa</p>
                        <p className="mt-0.5 font-mono-tabular text-[var(--fg-secondary)]">
                          {formatCop(group.carrierFeeCop)}
                        </p>
                      </button>
                    )}
                    {group.supportsPickupPoint && (
                      <button
                        type="button"
                        onClick={() =>
                          setLogisticsByProducer((prev) => ({
                            ...prev,
                            [group.producerId]: 'PICKUP_POINT',
                          }))
                        }
                        className={`rounded-xl border p-3 text-left text-xs cursor-pointer ${
                          logisticsByProducer[group.producerId] === 'PICKUP_POINT'
                            ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <p className="font-bold text-[var(--fg-primary)]">Punto acordado</p>
                        <p className="mt-0.5 font-mono-tabular text-[var(--fg-secondary)]">$ 0</p>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. PSE Bank & Payer */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">
              3. Datos de pago PSE (Colombia)
            </h2>
            {!gatewayConfigured && (
              <p className="text-xs text-[var(--fg-muted)]">
                Mostrando directorio estándar de entidades PSE; la redirección bancaria en vivo se
                activa al configurar las llaves Wompi en el entorno del servidor.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Entidad financiera PSE" htmlFor="pse-bank" required>
                <Select
                  id="pse-bank"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  required
                >
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tipo de persona" htmlFor="pse-person" required>
                <Select
                  id="pse-person"
                  value={payerPersonType}
                  onChange={(e) =>
                    setPayerPersonType(e.target.value as 'NATURAL' | 'JURIDICA')
                  }
                >
                  <option value="NATURAL">Persona Natural</option>
                  <option value="JURIDICA">Persona Jurídica</option>
                </Select>
              </Field>
              <Field label="Tipo de documento" htmlFor="pse-doctype" required>
                <Select
                  id="pse-doctype"
                  value={payerDocumentType}
                  onChange={(e) =>
                    setPayerDocumentType(e.target.value as 'CC' | 'CE' | 'NIT')
                  }
                >
                  <option value="CC">Cédula de Ciudadanía (CC)</option>
                  <option value="CE">Cédula de Extranjería (CE)</option>
                  <option value="NIT">NIT</option>
                </Select>
              </Field>
              <Field label="Número de documento" htmlFor="pse-docnum" required>
                <Input
                  id="pse-docnum"
                  inputMode="numeric"
                  value={payerDocumentNumber}
                  onChange={(e) => setPayerDocumentNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ej. 1020304050"
                  required
                />
              </Field>
            </div>
          </section>
        </div>

        {/* Sticky Order Summary */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)] space-y-4">
          <h2 className="text-base font-bold text-[var(--fg-primary)]">Total a pagar</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--fg-secondary)]">Subtotal productos</span>
              <span className="font-mono-tabular">{formatCop(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--fg-secondary)]">Envío total</span>
              <span className="font-mono-tabular">{formatCop(totals.shipping)}</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2.5 text-base font-bold text-[var(--fg-primary)]">
              <span>Total PSE</span>
              <span className="font-mono-tabular">{formatCop(totals.total)}</span>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--fg-secondary)] leading-relaxed">
            <strong className="text-[var(--fg-primary)]">Protección Escrow:</strong> Tu dinero se
            retiene de forma segura al aprobarse el pago PSE y solo se libera al productor cuando el
            pedido llega a estado Entregado.
          </div>

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={submitting}
            disabled={!selectedAddressId || !bankCode}
            data-testid="submit-pse-checkout"
          >
            Iniciar pago PSE · {formatCop(totals.total)}
          </Button>
        </aside>
      </div>
    </form>
  );
}
