import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  CreditCard,
  KeyRound,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, type SessionUser } from '../../context/AuthContext.tsx';
import { useTheme, type ThemePreference } from '../../context/ThemeContext.tsx';
import {
  COLOMBIA_DEPARTMENTS,
  COLOMBIA_PAYOUT_INSTITUTIONS,
} from '../../domain/constants.ts';
import { apiFetch, ApiError, uploadImageFile } from '../../lib/api.ts';
import { PWAInstallButton } from '../pwa/PWAControls.tsx';
import {
  Avatar,
  BottomSheet,
  Button,
  Field,
  Input,
  OtpInput,
  Select,
  Textarea,
} from '../ui/Primitives.tsx';

type SettingsSection = 'profile' | 'finance' | 'security';

export function ProfileSettingsDrawer({
  forceOpen = false,
  onCloseOverride,
}: {
  forceOpen?: boolean;
  onCloseOverride?: () => void;
}) {
  const { user, settingsOpen, setSettingsOpen, updateLocalUser, refreshUser, logout } = useAuth();
  const { preference, setThemePreference } = useTheme();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const open = forceOpen || settingsOpen;
  const handleClose = () => {
    if (onCloseOverride) {
      onCloseOverride();
    } else {
      setSettingsOpen(false);
    }
  };

  const [section, setSection] = useState<SettingsSection>('profile');

  // Profile fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [farmOrBrandName, setFarmOrBrandName] = useState('');
  const [department, setDepartment] = useState<string>(COLOMBIA_DEPARTMENTS[0]);
  const [municipality, setMunicipality] = useState('');
  const [bio, setBio] = useState('');
  const [pickupNotes, setPickupNotes] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Producer payout fields
  const [payoutBankName, setPayoutBankName] = useState<string>(COLOMBIA_PAYOUT_INSTITUTIONS[0]);
  const [payoutAccountType, setPayoutAccountType] = useState<'AHORROS' | 'CORRIENTE' | 'NEQUI' | 'DAVIPLATA'>('AHORROS');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [payoutHolderDocument, setPayoutHolderDocument] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  // Security & 2FA
  const [twoFaChallengeId, setTwoFaChallengeId] = useState<string | null>(null);
  const [twoFaTargetEnable, setTwoFaTargetEnable] = useState<boolean>(false);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!user || !open) return;
    setFullName(user.fullName || '');
    setPhone(user.phone || '');
    if (user.producerProfile) {
      setFarmOrBrandName(user.producerProfile.farmOrBrandName || '');
      setDepartment(user.producerProfile.department || COLOMBIA_DEPARTMENTS[0]);
      setMunicipality(user.producerProfile.municipality || '');
      setBio(user.producerProfile.bio || '');
      setPickupNotes(user.producerProfile.pickupNotes || '');
      if (user.producerProfile.payoutBankName) {
        setPayoutBankName(user.producerProfile.payoutBankName);
      }
      if (
        user.producerProfile.payoutAccountType === 'AHORROS' ||
        user.producerProfile.payoutAccountType === 'CORRIENTE' ||
        user.producerProfile.payoutAccountType === 'NEQUI' ||
        user.producerProfile.payoutAccountType === 'DAVIPLATA'
      ) {
        setPayoutAccountType(user.producerProfile.payoutAccountType);
      }
      setPayoutHolderDocument(user.producerProfile.payoutHolderDocument || '');
    }
  }, [user, open]);

  if (!user) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingAvatar(true);
      const uploaded = await uploadImageFile(file, 'avatars');
      const res = await apiFetch<{ user: SessionUser }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: uploaded.url }),
      });
      updateLocalUser(res.user);
      toast.success('Foto de perfil actualizada.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo subir la fotografía.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingProfile(true);
      const payload: Record<string, unknown> = {
        fullName,
        phone,
      };
      if (user.role === 'PRODUCER') {
        payload.farmOrBrandName = farmOrBrandName;
        payload.department = department;
        payload.municipality = municipality;
        payload.bio = bio;
        payload.pickupNotes = pickupNotes;
      }
      const res = await apiFetch<{ user: SessionUser }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      updateLocalUser(res.user);
      toast.success('Perfil guardado correctamente.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible guardar el perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setThemePreference(next);
    try {
      const res = await apiFetch<{ user: SessionUser }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ themePreference: next }),
      });
      updateLocalUser(res.user);
      toast.success('Tema visual guardado en tu cuenta.');
    } catch {
      // Theme still applied locally
    }
  };

  const handleSavePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingPayout(true);
      await apiFetch('/api/account/payout', {
        method: 'PATCH',
        body: JSON.stringify({
          payoutBankName,
          payoutAccountType,
          payoutAccountNumber,
          payoutHolderDocument,
        }),
      });
      setPayoutAccountNumber('');
      await refreshUser();
      toast.success('Cuenta de cobro guardada y cifrada correctamente.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Error al actualizar cuenta de cobro.');
    } finally {
      setSavingPayout(false);
    }
  };

  const handleRequestTwoFaToggle = async () => {
    const nextEnable = !user.twoFactorEnabled;
    try {
      setTwoFaBusy(true);
      const res = await apiFetch<{ challengeId: string }>('/api/auth/2fa/request-toggle', {
        method: 'POST',
        body: JSON.stringify({ enable: nextEnable }),
      });
      setTwoFaChallengeId(res.challengeId);
      setTwoFaTargetEnable(nextEnable);
      setTwoFaCode('');
      toast.success('Enviamos un código de 6 dígitos a tu correo electrónico.');
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'No fue posible enviar el código 2FA por correo.',
      );
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleConfirmTwoFaToggle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFaChallengeId) return;
    try {
      setTwoFaBusy(true);
      await apiFetch('/api/auth/2fa/confirm-toggle', {
        method: 'POST',
        body: JSON.stringify({ challengeId: twoFaChallengeId, code: twoFaCode }),
      });
      await refreshUser();
      setTwoFaChallengeId(null);
      setTwoFaCode('');
      toast.success(
        twoFaTargetEnable
          ? 'Verificación en dos pasos (2FA) activada.'
          : 'Verificación en dos pasos (2FA) desactivada.',
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Código 2FA inválido.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingPassword(true);
      await apiFetch('/api/account/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Contraseña actualizada. Tus otras sesiones han sido revocadas.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Sesión cerrada correctamente.');
    navigate('/auth/login', { replace: true });
  };

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      variant="drawer"
      title="Perfil y Configuración"
      subtitle={`${user.email} · Cuenta ${user.role === 'PRODUCER' ? 'Productor (inmutable)' : 'Comprador (inmutable)'}`}
      footer={
        <Button variant="destructive" fullWidth onClick={() => void handleLogout()}>
          <LogOut className="w-4 h-4" />
          Cerrar sesión
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Segmented section navigation */}
        <div
          role="tablist"
          aria-label="Secciones de configuración"
          className="grid grid-cols-3 rounded-xl bg-[var(--bg-subtle)] p-1 gap-1"
        >
          {(
            [
              { id: 'profile', label: 'Perfil', Icon: User },
              {
                id: 'finance',
                label: user.role === 'PRODUCER' ? 'Cobros' : 'Entrega',
                Icon: user.role === 'PRODUCER' ? CreditCard : MapPin,
              },
              { id: 'security', label: 'Seguridad', Icon: ShieldCheck },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                section === id
                  ? 'bg-[var(--bg-elevated)] text-[var(--fg-primary)] shadow-xs'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* SECTION 1: PROFILE + APPEARANCE + PWA */}
        {section === 'profile' && (
          <div className="space-y-6">
            <div className="flex items-center gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <Avatar src={user.avatarUrl} name={user.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--fg-primary)] truncate">
                  {user.fullName}
                </p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Foto JPEG, PNG o WebP (máx. 5 MB)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleAvatarUpload(e)}
                  className="hidden"
                />
                <div className="mt-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Cambiar foto
                  </Button>
                </div>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <Field label="Nombre completo" htmlFor="cfg-fullname" required>
                <Input
                  id="cfg-fullname"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </Field>
              <Field label="Teléfono de contacto" htmlFor="cfg-phone">
                <Input
                  id="cfg-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="300 000 0000"
                />
              </Field>

              {user.role === 'PRODUCER' && (
                <>
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--fg-secondary)]">
                    <strong className="text-[var(--fg-primary)]">Privacidad territorial:</strong>{' '}
                    Nunca solicitamos ni publicamos tu dirección exacta. Los compradores solo ven tu
                    departamento y municipio.
                  </div>
                  <Field label="Nombre de finca o marca" htmlFor="cfg-farm" required>
                    <Input
                      id="cfg-farm"
                      value={farmOrBrandName}
                      onChange={(e) => setFarmOrBrandName(e.target.value)}
                      required
                    />
                  </Field>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Departamento" htmlFor="cfg-dept" required>
                      <Select
                        id="cfg-dept"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                      >
                        {COLOMBIA_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Ciudad / Municipio" htmlFor="cfg-muni" required>
                      <Input
                        id="cfg-muni"
                        value={municipality}
                        onChange={(e) => setMunicipality(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <Field
                    label="Descripción de tu producción"
                    htmlFor="cfg-bio"
                    hint="Visible en el detalle de tus lotes."
                  >
                    <Textarea
                      id="cfg-bio"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Ej. Cultivo familiar de altura sin intermediarios..."
                    />
                  </Field>
                  <Field
                    label="Punto público de recogida (opcional)"
                    htmlFor="cfg-pickup"
                    hint="Solo referencia pública (ej. Plaza principal del municipio)."
                  >
                    <Input
                      id="cfg-pickup"
                      value={pickupNotes}
                      onChange={(e) => setPickupNotes(e.target.value)}
                      placeholder="Ej. Parque principal, sábados 7 a.m. - 12 m."
                    />
                  </Field>
                </>
              )}

              <Button type="submit" fullWidth loading={savingProfile}>
                Guardar cambios de perfil
              </Button>
            </form>

            {/* Persistent Theme Switcher */}
            <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-5">
              <p className="text-[13px] font-semibold text-[var(--fg-secondary)]">
                Apariencia (persistente)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'light', label: 'Claro', Icon: Sun },
                    { id: 'dark', label: 'Oscuro', Icon: Moon },
                    { id: 'system', label: 'Sistema', Icon: Monitor },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`theme-option-${id}`}
                    onClick={() => void handleThemeChange(id)}
                    className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      preference === id
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Installable PWA Control */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-5">
              <p className="text-[13px] font-semibold text-[var(--fg-secondary)]">
                Aplicación móvil (PWA)
              </p>
              <PWAInstallButton />
            </div>
          </div>
        )}

        {/* SECTION 2: PRODUCER PAYOUT OR BUYER ADDRESSES/PSE */}
        {section === 'finance' && user.role === 'PRODUCER' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                Cuenta registrada para liquidaciones Escrow
              </p>
              {user.producerProfile?.payoutAccountLast4 ? (
                <div className="mt-2 space-y-1">
                  <p className="text-sm font-bold text-[var(--fg-primary)]">
                    {user.producerProfile.payoutBankName} · {user.producerProfile.payoutAccountType}
                  </p>
                  <p className="font-mono-tabular text-xs text-[var(--fg-secondary)]">
                    Cuenta terminada en •••• {user.producerProfile.payoutAccountLast4} · Doc:{' '}
                    {user.producerProfile.payoutHolderDocument}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-[var(--fg-secondary)]">
                  Aún no has registrado una cuenta bancaria o billetera (Nequi / Daviplata) para
                  recibir pagos liberados.
                </p>
              )}
            </div>

            <form onSubmit={(e) => void handleSavePayout(e)} className="space-y-4">
              <Field label="Entidad bancaria o billetera" htmlFor="pay-bank" required>
                <Select
                  id="pay-bank"
                  value={payoutBankName}
                  onChange={(e) => setPayoutBankName(e.target.value)}
                >
                  {COLOMBIA_PAYOUT_INSTITUTIONS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tipo de cuenta" htmlFor="pay-type" required>
                <Select
                  id="pay-type"
                  value={payoutAccountType}
                  onChange={(e) =>
                    setPayoutAccountType(
                      e.target.value as 'AHORROS' | 'CORRIENTE' | 'NEQUI' | 'DAVIPLATA',
                    )
                  }
                >
                  <option value="AHORROS">Cuenta de Ahorros</option>
                  <option value="CORRIENTE">Cuenta Corriente</option>
                  <option value="NEQUI">Nequi</option>
                  <option value="DAVIPLATA">Daviplata</option>
                </Select>
              </Field>
              <Field
                label="Número de cuenta o celular"
                htmlFor="pay-num"
                hint="Se almacena cifrado en servidor (AES-256-GCM)."
                required
              >
                <Input
                  id="pay-num"
                  inputMode="numeric"
                  value={payoutAccountNumber}
                  onChange={(e) => setPayoutAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="Solo dígitos (6 a 22)"
                  required
                />
              </Field>
              <Field label="Documento del titular (CC / NIT)" htmlFor="pay-doc" required>
                <Input
                  id="pay-doc"
                  value={payoutHolderDocument}
                  onChange={(e) => setPayoutHolderDocument(e.target.value)}
                  placeholder="Número de identificación"
                  required
                />
              </Field>
              <Button type="submit" fullWidth loading={savingPayout}>
                Guardar cuenta de cobro
              </Button>
            </form>
          </div>
        )}

        {section === 'finance' && user.role === 'BUYER' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[var(--fg-primary)]">
                Direcciones de entrega en mapa
              </h3>
              <p className="text-xs text-[var(--fg-secondary)] leading-relaxed">
                Administra tus puntos exactos en el mapa y referencias para entregas locales o por
                transportadora.
              </p>
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  handleClose();
                  navigate('/addresses');
                }}
              >
                <MapPin className="w-4 h-4" />
                Administrar mis direcciones
              </Button>
            </div>

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
              <h3 className="text-sm font-bold text-[var(--fg-primary)]">
                Pagos protegidos con PSE y custodia (Escrow)
              </h3>
              <p className="text-xs text-[var(--fg-secondary)] leading-relaxed">
                Tus compras se procesan exclusivamente mediante PSE sin almacenar claves bancarias.
                El dinero permanece retenido en custodia hasta que el pedido llega a estado
                Entregado.
              </p>
            </div>
          </div>
        )}

        {/* SECTION 3: 2FA EMAIL OTP + PASSWORD */}
        {section === 'security' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--fg-primary)]">
                    Verificación en dos pasos (2FA por correo)
                  </h3>
                  <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                    Solicita un código OTP de 6 dígitos enviado a{' '}
                    <span className="font-semibold text-[var(--fg-primary)]">{user.email}</span>{' '}
                    (vigencia 5 minutos, máx. 5 intentos).
                  </p>
                </div>
                <span
                  className={`text-xs font-bold shrink-0 ${
                    user.twoFactorEnabled
                      ? 'text-[var(--status-success)]'
                      : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {user.twoFactorEnabled ? 'Activo' : 'Inactivo'}
                </span>
              </div>

              {!twoFaChallengeId ? (
                <Button
                  variant={user.twoFactorEnabled ? 'outline' : 'primary'}
                  fullWidth
                  loading={twoFaBusy}
                  onClick={() => void handleRequestTwoFaToggle()}
                >
                  <ShieldCheck className="w-4 h-4" />
                  {user.twoFactorEnabled ? 'Desactivar 2FA por correo' : 'Activar 2FA por correo'}
                </Button>
              ) : (
                <form onSubmit={(e) => void handleConfirmTwoFaToggle(e)} className="space-y-3 pt-2">
                  <p className="text-xs font-medium text-[var(--fg-secondary)]">
                    Ingresa el código de 6 dígitos enviado a tu correo para confirmar:
                  </p>
                  <OtpInput value={twoFaCode} onChange={setTwoFaCode} disabled={twoFaBusy} />
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      className="flex-1"
                      loading={twoFaBusy}
                      disabled={twoFaCode.length !== 6}
                    >
                      Confirmar código
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setTwoFaChallengeId(null);
                        setTwoFaCode('');
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="space-y-4 border-t border-[var(--border-hairline)] pt-5"
            >
              <h3 className="text-sm font-bold text-[var(--fg-primary)] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--fg-secondary)]" aria-hidden="true" />
                Cambiar contraseña
              </h3>
              <Field label="Contraseña actual" htmlFor="sec-cur-pass" required>
                <Input
                  id="sec-cur-pass"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </Field>
              <Field
                label="Nueva contraseña"
                htmlFor="sec-new-pass"
                hint="Mínimo 8 caracteres."
                required
              >
                <Input
                  id="sec-new-pass"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" variant="secondary" fullWidth loading={savingPassword}>
                Actualizar contraseña
              </Button>
            </form>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
