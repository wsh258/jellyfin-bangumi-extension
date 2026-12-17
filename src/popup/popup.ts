import {
  deleteBinding,
  getAuthState,
  getEnabledOrigins,
  getStorageStats,
  setEnabledOrigins
} from '../shared/storage';
import type { AuthState, BangumiUser, ExtensionMessage, ExtensionResponse } from '../shared/types';

async function sendBg<T>(msg: ExtensionMessage): Promise<T> {
  const res = (await chrome.runtime.sendMessage(msg)) as ExtensionResponse<T>;
  if (!res?.ok) {
    throw new Error(res?.error || '操作失败');
  }
  return res.data;
}

function normalizeOriginPattern(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.origin}/*`;
  } catch {
    return null;
  }
}

function isBuiltInOrigin(pattern: string): boolean {
  return (
    pattern === 'http://localhost:8096/*' || pattern === 'http://127.0.0.1:8096/*'
  );
}

function formatExpiry(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `有效期至 ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}（自动续期）`;
}

async function main() {
  const activeSiteText = document.getElementById('active-site-text') as HTMLElement;
  const btnToggleCurrent = document.getElementById('btn-toggle-current') as HTMLButtonElement;
  const manualOriginInput = document.getElementById('manual-origin-input') as HTMLInputElement;
  const btnAddOrigin = document.getElementById('btn-add-origin') as HTMLButtonElement;
  const originsList = document.getElementById('origins-list') as HTMLElement;

  const userCard = document.getElementById('user-card') as HTMLElement;
  const userAvatar = document.getElementById('user-avatar') as HTMLImageElement;
  const userNickname = document.getElementById('user-nickname') as HTMLElement;
  const authModeBadge = document.getElementById('auth-mode-badge') as HTMLElement;
  const userUsername = document.getElementById('user-username') as HTMLElement;
  const tokenExpiry = document.getElementById('token-expiry') as HTMLElement;
  const btnRefreshOAuth = document.getElementById('btn-refresh-oauth') as HTMLButtonElement;
  const btnLogout = document.getElementById('btn-logout') as HTMLButtonElement;

  const redirectUriInput = document.getElementById('redirect-uri-input') as HTMLInputElement;
  const btnCopyRedirect = document.getElementById('btn-copy-redirect') as HTMLButtonElement;
  const clientIdInput = document.getElementById('client-id-input') as HTMLInputElement;
  const clientSecretInput = document.getElementById('client-secret-input') as HTMLInputElement;
  const btnToggleSecret = document.getElementById('btn-toggle-secret') as HTMLButtonElement;
  const btnOAuthLogin = document.getElementById('btn-oauth-login') as HTMLButtonElement;

  const tokenInput = document.getElementById('token-input') as HTMLInputElement;
  const btnToggleToken = document.getElementById('btn-toggle-token') as HTMLButtonElement;
  const btnSaveToken = document.getElementById('btn-save-token') as HTMLButtonElement;
  const tokenMsg = document.getElementById('token-msg') as HTMLElement;

  const statsText = document.getElementById('stats-text') as HTMLElement;
  const btnClearCache = document.getElementById('btn-clear-cache') as HTMLButtonElement;
  const bindingsList = document.getElementById('bindings-list') as HTMLElement;

  let currentTabId: number | undefined;
  let currentPattern: string | null = null;

  async function refreshOriginsUI() {
    const origins = await getEnabledOrigins();
    originsList.innerHTML = '';

    if (origins.length === 0) {
      originsList.innerHTML = '<div class="hint">暂无额外自定义站点。</div>';
    } else {
      for (const pattern of origins) {
        const row = document.createElement('div');
        row.className = 'list-item';

        const label = document.createElement('span');
        label.textContent = pattern.replace(/\/\*$/, '');
        row.appendChild(label);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm';
        delBtn.textContent = '移除';
        delBtn.addEventListener('click', async () => {
          const next = (await getEnabledOrigins()).filter((o) => o !== pattern);
          await setEnabledOrigins(next);
          await sendBg({ type: 'SYNC_ORIGINS' });
          await refreshOriginsUI();
        });
        row.appendChild(delBtn);
        originsList.appendChild(row);
      }
    }

    if (currentPattern) {
      if (isBuiltInOrigin(currentPattern)) {
        btnToggleCurrent.textContent = '默认已启用';
        btnToggleCurrent.disabled = true;
      } else {
        const enabled = origins.includes(currentPattern);
        btnToggleCurrent.disabled = false;
        btnToggleCurrent.textContent = enabled ? '停用此站点' : '启用此站点';
        btnToggleCurrent.className = enabled ? 'btn' : 'btn btn-primary';
      }
    }
  }

  async function enableOrigin(pattern: string, injectTabId?: number) {
    const granted = await chrome.permissions.request({ origins: [pattern] });
    if (!granted) {
      throw new Error('未授予该站点访问权限');
    }
    const origins = await getEnabledOrigins();
    if (!origins.includes(pattern)) {
      await setEnabledOrigins([...origins, pattern]);
    }
    await sendBg({ type: 'SYNC_ORIGINS' });

    if (injectTabId !== undefined) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: injectTabId },
          files: ['content.js']
        });
      } catch {
        // Ignore if page is not ready or restricted
      }
    }
  }

  // Detect active tab
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.url) {
    currentTabId = activeTab.id;
    currentPattern = normalizeOriginPattern(activeTab.url);
    if (currentPattern) {
      activeSiteText.textContent = currentPattern.replace(/\/\*$/, '');
    } else {
      activeSiteText.textContent = '当前页面不支持注入';
      btnToggleCurrent.disabled = true;
    }
  } else {
    activeSiteText.textContent = '未检测到标签页';
    btnToggleCurrent.disabled = true;
  }

  btnToggleCurrent.addEventListener('click', async () => {
    if (!currentPattern) return;
    const origins = await getEnabledOrigins();
    if (origins.includes(currentPattern)) {
      await setEnabledOrigins(origins.filter((o) => o !== currentPattern));
      await sendBg({ type: 'SYNC_ORIGINS' });
    } else {
      await enableOrigin(currentPattern, currentTabId);
    }
    await refreshOriginsUI();
  });

  btnAddOrigin.addEventListener('click', async () => {
    const pattern = normalizeOriginPattern(manualOriginInput.value);
    if (!pattern) {
      activeSiteText.textContent = '请输入有效的 http/https 地址';
      return;
    }
    try {
      await enableOrigin(pattern);
      manualOriginInput.value = '';
      await refreshOriginsUI();
    } catch (err) {
      activeSiteText.textContent = (err as Error).message;
    }
  });

  // OAuth 2.0 & Token UI
  const redirectUri = chrome.identity.getRedirectURL('oauth');
  redirectUriInput.value = redirectUri;

  btnCopyRedirect.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      tokenMsg.textContent = '回调地址已复制到剪贴板。';
    } catch {
      redirectUriInput.select();
      tokenMsg.textContent = '请手动全选复制上方回调地址。';
    }
  });

  btnToggleSecret.addEventListener('click', () => {
    const isPassword = clientSecretInput.type === 'password';
    clientSecretInput.type = isPassword ? 'text' : 'password';
    btnToggleSecret.textContent = isPassword ? '隐藏' : '显示';
  });

  function renderAuthState(state: AuthState) {
    clientIdInput.value = state.oauthConfig.clientId;
    clientSecretInput.value = state.oauthConfig.clientSecret;
    tokenInput.value = state.authMode === 'manual' ? state.token : '';

    if (state.user && state.token) {
      userCard.classList.remove('hidden');
      userAvatar.src = state.user.avatar?.medium || state.user.avatar?.small || '';
      userNickname.textContent = state.user.nickname || state.user.username;
      userUsername.textContent = `@${state.user.username} (ID: ${state.user.id})`;
      authModeBadge.textContent =
        state.authMode === 'oauth' ? 'OAuth 2.0' : '手动 Token';
      tokenExpiry.textContent =
        state.authMode === 'oauth' ? formatExpiry(state.tokenExpiresAt) : '';
      btnRefreshOAuth.classList.toggle('hidden', state.authMode !== 'oauth');
    } else {
      userCard.classList.add('hidden');
      btnRefreshOAuth.classList.add('hidden');
    }
  }

  const initialAuth = await getAuthState();
  renderAuthState(initialAuth);

  btnOAuthLogin.addEventListener('click', async () => {
    const clientId = clientIdInput.value.trim();
    const clientSecret = clientSecretInput.value.trim();
    if (!clientId || !clientSecret) {
      tokenMsg.textContent = '请先填写 App ID 和 App Secret。';
      return;
    }

    tokenMsg.textContent = '正在打开 Bangumi 授权窗口...';
    btnOAuthLogin.disabled = true;
    try {
      const nextState = await sendBg<AuthState>({
        type: 'START_OAUTH_LOGIN',
        clientId,
        clientSecret
      });
      renderAuthState(nextState);
      tokenMsg.textContent = nextState.user
        ? `OAuth 授权成功，欢迎 ${nextState.user.nickname}！`
        : 'OAuth 授权成功！';
    } catch (err) {
      tokenMsg.textContent = `OAuth 授权失败：${(err as Error).message}`;
    } finally {
      btnOAuthLogin.disabled = false;
    }
  });

  btnRefreshOAuth.addEventListener('click', async () => {
    tokenMsg.textContent = '正在刷新 OAuth Token...';
    btnRefreshOAuth.disabled = true;
    try {
      const nextState = await sendBg<AuthState>({ type: 'REFRESH_OAUTH_TOKEN' });
      renderAuthState(nextState);
      tokenMsg.textContent = 'OAuth Token 已刷新。';
    } catch (err) {
      tokenMsg.textContent = `刷新失败：${(err as Error).message}`;
    } finally {
      btnRefreshOAuth.disabled = false;
    }
  });

  btnToggleToken.addEventListener('click', () => {
    const isPassword = tokenInput.type === 'password';
    tokenInput.type = isPassword ? 'text' : 'password';
    btnToggleToken.textContent = isPassword ? '隐藏' : '显示';
  });

  btnSaveToken.addEventListener('click', async () => {
    const nextToken = tokenInput.value.trim();
    tokenMsg.textContent = nextToken ? '正在验证 Token...' : '正在清除 Token...';
    btnSaveToken.disabled = true;
    try {
      const verifiedUser = await sendBg<BangumiUser | null>({
        type: 'VERIFY_TOKEN',
        token: nextToken
      });
      const nextState = await getAuthState();
      renderAuthState(nextState);
      tokenMsg.textContent = verifiedUser
        ? `验证成功，欢迎 ${verifiedUser.nickname}！`
        : '已清除 Token。';
    } catch (err) {
      tokenMsg.textContent = `验证失败：${(err as Error).message}`;
    } finally {
      btnSaveToken.disabled = false;
    }
  });

  btnLogout.addEventListener('click', async () => {
    await sendBg({ type: 'LOGOUT' });
    const nextState = await getAuthState();
    renderAuthState(nextState);
    tokenMsg.textContent = '已退出 Bangumi 账号。';
  });

  // Stats & Bindings
  async function refreshStatsUI() {
    const stats = await getStorageStats();
    statsText.textContent = `已缓存 ${stats.cacheCount} 条数据 · 手动绑定 ${stats.bindingCount} 项`;
    bindingsList.innerHTML = '';

    const entries = Object.entries(stats.bindings);
    if (entries.length === 0) {
      bindingsList.innerHTML = '<div class="hint">暂无手动绑定记录。</div>';
      return;
    }

    for (const [key, binding] of entries) {
      const item = document.createElement('div');
      item.className = 'list-item';

      const text = document.createElement('span');
      text.title = `${key} -> Subject #${binding.subjectId}`;
      text.textContent = `${binding.subjectName} (#${binding.subjectId}${
        binding.offset ? `, Offset ${binding.offset}` : ''
      })`;
      item.appendChild(text);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        await deleteBinding(key);
        await refreshStatsUI();
      });
      item.appendChild(delBtn);

      bindingsList.appendChild(item);
    }
  }

  btnClearCache.addEventListener('click', async () => {
    await sendBg({ type: 'CLEAR_CACHE' });
    await refreshStatsUI();
  });

  await refreshOriginsUI();
  await refreshStatsUI();
}

void main();
