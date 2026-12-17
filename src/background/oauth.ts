import type { AuthMode, OAuthTokenResponse } from '../shared/types';
import { BangumiApiError } from './bangumi-api';

export const BGM_OAUTH_AUTHORIZE_URL = 'https://bgm.tv/oauth/authorize';
export const BGM_OAUTH_TOKEN_URL = 'https://bgm.tv/oauth/access_token';

const REFRESH_MARGIN_MS = 10 * 60 * 1000;
const TOKEN_TIMEOUT_MS = 12000;

export function buildOAuthAuthorizeUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    state
  });
  return `${BGM_OAUTH_AUTHORIZE_URL}?${params.toString()}`;
}

export function parseOAuthCallbackUrl(callbackUrl: string, expectedState: string): string {
  let url: URL;
  try {
    url = new URL(callbackUrl);
  } catch {
    throw new Error('无效的 OAuth 回调地址');
  }

  const error = url.searchParams.get('error');
  if (error) {
    const desc = url.searchParams.get('error_description');
    throw new Error(desc ? `Bangumi 授权失败: ${desc}` : `Bangumi 授权失败: ${error}`);
  }

  const returnedState = url.searchParams.get('state');
  if (!returnedState || returnedState !== expectedState) {
    throw new Error('OAuth state 校验失败，请重试授权');
  }

  const code = url.searchParams.get('code');
  if (!code) {
    throw new Error('回调地址中缺少授权码 code');
  }

  return code;
}

export function shouldRefreshToken(
  authMode: AuthMode,
  refreshToken: string,
  tokenExpiresAt: number,
  now = Date.now()
): boolean {
  if (authMode !== 'oauth' || !refreshToken) return false;
  return tokenExpiresAt > 0 && now >= tokenExpiresAt - REFRESH_MARGIN_MS;
}

async function postOAuthTokenOnce(
  params: Record<string, string>
): Promise<OAuthTokenResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TOKEN_TIMEOUT_MS);

  try {
    const res = await fetch(BGM_OAUTH_TOKEN_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json'
      },
      body: new URLSearchParams(params).toString(),
      signal: controller.signal
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      if (text) parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // ignore non-json payload
    }

    if (!res.ok) {
      const msg =
        (typeof parsed.error_description === 'string' && parsed.error_description) ||
        (typeof parsed.error === 'string' && parsed.error) ||
        `HTTP ${res.status}`;
      throw new BangumiApiError(`Bangumi OAuth 请求失败: ${msg}`, res.status, 'OAUTH_ERROR');
    }

    if (typeof parsed.access_token !== 'string' || !parsed.access_token) {
      throw new BangumiApiError('Bangumi 未返回有效的 access_token', res.status, 'OAUTH_ERROR');
    }

    return parsed as unknown as OAuthTokenResponse;
  } catch (err) {
    if (err instanceof BangumiApiError) throw err;
    if ((err as Error)?.name === 'AbortError') {
      throw new BangumiApiError('请求 Bangumi OAuth 超时，请稍后重试', 408, 'TIMEOUT');
    }
    throw new BangumiApiError(
      (err as Error)?.message || 'OAuth 网络请求失败',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function postOAuthToken(
  params: Record<string, string>
): Promise<OAuthTokenResponse> {
  try {
    return await postOAuthTokenOnce(params);
  } catch (err) {
    // Bangumi OAuth token endpoint occasionally returns transient 5xx; retry once
    if (err instanceof BangumiApiError && err.status >= 500 && err.status < 600) {
      return postOAuthTokenOnce(params);
    }
    throw err;
  }
}

export async function exchangeOAuthCode(
  clientId: string,
  clientSecret: string,
  code: string,
  redirectUri: string
): Promise<OAuthTokenResponse> {
  return postOAuthToken({
    grant_type: 'authorization_code',
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri
  });
}

export async function refreshOAuthToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
  redirectUri: string
): Promise<OAuthTokenResponse> {
  return postOAuthToken({
    grant_type: 'refresh_token',
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    redirect_uri: redirectUri
  });
}
