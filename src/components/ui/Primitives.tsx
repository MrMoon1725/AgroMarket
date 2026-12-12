import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Sprout,
  Truck,
  X,
} from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] hover:bg-[var(--brand-primary-hover)] border border-transparent',
  secondary:
    'bg-[var(--bg-subtle)] text-[var(--fg-primary)] hover:bg-[var(--border-hairline)] border border-[var(--border-hairline)]',
  outline:
    'bg-transparent text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)]',
  ghost:
    'bg-transparent text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] border border-transparent',
  destructive:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:opacity-90 border border-[var(--status-danger)]/25',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 py-2 text-xs',
  md: 'min-h-[44px] px-5 py-2.5 text-sm',
  lg: 'min-h-[48px] px-6 py-3 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap shrink-0 transition-[transform,background-color,opacity,border-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function Field({ label, htmlFor, hint, error, required, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-[13px] font-semibold text-[var(--fg-secondary)]"
      >
        {label}
        {required && (
          <span className="text-[var(--status-danger)] ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-xs font-medium text-[var(--status-danger)]"
        >
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

const INPUT_BASE =
  'w-full min-h-[48px] sm:min-h-[44px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3.5 py-2.5 text-base sm:text-sm text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] transition-colors duration-150 focus:outline-none focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/20 disabled:opacity-60';

export function Input({
  className = '',
  hasError,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={`${INPUT_BASE} ${hasError ? 'border-[var(--status-danger)]' : ''} ${className}`}
      {...rest}
    />
  );
}

export function Select({
  className = '',
  hasError,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }) {
  return (
    <select
      aria-invalid={hasError || undefined}
      className={`${INPUT_BASE} ${hasError ? 'border-[var(--status-danger)]' : ''} ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className = '',
  hasError,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }) {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={`${INPUT_BASE} min-h-[96px] py-3 ${hasError ? 'border-[var(--status-danger)]' : ''} ${className}`}
      {...rest}
    />
  );
}

export function OtpInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const handleDigitChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length > 1) {
      const merged = clean.slice(0, 6);
      onChange(merged);
      const nextFocus = Math.min(merged.length, 5);
      inputsRef.current[nextFocus]?.focus();
      return;
    }
    const nextDigits = [...digits];
    nextDigits[index] = clean;
    onChange(nextDigits.join(''));
    if (clean && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-3" role="group" aria-label="Código OTP de 6 dígitos">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`Dígito ${idx + 1} de 6`}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          className="h-14 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-center font-mono-tabular text-2xl font-semibold text-[var(--fg-primary)] focus:outline-none focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/25"
        />
      ))}
    </div>
  );
}

// Drag-to-dismiss mobile Bottom Sheet + Desktop modal/drawer (compositor-only transforms)
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  variant = 'modal',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  variant?: 'modal' | 'drawer';
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const titleId = useId();
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      setDragY(0);
      setDragging(false);
    };
  }, [open, onClose]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const delta = Math.max(0, e.clientY - startYRef.current);
    setDragY(delta);
  };

  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    const elapsedSec = Math.max(0.01, (performance.now() - startTimeRef.current) / 1000);
    const velocity = dragY / elapsedSec;
    const panelHeight = panelRef.current?.offsetHeight || 400;
    if (dragY > panelHeight * 0.3 || velocity > 500) {
      onClose();
    } else {
      setDragY(0);
    }
  };

  const desktopContainerClass =
    variant === 'drawer'
      ? 'md:items-stretch md:justify-end'
      : 'md:items-center md:justify-center md:p-6';

  const desktopPanelClass =
    variant === 'drawer'
      ? 'md:h-full md:max-h-none md:w-full md:max-w-[460px] md:rounded-none md:border-l'
      : 'md:max-h-[88vh] md:w-full md:max-w-2xl md:rounded-2xl md:border';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] ${desktopContainerClass}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        style={{
          transform: dragY > 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
          transition: dragging ? 'none' : 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-[var(--bg-elevated)] border-t border-[var(--border-hairline)] shadow-[var(--shadow-overlay)] ${desktopPanelClass}`}
      >
        {/* Mobile grab handle */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="flex md:hidden items-center justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing touch-none"
          aria-hidden="true"
        >
          <span className="h-1.5 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold text-[var(--fg-primary)] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--fg-muted)] line-clamp-2">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Cerrar ${title}`}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>

        {footer && (
          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
        {icon}
      </div>
      <h3 className="text-base font-bold text-[var(--fg-primary)]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--fg-secondary)] leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function StatusLabel({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'info' | 'danger' | 'neutral';
  label: string;
}) {
  const map = {
    success: {
      cls: 'text-[var(--status-success)]',
      Icon: CheckCircle2,
    },
    warning: {
      cls: 'text-[var(--status-warning)]',
      Icon: Clock,
    },
    info: {
      cls: 'text-[var(--status-info)]',
      Icon: Truck,
    },
    danger: {
      cls: 'text-[var(--status-danger)]',
      Icon: AlertCircle,
    },
    neutral: {
      cls: 'text-[var(--fg-secondary)]',
      Icon: Clock,
    },
  };
  const { cls, Icon } = map[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ProductMedia({
  src,
  alt,
  aspect = '4/3',
  className = '',
}: {
  src?: string | null;
  alt: string;
  aspect?: '4/3' | '1/1';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const ratioClass = aspect === '1/1' ? 'aspect-square' : 'aspect-[4/3]';

  if (!src || failed) {
    return (
      <div
        className={`${ratioClass} w-full flex flex-col items-center justify-center gap-2 bg-[var(--bg-subtle)] text-[var(--fg-muted)] px-4 text-center ${className}`}
      >
        <Sprout className="w-8 h-8 text-[var(--brand-primary)]/60" aria-hidden="true" />
        <span className="text-xs font-medium line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`${ratioClass} w-full overflow-hidden bg-[var(--bg-subtle)] ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
      />
    </div>
  );
}

export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-16 w-16 text-lg' : 'h-9 w-9 text-xs';
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-[var(--border-hairline)] shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} inline-flex items-center justify-center rounded-full bg-[var(--brand-tint)] text-[var(--brand-primary)] font-bold border border-[var(--border-hairline)] shrink-0`}
    >
      {initials || 'SD'}
    </span>
  );
}
