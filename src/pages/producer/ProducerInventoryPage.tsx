import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ImagePlus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AGRICULTURAL_CATEGORIES,
  formatCop,
  UNIT_LABELS,
} from '../../domain/constants.ts';
import { apiFetch, ApiError, uploadImageFile } from '../../lib/api.ts';
import {
  BottomSheet,
  Button,
  EmptyState,
  Field,
  Input,
  ProductMedia,
  Select,
  StatusLabel,
  Textarea,
} from '../../components/ui/Primitives.tsx';

interface ProducerProduct {
  id: string;
  title: string;
  category: string;
  description: string;
  unitLabel: string;
  priceCop: number;
  stockQuantity: number;
  harvestDate: string | null;
  imageUrls: string[];
  supportsLocalDelivery: boolean;
  supportsExternalCarrier: boolean;
  supportsPickupPoint: boolean;
  pickupPointSummary: string | null;
  localDeliveryFeeCop: number;
  carrierFeeCop: number;
  status: 'ACTIVE' | 'PAUSED' | 'OUT_OF_STOCK';
}

const EMPTY_FORM = {
  title: '',
  category: AGRICULTURAL_CATEGORIES[0] as string,
  description: '',
  unitLabel: UNIT_LABELS[0] as string,
  priceCop: '',
  stockQuantity: '',
  harvestDate: '',
  imageUrls: [] as string[],
  supportsLocalDelivery: true,
  supportsExternalCarrier: true,
  supportsPickupPoint: false,
  pickupPointSummary: '',
  localDeliveryFeeCop: '12000',
  carrierFeeCop: '18000',
  status: 'ACTIVE' as 'ACTIVE' | 'PAUSED',
};

export function ProducerInventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<ProducerProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED' | 'OUT_OF_STOCK'>('ALL');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ products: ProducerProduct[] }>('/api/producer/products');
      setProducts(res.products);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar tus lotes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingId(null);
      setForm(EMPTY_FORM);
      setSheetOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const openCreateSheet = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSheetOpen(true);
  };

  const openEditSheet = (p: ProducerProduct) => {
    setEditingId(p.id);
    setForm({
      title: p.title,
      category: p.category,
      description: p.description,
      unitLabel: p.unitLabel,
      priceCop: String(p.priceCop),
      stockQuantity: String(p.stockQuantity),
      harvestDate: p.harvestDate || '',
      imageUrls: p.imageUrls || [],
      supportsLocalDelivery: p.supportsLocalDelivery,
      supportsExternalCarrier: p.supportsExternalCarrier,
      supportsPickupPoint: p.supportsPickupPoint,
      pickupPointSummary: p.pickupPointSummary || '',
      localDeliveryFeeCop: String(p.localDeliveryFeeCop),
      carrierFeeCop: String(p.carrierFeeCop),
      status: p.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    });
    setSheetOpen(true);
  };

  const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (form.imageUrls.length >= 4) {
      toast.error('Máximo 4 fotografías por lote.');
      return;
    }
    try {
      setUploadingImage(true);
      const uploaded = await uploadImageFile(file, 'products');
      setForm((prev) => ({ ...prev, imageUrls: [...prev.imageUrls, uploaded.url] }));
      toast.success('Fotografía validada y cargada.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible subir la fotografía.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: form.title.trim(),
      category: form.category,
      description: form.description.trim(),
      unitLabel: form.unitLabel,
      priceCop: Number(form.priceCop),
      stockQuantity: Number(form.stockQuantity),
      harvestDate: form.harvestDate.trim() || null,
      imageUrls: form.imageUrls,
      supportsLocalDelivery: form.supportsLocalDelivery,
      supportsExternalCarrier: form.supportsExternalCarrier,
      supportsPickupPoint: form.supportsPickupPoint,
      pickupPointSummary: form.supportsPickupPoint ? form.pickupPointSummary.trim() : null,
      localDeliveryFeeCop: form.supportsLocalDelivery ? Number(form.localDeliveryFeeCop || 0) : 0,
      carrierFeeCop: form.supportsExternalCarrier ? Number(form.carrierFeeCop || 0) : 0,
      status: form.status,
    };

    try {
      setSaving(true);
      if (editingId) {
        await apiFetch(`/api/producer/products/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Lote agrícola actualizado.');
      } else {
        await apiFetch('/api/producer/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Lote publicado en el mercado.');
      }
      setSheetOpen(false);
      await fetchProducts();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible guardar el lote.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Seguro que deseas eliminar este lote agrícola? Esta acción no se puede deshacer.')) {
      return;
    }
    try {
      await apiFetch(`/api/producer/products/${id}`, { method: 'DELETE' });
      toast.success('Lote eliminado.');
      await fetchProducts();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible eliminar el lote.');
    }
  };

  const filtered = products.filter((p) => {
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.unitLabel.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            Inventario real
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
            Mis lotes y productos
          </h1>
        </div>
        <Button onClick={openCreateSheet} data-testid="new-lot-button">
          <Plus className="w-4 h-4" />
          Publicar lote
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--fg-muted)]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar lote por nombre o categoría..."
            className="pl-10"
          />
        </div>
        <div className="flex rounded-xl bg-[var(--bg-subtle)] p-1 gap-1 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'Todos' },
              { id: 'ACTIVE', label: 'Activos' },
              { id: 'PAUSED', label: 'Pausados' },
              { id: 'OUT_OF_STOCK', label: 'Agotados' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-xs'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {!loading && filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="w-5 h-5" />}
          title={products.length === 0 ? 'Aún no has publicado lotes agrícolas' : 'Sin coincidencias'}
          description={
            products.length === 0
              ? 'Publica tu primera cosecha con precio en COP, inventario real y opciones de logística híbrida.'
              : 'Prueba ajustando el texto de búsqueda o el estado del inventario.'
          }
          action={
            products.length === 0 ? (
              <Button onClick={openCreateSheet}>
                <Plus className="w-4 h-4" />
                Publicar mi primer lote
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const statusTone =
              p.status === 'ACTIVE' ? 'success' : p.status === 'PAUSED' ? 'neutral' : 'danger';
            const statusText =
              p.status === 'ACTIVE' ? 'Activo' : p.status === 'PAUSED' ? 'Pausado' : 'Sin stock';
            const logisticsList = [
              p.supportsLocalDelivery ? 'Propio' : null,
              p.supportsExternalCarrier ? 'Transportadora' : null,
              p.supportsPickupPoint ? 'Punto acordado' : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <article
                key={p.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-surface)]"
              >
                <ProductMedia src={p.imageUrls[0]} alt={p.title} />
                <div className="flex flex-1 flex-col p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                        {p.category}
                      </p>
                      <h2 className="mt-0.5 text-base font-bold text-[var(--fg-primary)] line-clamp-2">
                        {p.title}
                      </h2>
                    </div>
                    <StatusLabel tone={statusTone} label={statusText} />
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <div>
                      <p className="font-mono-tabular text-lg font-bold text-[var(--fg-primary)]">
                        {formatCop(p.priceCop)}
                      </p>
                      <p className="text-xs text-[var(--fg-muted)]">por {p.unitLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                        {p.stockQuantity} und.
                      </p>
                      <p className="text-xs text-[var(--fg-muted)]">en inventario</p>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--fg-secondary)] line-clamp-1">
                    Logística: {logisticsList}
                  </p>

                  <div className="mt-auto flex items-center gap-2 pt-2">
                    <Button variant="outline" size="sm" fullWidth onClick={() => openEditSheet(p)}>
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Eliminar ${p.title}`}
                      onClick={() => void handleDelete(p.id)}
                    >
                      <Trash2 className="w-4 h-4 text-[var(--status-danger)]" />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Lot BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingId ? 'Editar lote agrícola' : 'Publicar nuevo lote'}
        subtitle="El inventario se descuenta atómicamente en PostgreSQL al confirmarse el pago PSE."
        footer={
          <div className="flex gap-2.5">
            <Button variant="outline" onClick={() => setSheetOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="producer-lot-form"
              className="flex-1"
              loading={saving}
              data-testid="save-lot-button"
            >
              {editingId ? 'Guardar cambios' : 'Publicar lote'}
            </Button>
          </div>
        }
      >
        <form id="producer-lot-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <Field label="Nombre del producto / lote" htmlFor="lot-title" required>
            <Input
              id="lot-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Ej. Café Castillo Lavado Altura 1.850 m"
              required
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Categoría" htmlFor="lot-category" required>
              <Select
                id="lot-category"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {AGRICULTURAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Unidad de venta" htmlFor="lot-unit" required>
              <Select
                id="lot-unit"
                value={form.unitLabel}
                onChange={(e) => setForm((f) => ({ ...f, unitLabel: e.target.value }))}
              >
                {UNIT_LABELS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Precio unitario (COP)" htmlFor="lot-price" required>
              <Input
                id="lot-price"
                type="number"
                min={500}
                step={100}
                value={form.priceCop}
                onChange={(e) => setForm((f) => ({ ...f, priceCop: e.target.value }))}
                placeholder="45000"
                required
              />
            </Field>
            <Field label="Stock disponible" htmlFor="lot-stock" required>
              <Input
                id="lot-stock"
                type="number"
                min={0}
                step={1}
                value={form.stockQuantity}
                onChange={(e) => setForm((f) => ({ ...f, stockQuantity: e.target.value }))}
                placeholder="30"
                required
              />
            </Field>
            <Field label="Fecha de cosecha" htmlFor="lot-harvest">
              <Input
                id="lot-harvest"
                type="date"
                value={form.harvestDate}
                onChange={(e) => setForm((f) => ({ ...f, harvestDate: e.target.value }))}
              />
            </Field>
          </div>

          <Field label="Descripción de cosecha y calidad" htmlFor="lot-desc" required>
            <Textarea
              id="lot-desc"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Detalla variedad, grado de maduración, empaque y fecha estimada de despacho..."
              required
            />
          </Field>

          {/* Image uploader */}
          <div className="space-y-2">
            <label className="block text-[13px] font-semibold text-[var(--fg-secondary)]">
              Fotografías reales del lote (máx. 4 · JPEG, PNG o WebP hasta 5 MB)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {form.imageUrls.map((url, idx) => (
                <div
                  key={url + idx}
                  className="relative h-20 w-24 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                >
                  <img src={url} alt={`Lote ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label="Quitar fotografía"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        imageUrls: f.imageUrls.filter((_, i) => i !== idx),
                      }))
                    }
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {form.imageUrls.length < 4 && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleUploadProductPhoto(e)}
                    className="hidden"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    loading={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="w-4 h-4" />
                    Subir foto
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Hybrid Logistics */}
          <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-secondary)]">
              Logística híbrida habilitada
            </p>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.supportsLocalDelivery}
                onChange={(e) =>
                  setForm((f) => ({ ...f, supportsLocalDelivery: e.target.checked }))
                }
                className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
              />
              <div className="flex-1 space-y-2">
                <span className="block text-sm font-semibold text-[var(--fg-primary)]">
                  Envío propio / entrega local
                </span>
                {form.supportsLocalDelivery && (
                  <Input
                    type="number"
                    min={0}
                    step={500}
                    value={form.localDeliveryFeeCop}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, localDeliveryFeeCop: e.target.value }))
                    }
                    placeholder="Costo envío local (COP)"
                    aria-label="Costo de envío local en COP"
                  />
                )}
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.supportsExternalCarrier}
                onChange={(e) =>
                  setForm((f) => ({ ...f, supportsExternalCarrier: e.target.checked }))
                }
                className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
              />
              <div className="flex-1 space-y-2">
                <span className="block text-sm font-semibold text-[var(--fg-primary)]">
                  Transportadora externa (Servientrega, Coordinadora, Inter Rapidísimo)
                </span>
                {form.supportsExternalCarrier && (
                  <Input
                    type="number"
                    min={0}
                    step={500}
                    value={form.carrierFeeCop}
                    onChange={(e) => setForm((f) => ({ ...f, carrierFeeCop: e.target.value }))}
                    placeholder="Tarifa estimada transportadora (COP)"
                    aria-label="Costo de envío por transportadora en COP"
                  />
                )}
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.supportsPickupPoint}
                onChange={(e) => setForm((f) => ({ ...f, supportsPickupPoint: e.target.checked }))}
                className="mt-1 h-4 w-4 accent-[var(--brand-primary)]"
              />
              <div className="flex-1 space-y-2">
                <span className="block text-sm font-semibold text-[var(--fg-primary)]">
                  Recogida en punto acordado (sin costo de envío)
                </span>
                {form.supportsPickupPoint && (
                  <Input
                    value={form.pickupPointSummary}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, pickupPointSummary: e.target.value }))
                    }
                    placeholder="Punto público (ej. Plaza de mercado municipal, sábados 8 a.m.)"
                    required
                  />
                )}
              </div>
            </label>
          </div>

          {editingId && (
            <Field label="Estado de publicación" htmlFor="lot-status">
              <Select
                id="lot-status"
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as 'ACTIVE' | 'PAUSED' }))
                }
              >
                <option value="ACTIVE">Activo en catálogo</option>
                <option value="PAUSED">Pausado (oculto temporalmente)</option>
              </Select>
            </Field>
          )}
        </form>
      </BottomSheet>
    </div>
  );
}
