import type {
  AuthMode,
  AuthState,
  BangumiUser,
  OAuthAppConfig,
  SubjectBinding
} from './types';

export interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
  updatedAt: number;
}

export interface StorageSchema {
  authMode: AuthMode;
  token: string;
  refreshToken: string;
  tokenExpiresAt: number;
  user: BangumiUser | null;
  oauthConfig: OAuthAppConfig;
  enabledOrigins: string[];
  bindings: Record<string, SubjectBinding>;
  cache: Record<string, CacheEntry>;
}

export const CACHE_TTL = {
  subject: 12 * 60 * 60 * 1000,
  episodes: 12 * 60 * 60 * 1000,
  search: 6 * 60 * 60 * 1000,
  comments: 15 * 60 * 1000
} as const;

const MAX_CACHE_ENTRIES = 300;

const DEFAULT_OAUTH_CONFIG: OAuthAppConfig = {
  clientId: '',
  clientSecret: ''
};

const DEFAULT_STORAGE: StorageSchema = {
  authMode: 'none',
  token: '',
  refreshToken: '',
  tokenExpiresAt: 0,
  user: null,
  oauthConfig: DEFAULT_OAUTH_CONFIG,
  enabledOrigins: [],
  bindings: {},
  cache: {}
};

function normalizeOAuthConfig(raw: unknown): OAuthAppConfig {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return {
      clientId: typeof obj.clientId === 'string' ? obj.clientId : '',
      clientSecret: typeof obj.clientSecret === 'string' ? obj.clientSecret : ''
    };
  }
  return { ...DEFAULT_OAUTH_CONFIG };
}

function normalizeAuthMode(rawMode: unknown, token: string): AuthMode {
  if (rawMode === 'oauth' || rawMode === 'manual' || rawMode === 'none') {
    return rawMode;
  }
  return token ? 'manual' : 'none';
}

async function readAll(): Promise<StorageSchema> {
  const data = await chrome.storage.local.get(Object.keys(DEFAULT_STORAGE));
  const token = typeof data.token === 'string' ? data.token : '';
  return {
    authMode: normalizeAuthMode(data.authMode, token),
    token,
    refreshToken: typeof data.refreshToken === 'string' ? data.refreshToken : '',
    tokenExpiresAt: typeof data.tokenExpiresAt === 'number' ? data.tokenExpiresAt : 0,
    user: (data.user as BangumiUser | null) ?? null,
    oauthConfig: normalizeOAuthConfig(data.oauthConfig),
    enabledOrigins: Array.isArray(data.enabledOrigins) ? data.enabledOrigins : [],
    bindings: (data.bindings as Record<string, SubjectBinding>) ?? {},
    cache: (data.cache as Record<string, CacheEntry>) ?? {}
  };
}

export async function getAuthState(): Promise<AuthState> {
  const data = await chrome.storage.local.get([
    'authMode',
    'token',
    'refreshToken',
    'tokenExpiresAt',
    'user',
    'oauthConfig'
  ]);
  const token = typeof data.token === 'string' ? data.token : '';
  return {
    authMode: normalizeAuthMode(data.authMode, token),
    token,
    refreshToken: typeof data.refreshToken === 'string' ? data.refreshToken : '',
    tokenExpiresAt: typeof data.tokenExpiresAt === 'number' ? data.tokenExpiresAt : 0,
    user: (data.user as BangumiUser | null) ?? null,
    oauthConfig: normalizeOAuthConfig(data.oauthConfig)
  };
}

export async function setAuthState(patch: Partial<AuthState>): Promise<void> {
  await chrome.storage.local.set(patch);
}

export async function clearAuthTokens(): Promise<void> {
  await chrome.storage.local.set({
    authMode: 'none' satisfies AuthMode,
    token: '',
    refreshToken: '',
    tokenExpiresAt: 0,
    user: null
  });
}

export async function getTokenAndUser(): Promise<{ token: string; user: BangumiUser | null }> {
  const data = await chrome.storage.local.get(['token', 'user']);
  return {
    token: typeof data.token === 'string' ? data.token : '',
    user: (data.user as BangumiUser | null) ?? null
  };
}

export async function setTokenAndUser(token: string, user: BangumiUser | null): Promise<void> {
  await chrome.storage.local.set({
    authMode: token ? ('manual' satisfies AuthMode) : ('none' satisfies AuthMode),
    token,
    refreshToken: '',
    tokenExpiresAt: 0,
    user
  });
}

export async function getEnabledOrigins(): Promise<string[]> {
  const data = await chrome.storage.local.get(['enabledOrigins']);
  return Array.isArray(data.enabledOrigins) ? data.enabledOrigins : [];
}

export async function setEnabledOrigins(origins: string[]): Promise<void> {
  const unique = Array.from(new Set(origins));
  await chrome.storage.local.set({ enabledOrigins: unique });
}

export async function getBindings(): Promise<Record<string, SubjectBinding>> {
  const data = await chrome.storage.local.get(['bindings']);
  return (data.bindings as Record<string, SubjectBinding>) ?? {};
}

export async function setBinding(key: string, binding: SubjectBinding): Promise<void> {
  const bindings = await getBindings();
  bindings[key] = binding;
  await chrome.storage.local.set({ bindings });
}

export async function deleteBinding(key: string): Promise<void> {
  const bindings = await getBindings();
  delete bindings[key];
  await chrome.storage.local.set({ bindings });
}

export async function getCache<T>(key: string): Promise<T | null> {
  const data = await chrome.storage.local.get(['cache']);
  const cache = (data.cache as Record<string, CacheEntry<T>>) ?? {};
  const entry = cache[key];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete cache[key];
    await chrome.storage.local.set({ cache });
    return null;
  }
  return entry.value;
}

export async function setCache<T>(key: string, value: T, ttlMs: number): Promise<void> {
  const data = await chrome.storage.local.get(['cache']);
  const cache = (data.cache as Record<string, CacheEntry>) ?? {};
  const now = Date.now();

  // Prune expired entries first
  for (const [k, v] of Object.entries(cache)) {
    if (now > v.expiresAt) {
      delete cache[k];
    }
  }

  cache[key] = {
    value,
    expiresAt: now + ttlMs,
    updatedAt: now
  };

  // Enforce LRU cap
  const keys = Object.keys(cache);
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys.sort((a, b) => cache[a].updatedAt - cache[b].updatedAt);
    const removeCount = keys.length - MAX_CACHE_ENTRIES;
    for (let i = 0; i < removeCount; i++) {
      delete cache[keys[i]];
    }
  }

  await chrome.storage.local.set({ cache });
}

export async function clearCache(): Promise<void> {
  await chrome.storage.local.set({ cache: {} });
}

export async function getStorageStats(): Promise<{
  cacheCount: number;
  bindingCount: number;
  bindings: Record<string, SubjectBinding>;
}> {
  const all = await readAll();
  return {
    cacheCount: Object.keys(all.cache).length,
    bindingCount: Object.keys(all.bindings).length,
    bindings: all.bindings
  };
}
