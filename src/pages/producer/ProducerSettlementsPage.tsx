import React, { useEffect, useState } from 'react';
import { CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  ESCROW_STATUS_META,
  formatCop,
  type EscrowStatus,
} from '../../domain/constants.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { Button, EmptyState, StatusLabel } from '../../components/ui/Primitives.tsx';

interface SettlementsResponse {
  summary: {
    heldCop: number;
    releasedCop: number;
    paidOutCop: number;
  };
  payoutAccount: {
    payoutBankName: string | null;
    payoutAccountType: string | null;
    payoutAccountLast4: string | null;
    payoutHolderDocument: string | null;
  } | null;
  ledger: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    orderStatus: string;
    grossAmountCop: number;
    platformFeeCop: number;
    netProducerAmountCop: number;
    status: EscrowStatus;
    heldAt: string;
    releasedAt: string | null;
    paidOutAt: string | null;
  }>;
}

export function ProducerSettlementsPage() {
  const { setSettingsOpen } = useAuth();
  const [data, setData] = useState<SettlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await apiFetch<SettlementsResponse>('/api/producer/settlements');
        if (active) setData(res);
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar liquidaciones.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          Custodia financiera (Escrow)
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
          Ventas y liquidaciones
        </h1>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          {
            label: 'Retenido en custodia (HELD)',
            amount: data?.summary.heldCop ?? 0,
            hint: 'Fondos PSE protegidos hasta entrega',
          },
          {
            label: 'Liberado listo para giro',
            amount: data?.summary.releasedCop ?? 0,
            hint: 'Pedidos en estado Entregado',
          },
          {
            label: 'Liquidado histórico',
            amount: data?.summary.paidOutCop ?? 0,
            hint: 'Transferido a tu cuenta registrada',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)]"
          >
            <p className="text-xs font-semibold text-[var(--fg-secondary)]">{card.label}</p>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[var(--fg-primary)]">
              {loading ? '—' : formatCop(card.amount)}
            </p>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">{card.hint}</p>
          </div>
        ))}
      </div>

      {/* Payout Account Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-start gap-3">
          <CreditCard className="w-5 h-5 text-[var(--brand-primary)] mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-bold text-[var(--fg-primary)]">Cuenta destino de cobro</p>
            {data?.payoutAccount?.payoutAccountLast4 ? (
              <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
                {data.payoutAccount.payoutBankName} ({data.payoutAccount.payoutAccountType}) · ••••{' '}
                <span className="font-mono-tabular font-semibold">
                  {data.payoutAccount.payoutAccountLast4}
                </span>{' '}
                · Titular: {data.payoutAccount.payoutHolderDocument}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">
                Sin cuenta bancaria o billetera registrada. Configúrala para recibir tus giros.
              </p>
            )}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
          Actualizar cuenta
        </Button>
      </div>

      {/* Real Escrow Ledger */}
      {!loading && (data?.ledger.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="Sin movimientos en tu libro de custodia"
          description="Cada pago PSE confirmado genera un registro real aquí con comisión transparente (4%) y liberación automática al entregarse el pedido."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--fg-muted)]">
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Bruto</th>
                <th className="px-4 py-3">Comisión (4%)</th>
                <th className="px-4 py-3">Neto productor</th>
                <th className="px-4 py-3">Estado Escrow</th>
                <th className="px-4 py-3">Fecha retención</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {(data?.ledger ?? []).map((row) => {
                const meta = ESCROW_STATUS_META[row.status];
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3.5 font-mono-tabular font-semibold text-[var(--fg-primary)]">
                      {row.orderNumber}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-[var(--fg-secondary)]">
                      {formatCop(row.grossAmountCop)}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-[var(--fg-muted)]">
                      -{formatCop(row.platformFeeCop)}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular font-bold text-[var(--fg-primary)]">
                      {formatCop(row.netProducerAmountCop)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusLabel tone={meta.tone} label={meta.label} />
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs text-[var(--fg-muted)]">
                      {new Date(row.heldAt).toLocaleDateString('es-CO')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-start gap-2.5 text-xs text-[var(--fg-muted)]">
        <ShieldCheck className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
        <span>
          Los pagos confirmados vía webhook PSE se custodian de forma atómica en PostgreSQL y se
          liberan automáticamente al confirmarse la entrega del pedido.
        </span>
      </div>
    </div>
  );
}
