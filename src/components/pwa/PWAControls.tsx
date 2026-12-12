import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { BottomSheet, Button } from '../ui/Primitives.tsx';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <p className="text-xs text-[var(--fg-muted)]">
        Aplicación instalada en modo nativo en este dispositivo.
      </p>
    );
  }

  if (isInstallable) {
    return (
      <Button variant="secondary" fullWidth onClick={() => void install()}>
        <Download className="w-4 h-4" />
        Instalar aplicación en el dispositivo
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="secondary" fullWidth onClick={() => setShowIOSGuide(true)}>
          <Smartphone className="w-4 h-4" />
          Instalar en iPhone / iPad
        </Button>
        <BottomSheet
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Instalar en iOS"
          subtitle="Agrega Surco Directo a tu pantalla de inicio"
        >
          <ol className="space-y-3 text-sm text-[var(--fg-secondary)] list-decimal pl-5">
            <li>
              Pulsa el botón <strong className="text-[var(--fg-primary)]">Compartir</strong> en la
              barra inferior de Safari.
            </li>
            <li>
              Desliza hacia abajo y selecciona{' '}
              <strong className="text-[var(--fg-primary)]">Agregar a pantalla de inicio</strong>.
            </li>
            <li>
              Confirma con <strong className="text-[var(--fg-primary)]">Agregar</strong> para
              abrirla a pantalla completa.
            </li>
          </ol>
        </BottomSheet>
      </>
    );
  }

  return (
    <p className="text-xs text-[var(--fg-muted)]">
      Puedes instalar Surco Directo desde el menú de tu navegador como aplicación móvil (PWA).
    </p>
  );
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-2 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning)]/30 px-3.5 py-2 text-xs font-semibold text-[var(--status-warning)] shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Sin conexión a internet · Reconectando automáticamente</span>
    </div>
  );
}
