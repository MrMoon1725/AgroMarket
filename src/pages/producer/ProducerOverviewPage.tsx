import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Package,
  Plus,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  formatCop,
  LOGISTICS_METHOD_LABELS,
  ORDER_STATUS_META,
  type LogisticsMethod,
  type OrderStatus,
} from '../../domain/constants.ts';
import { apiFetch } from '../../lib/api.ts';
import { Button, EmptyState, StatusLabel } from '../../components/ui/Primitives.tsx';

interface OverviewResponse {
  metrics: {
    confirmedSalesCop: number;
    escrowHeldCop: number;
    escrowReleasedCop: number;
    pendingDispatchesCount: number;
    activeProductsCount: number;
    totalProductsCount: number;
  };
  pendingOrders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    logisticsMethod: LogisticsMethod;
    totalCop: number;
    createdAt: string;
  }>;
  lowStockProducts: Array<{
    id: string;
    title: string;
    unitLabel: string;
    stockQuantity: number;
    status: string;
  }>;
}

export function ProducerOverviewPage() {
  const { user, setSettingsOpen } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await apiFetch<OverviewResponse>('/api/producer/overview');
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Error al cargar resumen.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const farmName = user?.producerProfile?.farmOrBrandName || 'Tu finca';
  const region = user?.producerProfile
    ? `${user.producerProfile.municipality}, ${user.producerProfile.department}`
    : '';
  const hasPayoutAccount = Boolean(user?.producerProfile?.payoutAccountLast4);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            Resumen operativo
          </p>
          <h1
            className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)] truncate"
            title={farmName}
          >
            {farmName}
          </h1>
          {region && (
            <p className="mt-0.5 text-sm text-[var(--fg-secondary)] truncate" title={region}>
              Ubicación pública: {region}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link to="/producer/inventory?new=1">
            <Button variant="primary" size="md">
              <Plus className="w-4 h-4" />
              Publicar lote
            </Button>
          </Link>
        </div>
      </div>

      {!hasPayoutAccount && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-start gap-3">
            <Wallet className="w-5 h-5 text-[var(--brand-primary)] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[var(--fg-primary)]">
                Registra tu cuenta bancaria o billetera para liquidaciones
              </p>
              <p className="text-xs text-[var(--fg-secondary)]">
                Configura Bancolombia, Banco Agrario, Nequi o Daviplata para recibir los fondos
                liberados cuando tus pedidos sean entregados.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
            Configurar cobros
          </Button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          {error}
        </div>
      )}

      {/* Real KPI Grid */}
      <section aria-label="Indicadores reales de operación" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Ventas confirmadas (PSE)',
            value: loading ? '—' : formatCop(data?.metrics.confirmedSalesCop ?? 0),
            detail: 'Pedidos con pago verificado',
            Icon: Wallet,
          },
          {
            label: 'Saldo retenido (Escrow)',
            value: loading ? '—' : formatCop(data?.metrics.escrowHeldCop ?? 0),
            detail: 'Se libera al estado Entregado',
            Icon: ShieldCheck,
          },
          {
            label: 'Despachos pendientes',
            value: loading ? '—' : String(data?.metrics.pendingDispatchesCount ?? 0),
            detail: 'Confirmados o en alistamiento',
            Icon: Truck,
          },
          {
            label: 'Lotes activos',
            value: loading
              ? '—'
              : `${data?.metrics.activeProductsCount ?? 0} / ${data?.metrics.totalProductsCount ?? 0}`,
            detail: 'Disponibles en catálogo',
            Icon: Package,
          },
        ].map(({ label, value, detail, Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--fg-secondary)]">{label}</p>
              <Icon className="w-4 h-4 text-[var(--fg-muted)] shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 font-mono-tabular text-2xl font-bold tracking-tight text-[var(--fg-primary)]">
              {value}
            </p>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">{detail}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending Dispatches */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">
              Pedidos por alistar y despachar
            </h2>
            <Link
              to="/producer/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
            >
              Ver todos <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!loading && (data?.pendingOrders.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Truck className="w-5 h-5" />}
              title="Sin despachos pendientes"
              description="Cuando un comprador complete un pago vía PSE y se confirme el webhook, el pedido aparecerá aquí automáticamente."
              action={
                <Link to="/producer/inventory">
                  <Button variant="secondary" size="sm">
                    Gestionar mis lotes
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              {(data?.pendingOrders ?? []).map((order) => {
                const statusMeta = ORDER_STATUS_META[order.status];
                return (
                  <div
                    key={order.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                        {order.orderNumber}
                      </p>
                      <p className="text-xs text-[var(--fg-secondary)]">
                        {LOGISTICS_METHOD_LABELS[order.logisticsMethod]}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <StatusLabel tone={statusMeta.tone} label={statusMeta.label} />
                      <span className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                        {formatCop(order.totalCop)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Low stock alerts */}
        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">Alertas de inventario</h2>
            <Link
              to="/producer/inventory"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
            >
              Ir a lotes <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!loading && (data?.lowStockProducts.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center">
              <p className="text-sm font-semibold text-[var(--fg-primary)]">
                Sin alertas de bajo inventario
              </p>
              <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                Los lotes con 5 unidades o menos se mostrarán aquí para reposición oportuna.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              {(data?.lowStockProducts ?? []).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--fg-primary)] truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">{item.unitLabel}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[var(--status-warning)] shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {item.stockQuantity} disp.
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
