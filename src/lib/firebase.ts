import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/unauthorized-domain': {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : 'tu dominio actual';
      return `Este dominio (${host}) aún no está autorizado en Firebase Console (Authentication > Settings > Authorized domains).`;
    }
    case 'auth/popup-blocked':
      return 'Tu navegador bloqueó la ventana emergente de Google. Redirigiendo...';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Se canceló el inicio de sesión con Google.';
    case 'auth/network-request-failed':
      return 'Error de red al conectar con Google. Verifica tu conexión e intenta nuevamente.';
    case 'auth/account-exists-with-different-credential':
      return 'Ya existe una cuenta asociada a este correo con otro método de acceso.';
    case 'auth/internal-error':
      return 'Ocurrió un error interno con Google Sign-In. Intenta nuevamente.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'No fue posible iniciar sesión con Google.';
  }
}
