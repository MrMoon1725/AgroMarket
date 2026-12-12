import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  AGRICULTURAL_CATEGORIES,
  COLOMBIA_DEPARTMENTS,
  formatCop,
} from '../../domain/constants.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import {
  Button,
  EmptyState,
  Input,
  ProductMedia,
  Select,
} from '../../components/ui/Primitives.tsx';

interface CatalogProduct {
  id: string;
  producerId: string;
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
  producerFarmName: string;
  producerDepartment: string;
  producerMunicipality: string;
  producerRatingAvg: number | null;
  producerReviewCount: number;
}

interface ProductDetail extends Omit<CatalogProduct, 'producerRatingAvg' | 'producerReviewCount'> {
  producerBio: string;
}

interface ProductReview {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  buyerName: string;
}

export function BuyerMarketPage() {
  const { refreshCartCount } = useAuth();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [department, setDepartment] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (category) params.set('category', category);
      if (department) params.set('department', department);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch<{ products: CatalogProduct[] }>(`/api/buyer/catalog${qs}`);
      setProducts(res.products);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar el mercado.');
    } finally {
      setLoading(false);
    }
  }, [query, category, department]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  const handleQuickAdd = async (product: CatalogProduct) => {
    try {
      setAddingId(product.id);
      await apiFetch('/api/buyer/cart', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, quantity: 1 }),
      });
      await refreshCartCount();
      toast.success(`"${product.title}" agregado al carrito.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible agregar al carrito.');
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            Cosecha directa del productor
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
            Mercado agrícola
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-secondary)]">
            Compra directamente a productores independientes con pago PSE en custodia hasta la entrega.
          </p>
        </div>
      </div>

      {/* Search & Territorial Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="relative sm:col-span-6">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--fg-muted)]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar café, aguacate, finca o municipio..."
            className="pl-10"
            aria-label="Buscar productos en el mercado"
          />
        </div>
        <div className="sm:col-span-3">
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar por categoría"
          >
            <option value="">Todas las categorías</option>
            {AGRICULTURAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-3">
          <Select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Filtrar por departamento"
          >
            <option value="">Todos los departamentos</option>
            {COLOMBIA_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {!loading && products.length === 0 ? (
        <EmptyState
          icon={<Store className="w-5 h-5" />}
          title="No hay lotes disponibles con estos filtros"
          description="Aquí aparecen únicamente los lotes agrícolas reales publicados por productores activos. Limpia los filtros o vuelve pronto para nuevas cosechas."
          action={
            query || category || department ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery('');
                  setCategory('');
                  setDepartment('');
                }}
              >
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((product) => (
            <article
              key={product.id}
              data-testid={`market-card-${product.id}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-surface)] transition-[border-color] duration-150 hover:border-[var(--border-strong)]"
            >
              <Link to={`/market/${product.id}`} className="block overflow-hidden">
                <ProductMedia
                  src={product.imageUrls[0]}
                  alt={product.title}
                  className="group-hover:[&_img]:scale-[1.03]"
                />
              </Link>

              <div className="flex flex-1 flex-col p-4 space-y-3">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
                    <span className="truncate">{product.category}</span>
                    {product.producerRatingAvg !== null && (
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[var(--fg-primary)] shrink-0">
                        <Star className="w-3.5 h-3.5 fill-[var(--brand-accent)] text-[var(--brand-accent)]" />
                        {product.producerRatingAvg} ({product.producerReviewCount})
                      </span>
                    )}
                  </div>
                  <Link to={`/market/${product.id}`}>
                    <h2 className="mt-1 text-base font-bold text-[var(--fg-primary)] line-clamp-2 hover:text-[var(--brand-primary)] transition-colors">
                      {product.title}
                    </h2>
                  </Link>
                  <p
                    className="mt-1 text-xs font-medium text-[var(--fg-secondary)] truncate"
                    title={product.producerFarmName}
                  >
                    {product.producerFarmName}
                  </p>
                  {/* Strictly Department & Municipality ONLY */}
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--fg-muted)] truncate">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {product.producerMunicipality}, {product.producerDepartment}
                    </span>
                  </p>
                </div>

                <div className="mt-auto flex items-end justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
                  <div>
                    <p className="font-mono-tabular text-lg font-bold text-[var(--fg-primary)]">
                      {formatCop(product.priceCop)}
                    </p>
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      {product.unitLabel} · {product.stockQuantity} disp.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    loading={addingId === product.id}
                    data-testid={`quick-add-${product.id}`}
                    onClick={() => void handleQuickAdd(product)}
                  >
                    <ShoppingBasket className="w-4 h-4" />
                    Agregar
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function BuyerProductDetailPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { refreshCartCount } = useAuth();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [activePhoto, setActivePhoto] = useState(0);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!productId) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await apiFetch<{ product: ProductDetail; reviews: ProductReview[] }>(
          `/api/buyer/catalog/${productId}`,
        );
        if (active) {
          setProduct(res.product);
          setReviews(res.reviews);
          setActivePhoto(0);
          setQty(1);
        }
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Lote no disponible.');
        navigate('/market', { replace: true });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [productId, navigate]);

  if (loading || !product) {
    return (
      <div className="py-16 text-center text-sm text-[var(--fg-secondary)]">
        Cargando detalle del lote agrícola...
      </div>
    );
  }

  const handleAddToCart = async () => {
    try {
      setAdding(true);
      await apiFetch('/api/buyer/cart', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, quantity: qty }),
      });
      await refreshCartCount();
      toast.success(`Agregaste ${qty} × ${product.title} al carrito.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo agregar al carrito.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-8">
      <Link
        to="/market"
        className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver al mercado
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Media Gallery */}
        <div className="lg:col-span-7 space-y-3">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <ProductMedia src={product.imageUrls[activePhoto]} alt={product.title} />
          </div>
          {product.imageUrls.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {product.imageUrls.map((url, idx) => (
                <button
                  key={url + idx}
                  type="button"
                  onClick={() => setActivePhoto(idx)}
                  className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer ${
                    activePhoto === idx
                      ? 'border-[var(--brand-primary)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <img src={url} alt={`${product.title} ${idx + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Description & Producer Region */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--fg-primary)]">Sobre esta cosecha</h2>
            <p className="text-sm text-[var(--fg-secondary)] leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
            {product.producerBio && (
              <div className="border-t border-[var(--border-hairline)] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                  Productor: {product.producerFarmName}
                </p>
                <p className="mt-1 text-sm text-[var(--fg-secondary)]">{product.producerBio}</p>
              </div>
            )}
          </div>
        </div>

        {/* Contiguous Sticky Purchase Module */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-surface)] space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
              {product.category}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--fg-primary)]">
              {product.title}
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-[var(--fg-secondary)]">
              {product.producerFarmName}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
              <MapPin className="w-3.5 h-3.5 text-[var(--brand-primary)] shrink-0" />
              Origen: {product.producerMunicipality}, {product.producerDepartment}
            </p>
            {product.harvestDate && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                Cosecha registrada: {product.harvestDate}
              </p>
            )}
          </div>

          <div className="border-y border-[var(--border-hairline)] py-4">
            <p className="font-mono-tabular text-3xl font-bold text-[var(--fg-primary)]">
              {formatCop(product.priceCop)}
            </p>
            <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
              por {product.unitLabel} ·{' '}
              <span className="font-mono-tabular font-semibold text-[var(--fg-secondary)]">
                {product.stockQuantity} disponibles
              </span>
            </p>
          </div>

          {/* Logistics options */}
          <div className="space-y-2 text-xs text-[var(--fg-secondary)]">
            <p className="font-semibold text-[var(--fg-primary)] flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-[var(--brand-primary)]" />
              Modalidades de entrega disponibles
            </p>
            {product.supportsLocalDelivery && (
              <p>• Envío propio / local ({formatCop(product.localDeliveryFeeCop)})</p>
            )}
            {product.supportsExternalCarrier && (
              <p>• Transportadora externa ({formatCop(product.carrierFeeCop)})</p>
            )}
            {product.supportsPickupPoint && (
              <p>
                • Recogida en punto acordado ($0)
                {product.pickupPointSummary ? ` — ${product.pickupPointSummary}` : ''}
              </p>
            )}
          </div>

          {/* Stock-validated Quantity Stepper */}
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold text-[var(--fg-secondary)]">Cantidad</span>
            <div className="flex items-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
              <button
                type="button"
                aria-label="Disminuir cantidad"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="flex h-11 w-11 items-center justify-center text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] rounded-l-xl cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="min-w-[44px] text-center font-mono-tabular text-sm font-bold text-[var(--fg-primary)]">
                {qty}
              </span>
              <button
                type="button"
                aria-label="Aumentar cantidad"
                onClick={() => setQty((q) => Math.min(product.stockQuantity, q + 1))}
                className="flex h-11 w-11 items-center justify-center text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] rounded-r-xl cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <Button fullWidth size="lg" loading={adding} onClick={() => void handleAddToCart()}>
              <ShoppingBasket className="w-4 h-4" />
              Agregar al carrito · {formatCop(product.priceCop * qty)}
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--fg-muted)]">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
              Pago PSE retenido en custodia hasta entrega confirmada
            </p>
          </div>
        </div>
      </div>

      {/* Real Reviews */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[var(--fg-primary)]">
          Calificaciones recientes del productor ({reviews.length})
        </h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-[var(--fg-muted)]">
            Este productor aún no cuenta con calificaciones de entregas completadas.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--fg-primary)]">{rev.buyerName}</p>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[var(--fg-primary)]">
                    <Star className="w-3.5 h-3.5 fill-[var(--brand-accent)] text-[var(--brand-accent)]" />
                    {rev.rating}/5
                  </span>
                </div>
                <p className="text-sm text-[var(--fg-secondary)]">{rev.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
