// Client API layer: short-lived JWT kept strictly in JS memory (never localStorage/sessionStorage).
let memoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = typeof data?.code === 'string' ? data.code : undefined;
    this.data = data;
  }
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (!res.ok) {
        memoryAccessToken = null;
        return null;
      }
      const json = (await res.json()) as { accessToken?: string };
      memoryAccessToken = json.accessToken ?? null;
      return memoryAccessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;

  const buildHeaders = (token: string | null): Headers => {
    const h = new Headers(headers);
    h.set('X-Requested-With', 'XMLHttpRequest');
    if (!(rest.body instanceof FormData) && !h.has('Content-Type') && rest.body !== undefined) {
      h.set('Content-Type', 'application/json');
    }
    if (token) {
      h.set('Authorization', `Bearer ${token}`);
    }
    return h;
  };

  let res = await fetch(path, {
    ...rest,
    credentials: 'include',
    headers: buildHeaders(memoryAccessToken),
  });

  if (res.status === 401 && !skipAuthRefresh && !path.startsWith('/api/auth/')) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      res = await fetch(path, {
        ...rest,
        credentials: 'include',
        headers: buildHeaders(refreshed),
      });
    }
  }

  let data: Record<string, unknown> = {};
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = (await res.json()) as Record<string, unknown>;
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Error de solicitud (${res.status})`,
      res.status,
      data,
    );
  }

  return data as T;
}

export async function uploadImageFile(
  file: File,
  folder: 'avatars' | 'products',
): Promise<{ url: string; mime: string; storage: 's3' | 'local' }> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch(`/api/account/upload-image?folder=${folder}`, {
    method: 'POST',
    body: form,
  });
}
