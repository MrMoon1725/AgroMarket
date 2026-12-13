import React, { useCallback, useEffect, useState } from 'react';
import { Check, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext.tsx';
import { COLOMBIA_DEPARTMENTS } from '../../domain/constants.ts';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { FreeMapPinPicker } from '../../components/maps/FreeMapPinPicker.tsx';
import {
  BottomSheet,
  Button,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
} from '../../components/ui/Primitives.tsx';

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

const DEFAULT_LAT = 4.711;
const DEFAULT_LNG = -74.0721;

export function BuyerAddressesPage() {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState<BuyerAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [label, setLabel] = useState('Casa');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [department, setDepartment] = useState<string>('Bogotá D.C.');
  const [municipality, setMunicipality] = useState('Bogotá');
  const [formattedAddress, setFormattedAddress] = useState('');
  const [referenceNotes, setReferenceNotes] = useState('');
  const [latitude, setLatitude] = useState(DEFAULT_LAT);
  const [longitude, setLongitude] = useState(DEFAULT_LNG);
  const [isDefault, setIsDefault] = useState(true);

  const loadAddresses = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ addresses: BuyerAddress[] }>('/api/buyer/addresses');
      setAddresses(res.addresses);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible cargar tus direcciones.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const openCreate = () => {
    setEditingId(null);
    setLabel('Casa');
    setRecipientName(user?.fullName || '');
    setRecipientPhone(user?.phone || '');
    setDepartment('Bogotá D.C.');
    setMunicipality('Bogotá');
    setFormattedAddress('');
    setReferenceNotes('');
    setLatitude(DEFAULT_LAT);
    setLongitude(DEFAULT_LNG);
    setIsDefault(addresses.length === 0);
    setSheetOpen(true);
  };

  const openEdit = (addr: BuyerAddress) => {
    setEditingId(addr.id);
    setLabel(addr.label);
    setRecipientName(addr.recipientName);
    setRecipientPhone(addr.recipientPhone);
    setDepartment(addr.department);
    setMunicipality(addr.municipality);
    setFormattedAddress(addr.formattedAddress);
    setReferenceNotes(addr.referenceNotes);
    setLatitude(addr.latitude);
    setLongitude(addr.longitude);
    setIsDefault(addr.isDefault);
    setSheetOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      label: label.trim(),
      recipientName: recipientName.trim(),
      recipientPhone: recipientPhone.trim(),
      department,
      municipality: municipality.trim(),
      formattedAddress: formattedAddress.trim(),
      referenceNotes: referenceNotes.trim(),
      latitude,
      longitude,
      isDefault,
    };

    try {
      setSaving(true);
      if (editingId) {
        await apiFetch(`/api/buyer/addresses/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Dirección actualizada.');
      } else {
        await apiFetch('/api/buyer/addresses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Dirección guardada con coordenadas en el mapa.');
      }
      setSheetOpen(false);
      await loadAddresses();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible guardar la dirección.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Seguro que deseas eliminar esta dirección de entrega?')) {
      return;
    }
    try {
      await apiFetch(`/api/buyer/addresses/${id}`, { method: 'DELETE' });
      toast.success('Dirección eliminada.');
      await loadAddresses();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible eliminar la dirección.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            Geolocalización gratuita con OpenStreetMap
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg-primary)]">
            Mis direcciones de entrega
          </h1>
        </div>
        <Button onClick={openCreate} data-testid="new-address-button">
          <Plus className="w-4 h-4" />
          Nueva dirección
        </Button>
      </div>

      {!loading && addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin className="w-5 h-5" />}
          title="No tienes direcciones guardadas"
          description="Ubica tu punto exacto de entrega en el mapa interactivo y agrega referencias claras para recibir tus pedidos agrícolas sin contratiempos."
          action={
            <Button onClick={openCreate}>
              <MapPin className="w-4 h-4" />
              Ubicar dirección en mapa
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => (
            <article
              key={addr.id}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-surface)] flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[var(--fg-primary)]">{addr.label}</h2>
                  {addr.isDefault && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)]">
                      <Check className="w-3.5 h-3.5" />
                      Predeterminada
                    </span>
                  )}
                </div>
                <p className="text-sm text-[var(--fg-primary)]">{addr.formattedAddress}</p>
                <p className="text-xs text-[var(--fg-secondary)]">
                  {addr.municipality}, {addr.department}
                </p>
                <p className="text-xs text-[var(--fg-muted)]">Ref: {addr.referenceNotes}</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Recibe: {addr.recipientName} · {addr.recipientPhone}
                </p>
                <p className="font-mono-tabular text-[11px] text-[var(--fg-muted)]">
                  Pin GPS: {addr.latitude.toFixed(6)}, {addr.longitude.toFixed(6)}
                </p>
              </div>

              <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                <Button variant="outline" size="sm" fullWidth onClick={() => openEdit(addr)}>
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Eliminar dirección ${addr.label}`}
                  onClick={() => void handleDelete(addr.id)}
                >
                  <Trash2 className="w-4 h-4 text-[var(--status-danger)]" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingId ? 'Editar dirección de entrega' : 'Nueva dirección de entrega'}
        subtitle="Mueve el pin en el mapa para guardar las coordenadas exactas."
        footer={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSheetOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="buyer-address-form"
              className="flex-1"
              loading={saving}
              data-testid="save-address-button"
            >
              Guardar dirección
            </Button>
          </div>
        }
      >
        <form id="buyer-address-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <FreeMapPinPicker
            latitude={latitude}
            longitude={longitude}
            onLocationChange={(next) => {
              setLatitude(next.lat);
              setLongitude(next.lng);
              if (next.formattedAddress) {
                setFormattedAddress(next.formattedAddress);
              }
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Etiqueta" htmlFor="addr-label" required>
              <Input
                id="addr-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej. Casa, Restaurante, Bodega"
                required
              />
            </Field>
            <Field label="Quien recibe" htmlFor="addr-recipient" required>
              <Input
                id="addr-recipient"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Teléfono de entrega" htmlFor="addr-phone" required>
              <Input
                id="addr-phone"
                type="tel"
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                required
              />
            </Field>
            <Field label="Departamento" htmlFor="addr-dept" required>
              <Select
                id="addr-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                {COLOMBIA_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ciudad / Municipio" htmlFor="addr-muni" required>
              <Input
                id="addr-muni"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field label="Dirección exacta" htmlFor="addr-formatted" required>
            <Input
              id="addr-formatted"
              value={formattedAddress}
              onChange={(e) => setFormattedAddress(e.target.value)}
              placeholder="Ej. Calle 72 # 10-34, Apto 402"
              required
            />
          </Field>

          <Field
            label="Referencias de llegada (obligatorio)"
            htmlFor="addr-refs"
            hint="Indica portería, torre, color de fachada o punto de referencia."
            required
          >
            <Textarea
              id="addr-refs"
              value={referenceNotes}
              onChange={(e) => setReferenceNotes(e.target.value)}
              placeholder="Ej. Portería sobre la carrera 10, preguntar por recepción de proveedores."
              required
            />
          </Field>

          <label className="flex items-center gap-2.5 text-sm text-[var(--fg-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
            Usar como dirección predeterminada en checkout
          </label>
        </form>
      </BottomSheet>
    </div>
  );
}
