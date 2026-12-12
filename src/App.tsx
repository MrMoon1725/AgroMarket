import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { Sprout } from 'lucide-react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { getRoleHomePath } from './domain/constants.ts';
import { ProfileSettingsDrawer } from './components/account/ProfileSettingsDrawer.tsx';
import { BuyerLayout, ProducerLayout, RoleGuard } from './components/navigation/AppShell.tsx';
import { OfflineIndicator } from './components/pwa/PWAControls.tsx';
import { LoginPage, RegisterPage } from './pages/auth/AuthPages.tsx';
import { BuyerAddressesPage } from './pages/buyer/BuyerAddressesPage.tsx';
import { BuyerCartPage, BuyerCheckoutPage } from './pages/buyer/BuyerCartCheckoutPages.tsx';
import { BuyerMarketPage, BuyerProductDetailPage } from './pages/buyer/BuyerMarketPage.tsx';
import { BuyerOrdersPage } from './pages/buyer/BuyerOrdersPage.tsx';
import { ProducerInventoryPage } from './pages/producer/ProducerInventoryPage.tsx';
import { ProducerOrdersPage } from './pages/producer/ProducerOrdersPage.tsx';
import { ProducerOverviewPage } from './pages/producer/ProducerOverviewPage.tsx';
import { ProducerSettlementsPage } from './pages/producer/ProducerSettlementsPage.tsx';

function RootRedirect() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)]">
        <div className="flex flex-col items-center gap-3">
          <span className="h-9 w-9 rounded-xl bg-[var(--brand-primary)]/15 flex items-center justify-center text-[var(--brand-primary)]">
            <Sprout className="w-5 h-5 animate-pulse" />
          </span>
          <p className="text-sm font-medium text-[var(--fg-secondary)]">Cargando Surco Directo...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth/login" replace />;
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />;
}

function DirectSettingsRoute() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();

  if (isLoading) return null;
  if (!user) return <Navigate to="/auth/login" replace />;

  return (
    <ProfileSettingsDrawer
      forceOpen
      onCloseOverride={() => navigate(getRoleHomePath(user.role), { replace: true })}
    />
  );
}

function AppRoutes() {
  return (
    <>
      <OfflineIndicator />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/register" element={<RegisterPage />} />
        <Route path="/settings" element={<DirectSettingsRoute />} />

        {/* STRICT BUYER-ONLY ROUTES (PRODUCER redirected & blocked with HTTP 403 on API) */}
        <Route element={<RoleGuard allowedRole="BUYER" />}>
          <Route element={<BuyerLayout />}>
            <Route path="/market" element={<BuyerMarketPage />} />
            <Route path="/market/:productId" element={<BuyerProductDetailPage />} />
            <Route path="/cart" element={<BuyerCartPage />} />
            <Route path="/checkout" element={<BuyerCheckoutPage />} />
            <Route path="/orders" element={<BuyerOrdersPage />} />
            <Route path="/addresses" element={<BuyerAddressesPage />} />
          </Route>
        </Route>

        {/* STRICT PRODUCER-ONLY ROUTES (BUYER redirected & blocked with HTTP 403 on API) */}
        <Route element={<RoleGuard allowedRole="PRODUCER" />}>
          <Route element={<ProducerLayout />}>
            <Route path="/producer/overview" element={<ProducerOverviewPage />} />
            <Route path="/producer/inventory" element={<ProducerInventoryPage />} />
            <Route path="/producer/orders" element={<ProducerOrdersPage />} />
            <Route path="/producer/settlements" element={<ProducerSettlementsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<RootRedirect />} />
      </Routes>
      <ProfileSettingsDrawer />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
          <Toaster position="top-center" richColors closeButton offset={58} />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
