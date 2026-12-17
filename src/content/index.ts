import type { ResolvedItemResult } from '../shared/types';
import { fetchJellyfinItemContext, parseJellyfinRoute } from './jellyfin-api';
import { renderCommentBox } from './ui/comment-box';
import { renderRatingCard, sendRpc } from './ui/rating-card';
import { SHADOW_STYLES } from './ui/styles';

declare global {
  interface Window {
    __JELLYFIN_BGM_LOADED__?: boolean;
  }
}

const ROOT_ID = 'jf-bgm-root';

let activeRenderToken = 0;
let lastRenderedKey = '';
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function findActiveDetailContent(): HTMLElement | null {
  const pages = Array.from(
    document.querySelectorAll<HTMLElement>('#itemDetailPage, .itemDetailPage')
  );
  const visiblePage = pages.find(
    (p) => !p.classList.contains('hide') && p.offsetParent !== null
  );
  const targetPage = visiblePage ?? pages[pages.length - 1];
  if (!targetPage) return null;

  return (
    targetPage.querySelector<HTMLElement>('.detailPageContent') ??
    targetPage.querySelector<HTMLElement>('.detailPageWrapperContainer') ??
    targetPage
  );
}

function mountHostElement(detailContent: HTMLElement, itemId: string): ShadowRoot {
  const existing = detailContent.querySelector<HTMLElement>(`#${ROOT_ID}`);
  if (existing && existing.shadowRoot) {
    existing.dataset.itemId = itemId;
    return existing.shadowRoot;
  }

  // Clean up any stale roots elsewhere
  document.querySelectorAll(`#${ROOT_ID}`).forEach((el) => el.remove());

  const host = document.createElement('div');
  host.id = ROOT_ID;
  host.dataset.itemId = itemId;

  const primary = detailContent.querySelector('.detailPagePrimaryContainer');
  if (primary && primary.parentElement === detailContent) {
    primary.insertAdjacentElement('afterend', host);
  } else {
    detailContent.prepend(host);
  }

  const shadow = host.attachShadow({ mode: 'open' });
  return shadow;
}

function renderResolved(
  shadow: ShadowRoot,
  ctx: NonNullable<Awaited<ReturnType<typeof fetchJellyfinItemContext>>>,
  resolved: ResolvedItemResult,
  onRetry?: () => void
) {
  shadow.innerHTML = '';

  const styleEl = document.createElement('style');
  styleEl.textContent = SHADOW_STYLES;
  shadow.appendChild(styleEl);

  const stack = document.createElement('div');
  stack.className = 'jf-bgm-stack';
  shadow.appendChild(stack);

  const ratingWrap = document.createElement('div');
  stack.appendChild(ratingWrap);

  const commentWrap = document.createElement('div');
  stack.appendChild(commentWrap);

  const mountSubViews = (current: ResolvedItemResult) => {
    renderRatingCard(
      ratingWrap,
      shadow,
      ctx,
      current,
      (updated) => {
        mountSubViews(updated);
      },
      onRetry
    );

    commentWrap.innerHTML = '';
    if (ctx.type === 'Episode' && current.subject && current.episode) {
      renderCommentBox(commentWrap, current.subject, current.episode);
    }
  };

  mountSubViews(resolved);
}

async function evaluateCurrentPage(force = false) {
  const route = parseJellyfinRoute(window.location.href);
  if (!route) {
    lastRenderedKey = '';
    document.querySelectorAll(`#${ROOT_ID}`).forEach((el) => el.remove());
    return;
  }

  const detailContent = findActiveDetailContent();
  if (!detailContent) return;

  const renderKey = `${route.itemId}`;
  const existing = detailContent.querySelector<HTMLElement>(`#${ROOT_ID}`);
  if (!force && lastRenderedKey === renderKey && existing?.dataset.itemId === route.itemId) {
    return;
  }

  lastRenderedKey = renderKey;
  const myToken = ++activeRenderToken;
  const shadow = mountHostElement(detailContent, route.itemId);

  // Loading placeholder
  shadow.innerHTML = `
    <style>${SHADOW_STYLES}</style>
    <div class="card">
      <div class="brand" style="margin-bottom:10px;">
        <span class="brand-dot"></span>
        <span>正在匹配 Bangumi 数据...</span>
      </div>
      <div class="skeleton"></div>
    </div>
  `;

  try {
    const ctx = await fetchJellyfinItemContext(route.itemId, route.serverId);
    if (myToken !== activeRenderToken) return;

    if (!ctx) {
      // Unsupported item type (e.g. BoxSet, Person, Music) or not logged in yet
      document.querySelectorAll(`#${ROOT_ID}`).forEach((el) => el.remove());
      return;
    }

    try {
      const resolved = await sendRpc<ResolvedItemResult>({
        type: 'RESOLVE_ITEM',
        ctx
      });
      if (myToken !== activeRenderToken) return;

      renderResolved(shadow, ctx, resolved, () => {
        void evaluateCurrentPage(true);
      });
    } catch (resolveErr) {
      if (myToken !== activeRenderToken) return;
      const msg = resolveErr instanceof Error ? resolveErr.message : String(resolveErr);
      renderResolved(
        shadow,
        ctx,
        {
          subject: null,
          candidates: [],
          episode: null,
          episodesCount: 0,
          bindingSource: 'auto-match',
          offset: 0,
          warning: `加载 Bangumi 数据出错：${msg}。你仍可点击右上角「手动搜索绑定」。`
        },
        () => {
          void evaluateCurrentPage(true);
        }
      );
    }
  } catch (err) {
    if (myToken !== activeRenderToken) return;
    const msg = err instanceof Error ? err.message : String(err);
    shadow.innerHTML = `
      <style>${SHADOW_STYLES}</style>
      <div class="card">
        <div class="warning-box">
          <span>读取 Jellyfin 媒体信息出错：${msg.replace(/</g, '&lt;')}</span>
          <button type="button" class="btn btn-sm" id="btn-retry-all">重试</button>
        </div>
      </div>
    `;
    shadow.querySelector('#btn-retry-all')?.addEventListener('click', () => {
      void evaluateCurrentPage(true);
    });
  }
}

function scheduleEvaluation() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void evaluateCurrentPage(false);
  }, 180);
}

function bootstrap() {
  if (window.__JELLYFIN_BGM_LOADED__) return;
  window.__JELLYFIN_BGM_LOADED__ = true;

  window.addEventListener('hashchange', scheduleEvaluation);
  window.addEventListener('popstate', scheduleEvaluation);

  const observer = new MutationObserver(() => {
    scheduleEvaluation();
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  scheduleEvaluation();
}

bootstrap();
