import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, MapPin, PackageCheck, Truck } from 'lucide-react';
import { toast } from 'sonner';
import {
  ESCROW_STATUS_META,
  formatCop,
  LOGISTICS_METHOD_LABELS,
  ORDER_STATUS_META,
  type EscrowStatus,
  type LogisticsMethod,
  type OrderStatus,
} from '../../domain/constants.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import {
  BottomSheet,
  Button,
  EmptyState,
  Field,
  Input,
  StatusLabel,
} from '../../components/ui/Primitives.tsx';

interface ProducerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  logisticsMethod: LogisticsMethod;
  carrierName: string | null;
  trackingNumber: string | null;
  pickupInstructions: string | null;
  subtotalCop: number;
  shippingFeeCop: number;
  totalCop: number;
  createdAt: string;
  buyerName: string;
  escrowStatus: EscrowStatus | null;
  netProducerAmountCop: number | null;
  deliveryAddressSnapshot: {
    label: string;
    recipientName: string;
    recipientPhone: string;
    department: string;
    municipality: string;
    formattedAddress: string;
    referenceNotes: string;
    latitude: number;
    longitude: number;
  } | null;
  items: Array<{
    id: string;
    titleSnapshot: string;
    unitLabelSnapshot: string;
    unitPriceCop: number;
    quantity: number;
    lineTotalCop: number;
  }>;
}

export function ProducerOrdersPage() {
  const [orders, setOrders] = useState<ProducerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'ACTION' | 'IN_TRANSIT' | 'DELIVERED'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Carrier dispatch sheet for EXTERNAL_CARRIER -> IN_TRANSIT
  const [carrierOrder, setCarrierOrder] = useState<ProducerOrder | null>(null);
  const [carrierName, setCarrierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ orders: ProducerOrder[] }>('/api/producer/orders');
      setOrders(res.orders);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar tus despachos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const advanceStatus = async (
    order: ProducerOrder,
    nextStatus: 'PREPARING' | 'IN_TRANSIT' | 'DELIVERED',
    extra?: { carrierName?: string; trackingNumber?: string },
  ) => {
    try {
      setBusyId(order.id);
      await apiFetch(`/api/producer/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, ...extra }),
      });
      toast.success(
        nextStatus === 'DELIVERED'
          ? 'Pedido marcado como Entregado. El saldo en custodia fue liberado.'
          : 'Estado logístico actualizado.',
      );
      setCarrierOrder(null);
      setCarrierName('');
      setTrackingNumber('');
      await fetchOrders();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible actualizar el estado.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatchClick = (order: ProducerOrder) => {
    if (order.logisticsMethod === 'EXTERNAL_CARRIER') {
      setCarrierOrder(order);
      setCarrierName(order.carrierName || '');
      setTrackingNumber(order.trackingNumber || '');
    } else {
      void advanceStatus(order, 'IN_TRANSIT');
    }
  };

  const filtered = orders.filter((o) => {
    if (filter === 'ACTION') return o.status === 'CONFIRMED' || o.status === 'PREPARING';
    if (filter === 'IN_TRANSIT') return o.status === 'IN_TRANSIT';
    if (filter === 'DELIVERED') return o.status === 'DELIVERED';
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          Logística híbrida
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
          Pedidos y despachos
        </h1>
      </div>

      <div className="flex rounded-xl bg-[var(--bg-subtle)] p-1 gap-1 overflow-x-auto w-fit max-w-full">
        {(
          [
            { id: 'ALL', label: 'Todos' },
            { id: 'ACTION', label: 'Por alistar' },
            { id: 'IN_TRANSIT', label: 'En tránsito' },
            { id: 'DELIVERED', label: 'Entregados' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              filter === tab.id
                ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-xs'
                : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!loading && filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="w-5 h-5" />}
          title="No hay pedidos en esta vista"
          description="Los pedidos confirmados por PSE aparecerán aquí con su modalidad logística y dirección de entrega del comprador."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const statusMeta = ORDER_STATUS_META[order.status];
            const escrowMeta = order.escrowStatus ? ESCROW_STATUS_META[order.escrowStatus] : null;
            return (
              <article
                key={order.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)] space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                        {order.orderNumber}
                      </span>
                      <StatusLabel tone={statusMeta.tone} label={statusMeta.label} />
                    </div>
                    <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                      Comprador: {order.buyerName} · {LOGISTICS_METHOD_LABELS[order.logisticsMethod]}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-mono-tabular text-lg font-bold text-[var(--fg-primary)]">
                      {formatCop(order.totalCop)}
                    </p>
                    {escrowMeta && (
                      <p className="text-xs text-[var(--fg-muted)]">Escrow: {escrowMeta.label}</p>
                    )}
                  </div>
                </div>

                {/* Items */}
                <ul className="divide-y divide-[var(--border-hairline)] text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--fg-primary)] truncate">
                          {item.titleSnapshot}
                        </p>
                        <p className="text-xs text-[var(--fg-muted)]">
                          {item.quantity} × {item.unitLabelSnapshot} ({formatCop(item.unitPriceCop)})
                        </p>
                      </div>
                      <span className="font-mono-tabular font-semibold text-[var(--fg-primary)] shrink-0">
                        {formatCop(item.lineTotalCop)}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* Delivery address (only revealed after PSE payment confirmed) */}
                {order.deliveryAddressSnapshot ? (
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-[var(--fg-primary)] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                      Destino: {order.deliveryAddressSnapshot.municipality},{' '}
                      {order.deliveryAddressSnapshot.department} ({order.deliveryAddressSnapshot.label})
                    </p>
                    <p className="text-[var(--fg-secondary)]">
                      {order.deliveryAddressSnapshot.formattedAddress} · Ref:{' '}
                      {order.deliveryAddressSnapshot.referenceNotes}
                    </p>
                    <p className="text-[var(--fg-muted)]">
                      Recibe: {order.deliveryAddressSnapshot.recipientName} · Tel:{' '}
                      {order.deliveryAddressSnapshot.recipientPhone} · Pin:{' '}
                      <span className="font-mono-tabular">
                        {order.deliveryAddressSnapshot.latitude.toFixed(5)},{' '}
                        {order.deliveryAddressSnapshot.longitude.toFixed(5)}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--fg-muted)]">
                    Dirección de destino reservada hasta confirmación del webhook PSE.
                  </div>
                )}

                {order.carrierName && order.trackingNumber && (
                  <p className="text-xs font-medium text-[var(--fg-secondary)]">
                    Transportadora:{' '}
                    <strong className="text-[var(--fg-primary)]">{order.carrierName}</strong> · Guía:{' '}
                    <span className="font-mono-tabular font-semibold text-[var(--fg-primary)]">
                      {order.trackingNumber}
                    </span>
                  </p>
                )}

                {/* Sequential State Machine Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {order.status === 'CONFIRMED' && (
                    <Button
                      size="sm"
                      loading={busyId === order.id}
                      onClick={() => void advanceStatus(order, 'PREPARING')}
                    >
                      <PackageCheck className="w-4 h-4" />
                      Iniciar alistamiento
                    </Button>
                  )}
                  {order.status === 'PREPARING' && (
                    <Button
                      size="sm"
                      loading={busyId === order.id}
                      onClick={() => handleDispatchClick(order)}
                    >
                      <Truck className="w-4 h-4" />
                      {order.logisticsMethod === 'EXTERNAL_CARRIER'
                        ? 'Registrar guía y despachar'
                        : 'Marcar en tránsito'}
                    </Button>
                  )}
                  {order.status === 'IN_TRANSIT' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === order.id}
                      onClick={() => void advanceStatus(order, 'DELIVERED')}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirmar entrega (liberar Escrow)
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Mandatory Carrier & Tracking Number Sheet */}
      <BottomSheet
        open={Boolean(carrierOrder)}
        onClose={() => setCarrierOrder(null)}
        title="Registrar transportadora y guía"
        subtitle={
          carrierOrder
            ? `Pedido ${carrierOrder.orderNumber} · Requerido para pasar a En tránsito`
            : undefined
        }
        footer={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCarrierOrder(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="carrier-dispatch-form"
              className="flex-1"
              loading={Boolean(carrierOrder && busyId === carrierOrder.id)}
            >
              Confirmar despacho
            </Button>
          </div>
        }
      >
        <form
          id="carrier-dispatch-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (carrierOrder) {
              void advanceStatus(carrierOrder, 'IN_TRANSIT', {
                carrierName: carrierName.trim(),
                trackingNumber: trackingNumber.trim(),
              });
            }
          }}
          className="space-y-4"
        >
          <Field label="Nombre de la transportadora" htmlFor="disp-carrier" required>
            <Input
              id="disp-carrier"
              value={carrierName}
              onChange={(e) => setCarrierName(e.target.value)}
              placeholder="Ej. Servientrega, Coordinadora, Inter Rapidísimo"
              required
            />
          </Field>
          <Field label="Número de guía" htmlFor="disp-tracking" required>
            <Input
              id="disp-tracking"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="Ej. 9182736455"
              required
            />
          </Field>
        </form>
      </BottomSheet>
    </div>
  );
}
