/**
 * MEDORA Phase 10 — Frontend Auth Helpers (Supabase Auth ANON key only).
 *
 * Security invariants:
 * - NEVER contains or accepts SUPABASE_SERVICE_ROLE_KEY or SUPABASE_JWT_SECRET.
 * - Backend FastAPI strictly enforces JWT signatures & RBAC regardless of UI state.
 * - Client-side role checks are strictly for navigation/UX ergonomics.
 */

export type MedoraRole = 'ADMIN' | 'HOSPITAL_ADMIN' | 'DISPATCH_OPERATOR' | 'VIEWER';

export interface AuthUserProfile {
  user_id: string;
  email: string | null;
  full_name: string | null;
  role: MedoraRole;
  hospital_code: string | null;
  avatar_url?: string | null;
  auth_provider?: string;
  auth_source: string;
}

export interface StoredAuthSession {
  accessToken: string;
  refreshToken?: string | null;
  expiresAtMs: number;
  user: AuthUserProfile;
  rememberMe: boolean;
}

export interface AuthServerConfig {
  auth_required: boolean;
  auth_mode: string;
  supabase_configured: boolean;
  hs256_configured?: boolean;
  jwks_configured?: boolean;
  issuer_enforced?: boolean;
  local_auth_configured?: boolean;
  google_configured?: boolean;
  google_client_id?: string | null;
  universal_approval_enabled?: boolean;
}

export const ROLE_LABELS: Record<MedoraRole, string> = {
  ADMIN: 'Administrator',
  HOSPITAL_ADMIN: 'Hospital Staff',
  DISPATCH_OPERATOR: 'Dispatch Coordinator',
  VIEWER: 'Read-Only Viewer',
};

const STORAGE_KEY = 'medora_auth_session_v1';

export const SUPABASE_URL: string = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) || ''
).replace(/\/$/, '');

export const SUPABASE_ANON_KEY: string =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

export const GOOGLE_CLIENT_ID: string = (
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || ''
).trim();

const GOOGLE_CLIENT_ID_RE = /^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/;

export function isGoogleClientConfigured(serverClientId?: string | null): boolean {
  const raw = (GOOGLE_CLIENT_ID || serverClientId || '').trim();
  return GOOGLE_CLIENT_ID_RE.test(raw);
}

export function resolveGoogleClientId(serverClientId?: string | null): string {
  if (GOOGLE_CLIENT_ID_RE.test(GOOGLE_CLIENT_ID)) return GOOGLE_CLIENT_ID;
  if (serverClientId && GOOGLE_CLIENT_ID_RE.test(serverClientId.trim())) return serverClientId.trim();
  return '';
}

export function isSupabaseClientConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.toLowerCase().includes('your'));
}

type AuthFailureListener = (status: 401 | 403, message: string) => void;
const _listeners = new Set<AuthFailureListener>();

export function onAuthFailure(listener: AuthFailureListener): () => void {
  _listeners.add(listener);
  return () => {
    _listeners.delete(listener);
  };
}

export function emitAuthFailure(status: 401 | 403, message: string): void {
  _listeners.forEach((fn) => {
    try {
      fn(status, message);
    } catch {
      // ignore listener errors
    }
  });
}

export function loadStoredSession(): StoredAuthSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (!parsed?.accessToken || !parsed?.expiresAtMs || !parsed?.user) {
      clearStoredSession();
      return null;
    }
    if (Date.now() >= parsed.expiresAtMs - 10_000) {
      clearStoredSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredAuthSession): void {
  clearStoredSession();
  try {
    const target = session.rememberMe ? window.localStorage : window.sessionStorage;
    target.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getStoredAccessToken(): string | null {
  return loadStoredSession()?.accessToken ?? null;
}

export function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const token = getStoredAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

export function buildAuthenticatedWsUrl(baseWsUrl: string): string {
  const token = getStoredAccessToken();
  if (!token) return baseWsUrl;
  const sep = baseWsUrl.includes('?') ? '&' : '?';
  return `${baseWsUrl}${sep}token=${encodeURIComponent(token)}`;
}

export async function fetchServerAuthConfig(apiBaseUrl: string): Promise<AuthServerConfig | null> {
  try {
    const url = `${apiBaseUrl.replace(/\/$/, '')}/auth/config`;
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as AuthServerConfig;
  } catch {
    return null;
  }
}

export async function fetchVerifiedUser(
  apiBaseUrl: string,
  accessToken?: string | null
): Promise<AuthUserProfile> {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/auth/me`;
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(url, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (res.status === 401) {
    throw new Error('Your session is invalid or expired. Please sign in again.');
  }
  if (res.status === 403) {
    throw new Error('Your account does not have access to MEDORA AI.');
  }
  if (!res.ok) {
    throw new Error('Unable to verify your account right now. Please try again.');
  }
  return (await res.json()) as AuthUserProfile;
}

export async function postLocalRegister(
  apiBaseUrl: string,
  payload: { full_name: string; email: string; password: string; confirm_password: string }
): Promise<{ accessToken: string; expiresAtMs: number; user: AuthUserProfile }> {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/auth/register`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Unable to connect to the sign-in service. Please make sure the server is running and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    user?: AuthUserProfile;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !body.access_token || !body.user) {
    throw new Error(body.detail || body.message || 'Unable to create your account. Please try again.');
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    accessToken: body.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
    user: body.user,
  };
}

export async function postLocalLogin(
  apiBaseUrl: string,
  email: string,
  password: string
): Promise<{ accessToken: string; expiresAtMs: number; user: AuthUserProfile }> {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/auth/login`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch {
    throw new Error('Unable to connect to the sign-in service. Please make sure the server is running and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    user?: AuthUserProfile;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !body.access_token || !body.user) {
    throw new Error(body.detail || body.message || 'Incorrect email or password. Please try again.');
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    accessToken: body.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
    user: body.user,
  };
}

export async function postGoogleCredential(
  apiBaseUrl: string,
  credential: string
): Promise<{ accessToken: string; expiresAtMs: number; user: AuthUserProfile }> {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/auth/google`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential }),
    });
  } catch {
    throw new Error('Unable to connect to the sign-in service. Please make sure the server is running and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    user?: AuthUserProfile;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !body.access_token || !body.user) {
    throw new Error(body.detail || body.message || 'Google sign-in failed. Please try again.');
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    accessToken: body.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
    user: body.user,
  };
}

export async function backendLogout(apiBaseUrl: string): Promise<void> {
  try {
    await fetch(`${apiBaseUrl.replace(/\/$/, '')}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Always clear client session even if network call fails.
  }
}

interface SupabaseTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error_description?: string;
  msg?: string;
  error?: string;
}

export async function supabasePasswordSignIn(
  email: string,
  password: string
): Promise<{ accessToken: string; refreshToken: string | null; expiresAtMs: number }> {
  if (!isSupabaseClientConfigured()) {
    throw new Error(
      'Sign-in service is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = (await res.json().catch(() => ({}))) as SupabaseTokenResponse;
  if (!res.ok || !body.access_token) {
    const rawMsg = body.error_description || body.msg || body.error || '';
    if (res.status === 400 || rawMsg.toLowerCase().includes('invalid')) {
      throw new Error('Incorrect email or password. Please try again.');
    }
    throw new Error('Unable to sign in right now. Please try again.');
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
}

export async function supabaseSignUp(
  email: string,
  password: string,
  fullName: string
): Promise<{ needsEmailConfirmation: boolean; accessToken: string | null; expiresAtMs: number | null }> {
  if (!isSupabaseClientConfigured()) {
    throw new Error(
      'Registration service is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email.trim(),
      password,
      data: { full_name: fullName.trim() },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as SupabaseTokenResponse;
  if (!res.ok) {
    const msg = body.error_description || body.msg || 'Unable to create your account. Please try again.';
    throw new Error(msg);
  }
  if (!body.access_token) {
    return { needsEmailConfirmation: true, accessToken: null, expiresAtMs: null };
  }
  const expiresInSec = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    needsEmailConfirmation: false,
    accessToken: body.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
}

export async function supabaseSignOut(accessToken: string | null): Promise<void> {
  if (!accessToken || !isSupabaseClientConfigured()) return;
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    // Always clear local session even if remote logout fails.
  }
}

export function canAccessRoute(role: MedoraRole | null | undefined, allowed?: MedoraRole[]): boolean {
  if (!allowed || allowed.length === 0) return true;
  if (!role) return false;
  return allowed.includes(role);
}

export function canApproveExecutions(
  role: MedoraRole | null | undefined,
  universalApprovalEnabled = true
): boolean {
  if (universalApprovalEnabled) return true;
  if (!role) return true;
  return role === 'ADMIN' || role === 'HOSPITAL_ADMIN' || role === 'DISPATCH_OPERATOR';
}
