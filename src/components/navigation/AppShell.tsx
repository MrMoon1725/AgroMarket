import React from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ClipboardList,
  LayoutDashboard,
  MapPin,
  Package,
  ShoppingBasket,
  Sprout,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { getRoleHomePath, type UserRole } from '../../domain/constants.ts';
import { Avatar } from '../ui/Primitives.tsx';

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shrink-0">
        <Sprout className="w-4 h-4" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="font-display text-base font-bold tracking-tight text-[var(--fg-primary)] truncate">
          Surco Directo
        </span>
      )}
    </div>
  );
}

function ProfileTriggerButton() {
  const { user, setSettingsOpen } = useAuth();
  if (!user) return null;

  return (
    <button
      type="button"
      onClick={() => setSettingsOpen(true)}
      aria-label="Abrir perfil y configuración de cuenta"
      data-testid="topbar-profile-button"
      className="flex min-h-[44px] items-center gap-2.5 rounded-full pl-1 pr-2.5 py-1 hover:bg-[var(--bg-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] cursor-pointer max-w-[200px]"
    >
      <Avatar src={user.avatarUrl} name={user.fullName} size="md" />
      <div className="hidden sm:flex flex-col items-start min-w-0 text-left">
        <span className="text-xs font-semibold text-[var(--fg-primary)] truncate max-w-[128px]">
          {user.fullName}
        </span>
        <span className="text-[11px] text-[var(--fg-muted)] leading-none">
          {user.role === 'PRODUCER' ? 'Productor' : 'Comprador'}
        </span>
      </div>
    </button>
  );
}

const BUYER_TABS = [
  { to: '/market', label: 'Mercado', icon: Store },
  { to: '/cart', label: 'Carrito', icon: ShoppingBasket, showCartCount: true },
  { to: '/orders', label: 'Pedidos', icon: ClipboardList },
  { to: '/addresses', label: 'Direcciones', icon: MapPin },
];

const PRODUCER_TABS = [
  { to: '/producer/overview', label: 'Inicio', icon: LayoutDashboard },
  { to: '/producer/inventory', label: 'Lotes', icon: Package },
  { to: '/producer/orders', label: 'Despachos', icon: Truck },
  { to: '/producer/settlements', label: 'Ventas', icon: Wallet },
];

export function RoleGuard({ allowedRole }: { allowedRole: UserRole }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)]">
        <div className="flex flex-col items-center gap-3">
          <span className="h-9 w-9 rounded-xl bg-[var(--brand-primary)]/15 flex items-center justify-center text-[var(--brand-primary)]">
            <Sprout className="w-5 h-5 animate-pulse" />
          </span>
          <p className="text-sm font-medium text-[var(--fg-secondary)]">Cargando cuenta...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth/login" state={{ from: location.pathname }} replace />;
  }

  if (user.role !== allowedRole) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  return <Outlet />;
}

export function BuyerLayout() {
  const { cartCount } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Sticky Topbar: 52px mobile / 64px desktop */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/market" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] rounded-xl">
            <BrandMark />
          </Link>

          <nav aria-label="Navegación principal comprador" className="hidden md:flex items-center gap-1">
            {BUYER_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--brand-tint)] text-[var(--brand-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.showCartCount && cartCount > 0 && (
                    <span className="ml-0.5 inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-[var(--brand-primary)] px-1.5 font-mono-tabular text-[11px] font-bold text-[var(--brand-primary-fg)]">
                      {cartCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <ProfileTriggerButton />
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-6 pb-[calc(76px+env(safe-area-inset-bottom,0px))] md:pb-12">
        <Outlet />
      </main>

      {/* Mobile Bottom Tab Bar: 60px + safe-area (Total sticky <= 112px / 13.3% on 844px) */}
      <nav
        aria-label="Navegación inferior comprador"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {BUYER_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                    isActive ? 'text-[var(--brand-primary)]' : 'text-[var(--fg-muted)]'
                  }`
                }
              >
                <span className="relative">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                  {tab.showCartCount && cartCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 font-mono-tabular text-[10px] font-bold text-[var(--brand-primary-fg)]">
                      {cartCount}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-[72px]">{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function ProducerLayout() {
  const { user } = useAuth();
  const farmName = user?.producerProfile?.farmOrBrandName || 'Mi finca';
  const regionLabel = user?.producerProfile
    ? `${user.producerProfile.municipality}, ${user.producerProfile.department}`
    : '';

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Desktop Producer Sidebar (240px) — Zero buyer links */}
      <aside className="hidden md:flex md:w-[240px] lg:w-[256px] md:flex-col md:fixed md:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex h-16 items-center px-5 border-b border-[var(--border-hairline)]">
          <Link to="/producer/overview" className="min-w-0">
            <BrandMark />
          </Link>
        </div>

        <div className="px-5 py-4 border-b border-[var(--border-hairline)]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Productor verificado
          </p>
          <p
            className="mt-1 text-sm font-bold text-[var(--fg-primary)] truncate"
            title={farmName}
          >
            {farmName}
          </p>
          {regionLabel && (
            <p className="mt-0.5 text-xs text-[var(--fg-secondary)] truncate" title={regionLabel}>
              {regionLabel}
            </p>
          )}
        </div>

        <nav aria-label="Navegación productor" className="flex-1 px-3 py-4 space-y-1">
          {PRODUCER_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors duration-150 ${
                    isActive
                      ? 'bg-[var(--brand-tint)] text-[var(--brand-primary)]'
                      : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--border-hairline)] text-xs text-[var(--fg-muted)]">
          Solo departamento y municipio son visibles al público.
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 md:pl-[240px] lg:pl-[256px]">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-30 h-[52px] md:h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0 md:hidden">
              <BrandMark compact />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--fg-primary)] truncate">{farmName}</p>
              </div>
            </div>
            <div className="hidden md:block min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                Panel del Productor
              </p>
            </div>
            <ProfileTriggerButton />
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1180px] px-4 sm:px-6 lg:px-8 pt-6 pb-[calc(76px+env(safe-area-inset-bottom,0px))] md:pb-12">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navegación inferior productor"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {PRODUCER_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                    isActive ? 'text-[var(--brand-primary)]' : 'text-[var(--fg-muted)]'
                  }`
                }
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="truncate max-w-[72px]">{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
