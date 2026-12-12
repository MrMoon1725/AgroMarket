import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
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
  StatusLabel,
  Textarea,
} from '../../components/ui/Primitives.tsx';

interface BuyerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  logisticsMethod: LogisticsMethod;
  carrierName: string | null;
  trackingNumber: string | null;
  pickupInstructions: string | null;
  totalCop: number;
  createdAt: string;
  producerFarmName: string;
  producerDepartment: string;
  producerMunicipality: string;
  escrowStatus: EscrowStatus | null;
  review: { id: string; rating: number; comment: string } | null;
  items: Array<{
    id: string;
    titleSnapshot: string;
    unitLabelSnapshot: string;
    quantity: number;
    lineTotalCop: number;
  }>;
  pseTransaction: {
    providerReference: string;
    bankName: string;
    status: string;
    paymentUrl: string | null;
  } | null;
}

interface ReviewHistoryItem {
  id: string;
  orderNumber: string;
  rating: number;
  comment: string;
  createdAt: string;
  producerFarmName: string;
  producerDepartment: string;
  producerMunicipality: string;
}

const TIMELINE_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'CONFIRMED', label: 'Confirmado' },
  { key: 'PREPARING', label: 'Alistando' },
  { key: 'IN_TRANSIT', label: 'En tránsito' },
  { key: 'DELIVERED', label: 'Entregado' },
];

export function BuyerOrdersPage() {
  const [tab, setTab] = useState<'ACTIVE' | 'DELIVERED' | 'REVIEWS'>('ACTIVE');
  const [orders, setOrders] = useState<BuyerOrder[]>([]);
  const [reviews, setReviews] = useState<ReviewHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  // Rating BottomSheet strictly for DELIVERED orders
  const [reviewOrder, setReviewOrder] = useState<BuyerOrder | null>(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [ordRes, revRes] = await Promise.all([
        apiFetch<{ orders: BuyerOrder[] }>('/api/buyer/orders'),
        apiFetch<{ reviews: ReviewHistoryItem[] }>('/api/buyer/reviews'),
      ]);
      setOrders(ordRes.orders);
      setReviews(revRes.reviews);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar tus pedidos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmDelivery = async (orderId: string) => {
    try {
      setConfirmingId(orderId);
      await apiFetch(`/api/buyer/orders/${orderId}/confirm-delivery`, { method: 'POST' });
      toast.success('Entrega confirmada. El saldo en custodia fue liberado al productor.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo confirmar la entrega.');
    } finally {
      setConfirmingId(null);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewOrder) return;
    try {
      setSubmittingReview(true);
      await apiFetch('/api/buyer/reviews', {
        method: 'POST',
        body: JSON.stringify({
          orderId: reviewOrder.id,
          rating: ratingValue,
          comment: comment.trim(),
        }),
      });
      toast.success('¡Gracias por calificar al productor!');
      setReviewOrder(null);
      setComment('');
      setRatingValue(5);
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo enviar la calificación.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const activeOrders = orders.filter((o) => o.status !== 'DELIVERED');
  const deliveredOrders = orders.filter((o) => o.status === 'DELIVERED');
  const shownOrders = tab === 'ACTIVE' ? activeOrders : deliveredOrders;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          Seguimiento en tiempo real
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
          Mis pedidos y calificaciones
        </h1>
      </div>

      {/* Segmented tabs */}
      <div className="flex rounded-xl bg-[var(--bg-subtle)] p-1 gap-1 w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'ACTIVE', label: `Activos (${activeOrders.length})` },
            { id: 'DELIVERED', label: `Entregados (${deliveredOrders.length})` },
            { id: 'REVIEWS', label: `Mis calificaciones (${reviews.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              tab === item.id
                ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-xs'
                : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'REVIEWS' ? (
        !loading && reviews.length === 0 ? (
          <EmptyState
            icon={<Star className="w-5 h-5" />}
            title="Aún no has calificado ningún pedido"
            description="Una vez que un pedido llegue a estado Entregado, podrás calificar la frescura de la cosecha y la puntualidad del productor."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--fg-primary)] truncate">
                      {rev.producerFarmName}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {rev.producerMunicipality}, {rev.producerDepartment} · Pedido{' '}
                      <span className="font-mono-tabular">{rev.orderNumber}</span>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[var(--fg-primary)] shrink-0">
                    <Star className="w-3.5 h-3.5 fill-[var(--brand-accent)] text-[var(--brand-accent)]" />
                    {rev.rating}/5
                  </span>
                </div>
                <p className="text-sm text-[var(--fg-secondary)]">{rev.comment}</p>
              </article>
            ))}
          </div>
        )
      ) : !loading && shownOrders.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-5 h-5" />}
          title={tab === 'ACTIVE' ? 'No tienes pedidos activos' : 'Aún no tienes pedidos entregados'}
          description="Cuando compres lotes agrícolas vía PSE, podrás seguir cada etapa logística y el estado de custodia aquí."
          action={
            <Link to="/market">
              <Button>Explorar mercado</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {shownOrders.map((order) => {
            const statusMeta = ORDER_STATUS_META[order.status];
            const escrowMeta = order.escrowStatus ? ESCROW_STATUS_META[order.escrowStatus] : null;
            const currentStepIdx = TIMELINE_STEPS.findIndex((s) => s.key === order.status);

            return (
              <article
                key={order.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)] space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                        {order.orderNumber}
                      </span>
                      <StatusLabel tone={statusMeta.tone} label={statusMeta.label} />
                    </div>
                    <p className="mt-1 text-xs text-[var(--fg-secondary)] truncate">
                      {order.producerFarmName} · {order.producerMunicipality},{' '}
                      {order.producerDepartment}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-mono-tabular text-lg font-bold text-[var(--fg-primary)]">
                      {formatCop(order.totalCop)}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {LOGISTICS_METHOD_LABELS[order.logisticsMethod]}
                    </p>
                  </div>
                </div>

                {/* 4-stage timeline */}
                {order.status !== 'PENDING_PAYMENT' && order.status !== 'CANCELLED' && (
                  <div className="grid grid-cols-4 gap-2">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const reached = idx <= currentStepIdx;
                      return (
                        <div key={step.key} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full ${
                              reached ? 'bg-[var(--brand-primary)]' : 'bg-[var(--border-hairline)]'
                            }`}
                          />
                          <p
                            className={`text-[11px] font-semibold truncate ${
                              reached ? 'text-[var(--fg-primary)]' : 'text-[var(--fg-muted)]'
                            }`}
                          >
                            {step.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <ul className="divide-y divide-[var(--border-hairline)] text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="text-[var(--fg-secondary)] truncate">
                        {item.quantity} × {item.titleSnapshot} ({item.unitLabelSnapshot})
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--fg-primary)] shrink-0">
                        {formatCop(item.lineTotalCop)}
                      </span>
                    </li>
                  ))}
                </ul>

                {order.carrierName && order.trackingNumber && (
                  <p className="text-xs text-[var(--fg-secondary)]">
                    Transportadora: <strong className="text-[var(--fg-primary)]">{order.carrierName}</strong> ·
                    Guía:{' '}
                    <span className="font-mono-tabular font-semibold text-[var(--fg-primary)]">
                      {order.trackingNumber}
                    </span>
                  </p>
                )}

                {order.pickupInstructions && (
                  <p className="flex items-center gap-1.5 text-xs text-[var(--fg-secondary)]">
                    <MapPin className="w-3.5 h-3.5 text-[var(--brand-primary)] shrink-0" />
                    Punto acordado: {order.pickupInstructions}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                    <ShieldCheck className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                    <span>
                      {escrowMeta
                        ? `Custodia Escrow: ${escrowMeta.label}`
                        : order.pseTransaction
                          ? `PSE (${order.pseTransaction.bankName}) · Ref. ${order.pseTransaction.providerReference}`
                          : 'Pago PSE'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {order.status === 'PENDING_PAYMENT' && order.pseTransaction?.paymentUrl && (
                      <a
                        href={order.pseTransaction.paymentUrl}
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-[var(--brand-primary-fg)]"
                      >
                        Completar pago PSE
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {order.status === 'IN_TRANSIT' && (
                      <Button
                        size="sm"
                        loading={confirmingId === order.id}
                        onClick={() => void handleConfirmDelivery(order.id)}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirmar recepción
                      </Button>
                    )}
                    {order.status === 'DELIVERED' && !order.review && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReviewOrder(order);
                          setRatingValue(5);
                          setComment('');
                        }}
                      >
                        <Star className="w-4 h-4" />
                        Calificar compra
                      </Button>
                    )}
                    {order.review && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--status-success)]">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        Calificado ({order.review.rating}/5)
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Rating BottomSheet (strictly DELIVERED) */}
      <BottomSheet
        open={Boolean(reviewOrder)}
        onClose={() => setReviewOrder(null)}
        title="Calificar compra entregada"
        subtitle={
          reviewOrder
            ? `${reviewOrder.producerFarmName} · Pedido ${reviewOrder.orderNumber}`
            : undefined
        }
        footer={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setReviewOrder(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="buyer-review-form"
              className="flex-1"
              loading={submittingReview}
            >
              Enviar calificación
            </Button>
          </div>
        }
      >
        <form id="buyer-review-form" onSubmit={(e) => void handleSubmitReview(e)} className="space-y-5">
          <div>
            <p className="text-[13px] font-semibold text-[var(--fg-secondary)] mb-2">
              Calificación general (1 a 5 estrellas)
            </p>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star} estrella(s)`}
                  onClick={() => setRatingValue(star)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= ratingValue
                        ? 'fill-[var(--brand-accent)] text-[var(--brand-accent)]'
                        : 'text-[var(--fg-muted)]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <Field label="Tu experiencia con la cosecha y la entrega" htmlFor="rev-comment" required>
            <Textarea
              id="rev-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ej. Producto fresco, bien empacado y puntual en la entrega..."
              required
            />
          </Field>
        </form>
      </BottomSheet>
    </div>
  );
}
