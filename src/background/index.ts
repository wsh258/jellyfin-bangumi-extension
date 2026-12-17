import {
  clearAuthTokens,
  clearCache,
  deleteBinding,
  getAuthState,
  getEnabledOrigins,
  setAuthState,
  setBinding,
  setTokenAndUser
} from '../shared/storage';
import type { AuthState, BangumiUser, ExtensionMessage, ExtensionResponse } from '../shared/types';
import {
  BangumiApiError,
  getEpisodeComments,
  getMe,
  getSubject,
  getUserEpisodeStatus,
  getUserSubjectCollection,
  searchSubjects,
  updateUserEpisodeStatus,
  updateUserSubjectCollection
} from './bangumi-api';
import { getBindingKeyForScope, resolveItem } from './matcher';
import {
  buildOAuthAuthorizeUrl,
  exchangeOAuthCode,
  parseOAuthCallbackUrl,
  refreshOAuthToken,
  shouldRefreshToken
} from './oauth';

const DYNAMIC_SCRIPT_ID = 'jellyfin-bgm-custom-origins';

function launchWebAuthFlow(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (callbackUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || 'OAuth 授权窗口被取消'));
        return;
      }
      if (!callbackUrl) {
        reject(new Error('未收到 Bangumi OAuth 回调地址'));
        return;
      }
      resolve(callbackUrl);
    });
  });
}

let refreshInFlight: Promise<{ token: string; user: BangumiUser | null }> | null = null;

async function performOAuthRefresh(state: AuthState): Promise<{
  token: string;
  user: BangumiUser | null;
}> {
  if (!state.refreshToken || !state.oauthConfig.clientId || !state.oauthConfig.clientSecret) {
    return { token: state.token, user: state.user };
  }

  const redirectUri = chrome.identity.getRedirectURL('oauth');
  const refreshed = await refreshOAuthToken(
    state.oauthConfig.clientId,
    state.oauthConfig.clientSecret,
    state.refreshToken,
    redirectUri
  );

  const expiresInSec = typeof refreshed.expires_in === 'number' ? refreshed.expires_in : 604800;
  const nextToken = refreshed.access_token;
  const nextRefresh = refreshed.refresh_token || state.refreshToken;
  const nextExpiresAt = Date.now() + expiresInSec * 1000;

  let nextUser = state.user;
  try {
    nextUser = await getMe(nextToken);
  } catch {
    // Keep existing cached user profile if /v0/me temporarily fails
  }

  await setAuthState({
    authMode: 'oauth',
    token: nextToken,
    refreshToken: nextRefresh,
    tokenExpiresAt: nextExpiresAt,
    user: nextUser
  });

  return { token: nextToken, user: nextUser };
}

async function getValidAccessToken(
  forceRefresh = false
): Promise<{ token: string; user: BangumiUser | null; authMode: AuthState['authMode']; hasRefresh: boolean }> {
  const state = await getAuthState();
  if (!state.token) {
    return { token: '', user: state.user, authMode: state.authMode, hasRefresh: false };
  }

  const canRefresh =
    state.authMode === 'oauth' &&
    Boolean(state.refreshToken && state.oauthConfig.clientId && state.oauthConfig.clientSecret);

  if (canRefresh && (forceRefresh || shouldRefreshToken(state.authMode, state.refreshToken, state.tokenExpiresAt))) {
    if (!refreshInFlight) {
      refreshInFlight = performOAuthRefresh(state).finally(() => {
        refreshInFlight = null;
      });
    }
    const updated = await refreshInFlight;
    return {
      token: updated.token,
      user: updated.user,
      authMode: state.authMode,
      hasRefresh: canRefresh
    };
  }

  return {
    token: state.token,
    user: state.user,
    authMode: state.authMode,
    hasRefresh: canRefresh
  };
}

async function withAuthRetry<T>(
  fn: (token: string, user: BangumiUser | null) => Promise<T>
): Promise<T> {
  const auth = await getValidAccessToken(false);
  try {
    return await fn(auth.token, auth.user);
  } catch (err) {
    if (err instanceof BangumiApiError && err.status === 401 && auth.authMode === 'oauth' && auth.hasRefresh) {
      const refreshed = await getValidAccessToken(true);
      return fn(refreshed.token, refreshed.user);
    }
    throw err;
  }
}

export async function syncRegisteredContentScripts(): Promise<void> {
  try {
    const origins = await getEnabledOrigins();
    const existing = await chrome.scripting.getRegisteredContentScripts({
      ids: [DYNAMIC_SCRIPT_ID]
    });

    if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({
        ids: [DYNAMIC_SCRIPT_ID]
      });
    }

    if (origins.length > 0) {
      await chrome.scripting.registerContentScripts([
        {
          id: DYNAMIC_SCRIPT_ID,
          matches: origins,
          js: ['content.js'],
          runAt: 'document_idle',
          persistAcrossSessions: true
        }
      ]);
    }
  } catch (err) {
    console.warn('[JF-BGM] Failed to sync registered content scripts:', err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void syncRegisteredContentScripts();
});

chrome.runtime.onStartup.addListener(() => {
  void syncRegisteredContentScripts();
});

async function handleMessage(message: ExtensionMessage): Promise<unknown> {
  switch (message.type) {
    case 'RESOLVE_ITEM': {
      return resolveItem(message.ctx);
    }

    case 'SEARCH_SUBJECTS': {
      return searchSubjects(message.keyword, message.animeOnly ?? true);
    }

    case 'SAVE_BINDING': {
      const subject = await getSubject(message.subjectId);
      const key = getBindingKeyForScope(message.ctx, message.scope);
      await setBinding(key, {
        subjectId: subject.id,
        offset: message.offset,
        subjectName: subject.name_cn || subject.name,
        subjectImage: subject.images?.small || subject.images?.medium,
        updatedAt: Date.now()
      });
      return resolveItem(message.ctx);
    }

    case 'CLEAR_BINDING': {
      await deleteBinding(message.bindingKey);
      return true;
    }

    case 'GET_EPISODE_COMMENTS': {
      let token = '';
      try {
        const auth = await getValidAccessToken(false);
        token = auth.token;
      } catch {
        // Anonymous comment read still works even if token refresh failed
      }
      return getEpisodeComments(message.episodeId, token || undefined, message.forceRefresh);
    }

    case 'START_OAUTH_LOGIN': {
      const clientId = message.clientId.trim();
      const clientSecret = message.clientSecret.trim();
      if (!clientId || !clientSecret) {
        throw new Error('请填写 Bangumi App ID 和 App Secret');
      }

      const oauthConfig = { clientId, clientSecret };
      await setAuthState({ oauthConfig });

      const redirectUri = chrome.identity.getRedirectURL('oauth');
      const state = crypto.randomUUID();
      const authUrl = buildOAuthAuthorizeUrl(clientId, redirectUri, state);

      const callbackUrl = await launchWebAuthFlow(authUrl);
      const code = parseOAuthCallbackUrl(callbackUrl, state);
      const tokenRes = await exchangeOAuthCode(clientId, clientSecret, code, redirectUri);
      const user = await getMe(tokenRes.access_token);
      const expiresInSec = typeof tokenRes.expires_in === 'number' ? tokenRes.expires_in : 604800;

      await setAuthState({
        authMode: 'oauth',
        token: tokenRes.access_token,
        refreshToken: tokenRes.refresh_token ?? '',
        tokenExpiresAt: Date.now() + expiresInSec * 1000,
        user,
        oauthConfig
      });

      return getAuthState();
    }

    case 'REFRESH_OAUTH_TOKEN': {
      const current = await getAuthState();
      if (current.authMode !== 'oauth' || !current.refreshToken) {
        throw new Error('当前不是 OAuth 登录状态，无法自动刷新');
      }
      await getValidAccessToken(true);
      return getAuthState();
    }

    case 'VERIFY_TOKEN': {
      const trimmed = message.token.trim();
      if (!trimmed) {
        await clearAuthTokens();
        return null;
      }
      const user = await getMe(trimmed);
      await setTokenAndUser(trimmed, user);
      return user;
    }

    case 'LOGOUT': {
      await clearAuthTokens();
      return true;
    }

    case 'GET_USER_COLLECTION': {
      return withAuthRetry(async (token, user) => {
        if (!token || !user) return null;
        return getUserSubjectCollection(token, user.username, message.subjectId);
      });
    }

    case 'UPDATE_SUBJECT_COLLECTION': {
      return withAuthRetry(async (token) => {
        if (!token) {
          throw new Error('请先在扩展弹窗中完成 Bangumi 授权登录');
        }
        await updateUserSubjectCollection(token, message.subjectId, message.payload);
        return true;
      });
    }

    case 'GET_EPISODE_STATUS': {
      return withAuthRetry(async (token) => {
        if (!token) return 0;
        return getUserEpisodeStatus(token, message.subjectId, message.episodeId);
      });
    }

    case 'UPDATE_EPISODE_STATUS': {
      return withAuthRetry(async (token) => {
        if (!token) {
          throw new Error('请先在扩展弹窗中完成 Bangumi 授权登录');
        }
        await updateUserEpisodeStatus(
          token,
          message.subjectId,
          message.episodeId,
          message.status
        );
        return true;
      });
    }

    case 'SYNC_ORIGINS': {
      await syncRegisteredContentScripts();
      return true;
    }

    case 'CLEAR_CACHE': {
      await clearCache();
      return true;
    }
  }
}

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender,
    sendResponse: (response: ExtensionResponse) => void
  ) => {
    handleMessage(message)
      .then((data) => {
        sendResponse({ ok: true, data });
      })
      .catch((err: unknown) => {
        const errorMessage = err instanceof Error ? err.message : String(err);
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : undefined;
        sendResponse({ ok: false, error: errorMessage, code });
      });

    return true;
  }
);
