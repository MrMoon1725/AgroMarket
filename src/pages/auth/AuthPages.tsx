import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Lock,
  ShieldCheck,
  ShoppingBasket,
  Sprout,
  Tractor,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, type TwoFactorChallenge } from '../../context/AuthContext.tsx';
import {
  COLOMBIA_DEPARTMENTS,
  getRoleHomePath,
  type UserRole,
} from '../../domain/constants.ts';
import { ApiError } from '../../lib/api.ts';
import { Button, Field, Input, OtpInput, Select } from '../../components/ui/Primitives.tsx';

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--fg-primary)] flex flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-[460px]">
        <div className="mb-7 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]">
            <Sprout className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-lg font-bold leading-tight text-[var(--fg-primary)]">
              Surco Directo
            </p>
            <p className="text-xs text-[var(--fg-muted)]">
              Comercio agrícola directo con pagos PSE en custodia
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-7 shadow-[var(--shadow-surface)]">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg-primary)]">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--fg-secondary)] leading-relaxed">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const {
    user,
    login,
    verifyLoginOtp,
    signInWithGoogle,
    pendingGoogleOnboarding,
    clearPendingGoogleOnboarding,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 2FA Email OTP state
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Google Sign-In immutable role completion state
  const [googleRole, setGoogleRole] = useState<UserRole>('BUYER');
  const [googlePhone, setGooglePhone] = useState('');
  const [googleFarm, setGoogleFarm] = useState('');
  const [googleDept, setGoogleDept] = useState<string>(COLOMBIA_DEPARTMENTS[0]);
  const [googleMuni, setGoogleMuni] = useState('');

  useEffect(() => {
    if (!challenge) return;
    const updateTimer = () => {
      const rem = Math.max(0, Math.floor((new Date(challenge.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  if (user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await login(email, password);
      if (res.requiresTwoFactor) {
        setChallenge(res.challenge);
        setOtpCode('');
        toast.info(`Enviamos un código de 6 dígitos a ${res.challenge.maskedEmail}.`);
      } else {
        toast.success(`Bienvenido, ${res.user.fullName}.`);
        navigate(getRoleHomePath(res.user.role), { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Error al iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    try {
      setSubmitting(true);
      const loggedUser = await verifyLoginOtp(challenge.challengeId, otpCode);
      toast.success(`Verificación completada. Bienvenido, ${loggedUser.fullName}.`);
      navigate(getRoleHomePath(loggedUser.role), { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Código OTP inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setSubmitting(true);
      const res = await signInWithGoogle();
      if ('redirecting' in res && res.redirecting) {
        toast.info('Redirigiendo a Google para continuar...');
        return;
      }
      if ('cancelled' in res && res.cancelled) {
        return;
      }
      if ('needsRoleSelection' in res && res.needsRoleSelection) {
        return;
      }
      if ('user' in res) {
        toast.success(`Bienvenido, ${res.user.fullName}.`);
        navigate(getRoleHomePath(res.user.role), { replace: true });
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'No fue posible iniciar sesión con Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteGoogleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleOnboarding) return;
    try {
      setSubmitting(true);
      const res = await signInWithGoogle({
        cachedIdToken: pendingGoogleOnboarding.idToken,
        role: googleRole,
        phone: googlePhone,
        ...(googleRole === 'PRODUCER'
          ? {
              farmOrBrandName: googleFarm,
              department: googleDept,
              municipality: googleMuni,
            }
          : {}),
      });
      if ('user' in res) {
        toast.success('Cuenta configurada correctamente.');
        navigate(getRoleHomePath(res.user.role), { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible completar el registro.');
    } finally {
      setSubmitting(false);
    }
  };

  if (challenge) {
    const mins = Math.floor(secondsLeft / 60);
    const secs = String(secondsLeft % 60).padStart(2, '0');
    return (
      <AuthShell
        title="Verificación en dos pasos"
        subtitle={`Ingresa el código de 6 dígitos enviado a ${challenge.maskedEmail}.`}
      >
        <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-5">
          <div className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fg-secondary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--brand-primary)]" />
              Máx. {challenge.maxAttempts} intentos
            </span>
            <span className="font-mono-tabular font-semibold text-[var(--fg-primary)]">
              Expira en {mins}:{secs}
            </span>
          </div>

          <OtpInput value={otpCode} onChange={setOtpCode} disabled={submitting} />

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={submitting}
            disabled={otpCode.length !== 6 || secondsLeft === 0}
          >
            Verificar e ingresar
          </Button>

          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              setChallenge(null);
              setOtpCode('');
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al inicio de sesión
          </Button>
        </form>
      </AuthShell>
    );
  }

  if (pendingGoogleOnboarding) {
    return (
      <AuthShell
        title="Elige tu rol permanente"
        subtitle={`Cuenta Google: ${pendingGoogleOnboarding.email}. Tu rol es inmutable después de crear la cuenta.`}
      >
        <form onSubmit={(e) => void handleCompleteGoogleOnboarding(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { id: 'BUYER', title: 'Comprador', desc: 'Compra lotes y sigue entregas', Icon: ShoppingBasket },
                { id: 'PRODUCER', title: 'Productor', desc: 'Publica cosechas y despacha', Icon: Tractor },
              ] as const
            ).map(({ id, title, desc, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setGoogleRole(id)}
                className={`rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  googleRole === id
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Icon className="w-5 h-5 text-[var(--brand-primary)] mb-2" />
                <p className="text-sm font-bold text-[var(--fg-primary)]">{title}</p>
                <p className="mt-0.5 text-xs text-[var(--fg-secondary)]">{desc}</p>
              </button>
            ))}
          </div>

          <Field label="Teléfono de contacto" htmlFor="g-phone" required>
            <Input
              id="g-phone"
              type="tel"
              value={googlePhone}
              onChange={(e) => setGooglePhone(e.target.value)}
              placeholder="300 000 0000"
              required
            />
          </Field>

          {googleRole === 'PRODUCER' && (
            <>
              <Field label="Nombre de finca, vereda o marca" htmlFor="g-farm" required>
                <Input
                  id="g-farm"
                  value={googleFarm}
                  onChange={(e) => setGoogleFarm(e.target.value)}
                  placeholder="Ej. Finca La Esperanza"
                  required
                />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Departamento" htmlFor="g-dept" required>
                  <Select
                    id="g-dept"
                    value={googleDept}
                    onChange={(e) => setGoogleDept(e.target.value)}
                  >
                    {COLOMBIA_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Ciudad / Municipio" htmlFor="g-muni" required>
                  <Input
                    id="g-muni"
                    value={googleMuni}
                    onChange={(e) => setGoogleMuni(e.target.value)}
                    placeholder="Ej. Salento"
                    required
                  />
                </Field>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                No solicitamos dirección exacta. Solo tu departamento y municipio serán públicos.
              </p>
            </>
          )}

          <Button type="submit" fullWidth size="lg" loading={submitting}>
            Confirmar rol y continuar
          </Button>
          <Button variant="ghost" fullWidth onClick={clearPendingGoogleOnboarding}>
            Cancelar
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Iniciar sesión"
      subtitle="Ingresa con tu cuenta de Productor o Comprador."
    >
      <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
        <Field label="Correo electrónico" htmlFor="login-email" required>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="correo@ejemplo.com"
            required
          />
        </Field>
        <Field label="Contraseña" htmlFor="login-password" required>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
        </Field>

        <Button type="submit" fullWidth size="lg" loading={submitting}>
          Ingresar
        </Button>

        <div className="relative my-4 flex items-center justify-center">
          <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--border-hairline)]" />
          <span className="relative bg-[var(--bg-surface)] px-3 text-xs text-[var(--fg-muted)]">
            o continúa con
          </span>
        </div>

        <Button
          type="button"
          variant="outline"
          fullWidth
          size="md"
          disabled={submitting}
          onClick={() => void handleGoogleSignIn()}
        >
          <GoogleGlyph />
          Continuar con Google
        </Button>

        <p className="pt-2 text-center text-sm text-[var(--fg-secondary)]">
          ¿Aún no tienes cuenta?{' '}
          <Link
            to="/auth/register"
            className="font-semibold text-[var(--brand-primary)] hover:underline"
          >
            Crear cuenta
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { user, register, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<UserRole | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  // Producer-only territorial fields (NEVER exact address)
  const [farmOrBrandName, setFarmOrBrandName] = useState('');
  const [department, setDepartment] = useState<string>(COLOMBIA_DEPARTMENTS[0]);
  const [municipality, setMunicipality] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) return;
    try {
      setSubmitting(true);
      const created = await register({
        email,
        password,
        fullName,
        phone,
        role,
        ...(role === 'PRODUCER'
          ? { farmOrBrandName, department, municipality }
          : {}),
      });
      toast.success('Cuenta creada exitosamente.');
      navigate(getRoleHomePath(created.role), { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No fue posible crear la cuenta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    try {
      setSubmitting(true);
      const res = await signInWithGoogle();
      if ('redirecting' in res && res.redirecting) {
        toast.info('Redirigiendo a Google para continuar...');
        return;
      }
      if ('cancelled' in res && res.cancelled) {
        return;
      }
      if ('needsRoleSelection' in res && res.needsRoleSelection) {
        navigate('/auth/login');
        return;
      }
      if ('user' in res) {
        toast.success(`Bienvenido, ${res.user.fullName}.`);
        navigate(getRoleHomePath(res.user.role), { replace: true });
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'No fue posible registrarse con Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={step === 1 ? 'Elige el tipo de cuenta' : 'Completa tu registro'}
      subtitle={
        step === 1
          ? 'Selecciona si operarás como Comprador o como Productor independiente.'
          : role === 'PRODUCER'
            ? 'Cuenta de Productor independiente · Solo solicitamos departamento y municipio.'
            : 'Cuenta de Comprador · Explora cosechas directas y paga con PSE en custodia.'
      }
    >
      {step === 1 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <button
              type="button"
              data-testid="role-card-BUYER"
              onClick={() => setRole('BUYER')}
              className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                role === 'BUYER'
                  ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--brand-primary)] shrink-0">
                  <ShoppingBasket className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-base font-bold text-[var(--fg-primary)]">Soy Comprador</p>
                  <p className="mt-0.5 text-xs text-[var(--fg-secondary)] leading-relaxed">
                    Explora lotes por región, guarda tus direcciones en el mapa, paga vía PSE con
                    dinero protegido y califica al recibir tu pedido.
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              data-testid="role-card-PRODUCER"
              onClick={() => setRole('PRODUCER')}
              className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                role === 'PRODUCER'
                  ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--brand-primary)] shrink-0">
                  <Tractor className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-base font-bold text-[var(--fg-primary)]">
                    Soy Productor independiente
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--fg-secondary)] leading-relaxed">
                    Publica cosechas y stock real, gestiona despachos híbridos y recibe
                    liquidaciones en tu cuenta al completarse la entrega.
                  </p>
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--fg-secondary)]">
            <Lock className="w-4 h-4 mt-0.5 text-[var(--fg-muted)] shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-[var(--fg-primary)]">Rol inmutable:</strong> por seguridad
              operativa y separación de roles, no podrás cambiar entre Productor y Comprador después
              del registro.
            </span>
          </div>

          <Button
            fullWidth
            size="lg"
            disabled={!role || submitting}
            data-testid="register-step1-next"
            onClick={() => setStep(2)}
          >
            Continuar como {role === 'PRODUCER' ? 'Productor' : role === 'BUYER' ? 'Comprador' : '...'}
          </Button>

          <div className="relative my-3 flex items-center justify-center">
            <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--border-hairline)]" />
            <span className="relative bg-[var(--bg-surface)] px-3 text-xs text-[var(--fg-muted)]">
              o regístrate con
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            fullWidth
            size="md"
            disabled={submitting}
            onClick={() => void handleGoogleRegister()}
          >
            <GoogleGlyph />
            Continuar con Google
          </Button>

          <p className="pt-1 text-center text-sm text-[var(--fg-secondary)]">
            ¿Ya tienes cuenta?{' '}
            <Link
              to="/auth/login"
              className="font-semibold text-[var(--brand-primary)] hover:underline"
            >
              Iniciar sesión
            </Link>
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-4">
          <Field label="Nombre completo" htmlFor="reg-fullname" required>
            <Input
              id="reg-fullname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ej. María Fernanda Ríos"
              required
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Correo electrónico" htmlFor="reg-email" required>
              <Input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                required
              />
            </Field>
            <Field label="Teléfono celular" htmlFor="reg-phone" required>
              <Input
                id="reg-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="300 000 0000"
                required
              />
            </Field>
          </div>

          <Field
            label="Contraseña"
            htmlFor="reg-password"
            hint="Mínimo 8 caracteres."
            required
          >
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>

          {role === 'PRODUCER' && (
            <div className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs font-semibold text-[var(--brand-primary)]">
                Ubicación territorial (sin dirección privada)
              </p>
              <Field label="Nombre de tu finca, vereda o marca" htmlFor="reg-farm" required>
                <Input
                  id="reg-farm"
                  value={farmOrBrandName}
                  onChange={(e) => setFarmOrBrandName(e.target.value)}
                  placeholder="Ej. Finca Cafetera El Mirador"
                  required
                />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Departamento" htmlFor="reg-dept" required>
                  <Select
                    id="reg-dept"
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
                <Field label="Ciudad / Municipio" htmlFor="reg-muni" required>
                  <Input
                    id="reg-muni"
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    placeholder="Ej. Jardín"
                    required
                  />
                </Field>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] leading-relaxed">
                Tu privacidad está protegida: nunca pedimos ni mostramos tu dirección exacta; el
                comprador solo verá tu departamento y municipio para calcular tiempos de envío.
              </p>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <Button variant="outline" onClick={() => setStep(1)} disabled={submitting}>
              <ArrowLeft className="w-4 h-4" />
              Atrás
            </Button>
            <Button type="submit" className="flex-1" size="lg" loading={submitting}>
              Crear cuenta
            </Button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
