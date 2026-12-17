import { escapeHtml, renderBbcode } from '../../shared/bbcode';
import { normalizeP1Comments, parseBgmHtmlComments } from '../../shared/comment-parser';
import type {
  BangumiComment,
  BangumiEpisode,
  BangumiSubject,
  EpisodeCollectionType,
  EpisodeCommentsPayload
} from '../../shared/types';
import { sendRpc } from './rating-card';

type SortMode = 'asc' | 'desc' | 'replies';

const PAGE_SIZE = 20;

const EP_STATUS_BUTTONS: Array<{ status: EpisodeCollectionType; label: string }> = [
  { status: 2, label: '看过' },
  { status: 1, label: '想看' },
  { status: 3, label: '抛弃' },
  { status: 0, label: '撤回' }
];

function formatTime(comment: BangumiComment): string {
  if (comment.createdAtText) return comment.createdAtText;
  if (!comment.createdAt) return '';
  const d = new Date(comment.createdAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function renderCommentContent(comment: BangumiComment): string {
  if (comment.isDeleted) {
    return `<span class="muted">${escapeHtml(comment.content)}</span>`;
  }
  if (comment.contentType === 'html-text') {
    return comment.content || '<span class="muted">（无文字内容）</span>';
  }
  return renderBbcode(comment.content) || '<span class="muted">（无文字内容）</span>';
}

export function renderCommentBox(
  container: HTMLElement,
  subject: BangumiSubject,
  episode: BangumiEpisode
): void {
  let comments: BangumiComment[] = [];
  let sourceLabel = '';
  let loading = true;
  let errorMsg = '';
  let sortMode: SortMode = 'asc';
  let hideSpoilers = true;
  let currentPage = 1;
  let hasToken = false;
  let epStatus: EpisodeCollectionType = 0;
  let epStatusNotice = '';
  const expandedReplies = new Set<string>();

  async function loadEpisodeStatus() {
    try {
      const storageData = await chrome.storage.local.get(['token']);
      hasToken = Boolean(typeof storageData.token === 'string' && storageData.token);
      if (!hasToken) {
        draw();
        return;
      }
      epStatus = await sendRpc<EpisodeCollectionType>({
        type: 'GET_EPISODE_STATUS',
        subjectId: subject.id,
        episodeId: episode.id
      });
      draw();
    } catch {
      draw();
    }
  }

  async function loadComments(forceRefresh = false) {
    loading = true;
    errorMsg = '';
    draw();

    try {
      const payload = await sendRpc<EpisodeCommentsPayload>({
        type: 'GET_EPISODE_COMMENTS',
        episodeId: episode.id,
        forceRefresh
      });

      if (payload.source === 'p1') {
        comments = normalizeP1Comments(payload.raw);
        sourceLabel = 'p1 API';
      } else {
        comments = parseBgmHtmlComments(payload.html ?? '');
        sourceLabel = '网页解析';
      }
      currentPage = 1;
    } catch (err) {
      errorMsg = (err as Error).message || '加载吐槽失败';
    } finally {
      loading = false;
      draw();
    }
  }

  function getSortedComments(): BangumiComment[] {
    const copy = [...comments];
    if (sortMode === 'desc') {
      copy.reverse();
    } else if (sortMode === 'replies') {
      copy.sort((a, b) => b.replies.length - a.replies.length);
    }
    return copy;
  }

  function draw() {
    const sorted = getSortedComments();
    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageItems = sorted.slice(startIdx, startIdx + PAGE_SIZE);

    const epTitle = `EP.${episode.sort} ${episode.name_cn || episode.name || ''}`.trim();

    container.innerHTML = `
      <div class="card ${hideSpoilers ? '' : 'hide-spoilers-off'}">
        <div class="comment-toolbar">
          <div class="toolbar-group">
            <div class="brand">
              <span class="brand-dot"></span>
              <span>单集吐槽箱</span>
            </div>
            <span class="badge">${escapeHtml(epTitle)}</span>
            <span class="badge badge-pink">${comments.length} 条吐槽</span>
            ${sourceLabel ? `<span class="badge">${escapeHtml(sourceLabel)}</span>` : ''}
          </div>

          <div class="toolbar-group">
            ${
              hasToken
                ? `<div class="toolbar-group" style="gap:4px;">
                    <span class="muted">点格子：</span>
                    ${EP_STATUS_BUTTONS.map(
                      (b) =>
                        `<button type="button" class="btn btn-sm ${
                          epStatus === b.status && b.status !== 0 ? 'btn-active' : ''
                        }" data-ep-status="${b.status}">${b.label}</button>`
                    ).join('')}
                  </div>`
                : ''
            }
            <select class="input" id="comment-sort">
              <option value="asc" ${sortMode === 'asc' ? 'selected' : ''}>按楼层正序</option>
              <option value="desc" ${sortMode === 'desc' ? 'selected' : ''}>按楼层倒序</option>
              <option value="replies" ${sortMode === 'replies' ? 'selected' : ''}>最多回复</option>
            </select>
            <button type="button" class="btn btn-sm ${hideSpoilers ? 'btn-active' : ''}" id="btn-toggle-spoilers">
              ${hideSpoilers ? '剧透遮罩: 开' : '剧透遮罩: 关'}
            </button>
            <button type="button" class="btn btn-sm" id="btn-refresh-comments">刷新</button>
            <a class="btn btn-primary btn-sm" href="https://bgm.tv/ep/${episode.id}#reply_wrapper" target="_blank" rel="noopener noreferrer">
              去 Bangumi 写吐槽 ↗
            </a>
          </div>
        </div>

        ${epStatusNotice ? `<div class="muted" style="margin-bottom:8px;">${escapeHtml(epStatusNotice)}</div>` : ''}

        ${
          loading
            ? `<div class="comment-list">
                <div class="skeleton"></div>
                <div class="skeleton"></div>
                <div class="skeleton"></div>
              </div>`
            : errorMsg
              ? `<div class="warning-box">
                  <span>加载单集吐槽失败：${escapeHtml(errorMsg)}</span>
                  <button type="button" class="btn btn-sm" id="btn-retry-comments">重试</button>
                </div>`
              : pageItems.length === 0
                ? `<div class="muted" style="padding:18px 0;text-align:center;">
                    本集暂无吐槽，点击右上角「去 Bangumi 写吐槽」抢占沙发吧。
                  </div>`
                : `<div class="comment-list">
                    ${pageItems
                      .map((c) => {
                        const initial = escapeHtml((c.user.nickname || '?').slice(0, 1).toUpperCase());
                        const isExpanded = expandedReplies.has(c.id);
                        const visibleReplies = isExpanded ? c.replies : c.replies.slice(0, 2);
                        const hiddenCount = c.replies.length - visibleReplies.length;

                        return `
                          <div class="comment-item">
                            <div class="avatar">
                              ${
                                c.user.avatar
                                  ? `<img src="${escapeHtml(c.user.avatar)}" alt="${initial}" loading="lazy">`
                                  : initial
                              }
                            </div>
                            <div class="comment-main">
                              <div class="comment-meta">
                                <a class="comment-author" href="https://bgm.tv/user/${encodeURIComponent(c.user.username)}" target="_blank" rel="noopener noreferrer">
                                  ${escapeHtml(c.user.nickname)}
                                </a>
                                ${c.floor ? `<span class="comment-floor">#${escapeHtml(c.floor)}</span>` : ''}
                                <span class="comment-time">${escapeHtml(formatTime(c))}</span>
                              </div>
                              <div class="comment-body">${renderCommentContent(c)}</div>
                              ${
                                c.replies.length > 0
                                  ? `<div class="sub-replies">
                                      ${visibleReplies
                                        .map(
                                          (r) => `
                                          <div class="sub-reply">
                                            <strong>${escapeHtml(r.user.nickname)}</strong>
                                            <span class="comment-time">${escapeHtml(formatTime(r))}</span>：
                                            <span class="comment-body" style="font-size:12.5px;">${renderCommentContent(r)}</span>
                                          </div>
                                        `
                                        )
                                        .join('')}
                                      ${
                                        hiddenCount > 0
                                          ? `<div>
                                              <button type="button" class="btn btn-sm" data-expand-id="${escapeHtml(c.id)}">
                                                展开剩余 ${hiddenCount} 条回复
                                              </button>
                                            </div>`
                                          : isExpanded && c.replies.length > 2
                                            ? `<div>
                                                <button type="button" class="btn btn-sm" data-collapse-id="${escapeHtml(c.id)}">
                                                  收起回复
                                                </button>
                                              </div>`
                                            : ''
                                      }
                                    </div>`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
        }

        ${
          !loading && !errorMsg && totalPages > 1
            ? `<div class="pagination">
                <button type="button" class="btn btn-sm" id="btn-prev-page" ${currentPage <= 1 ? 'disabled' : ''}>上一页</button>
                <span class="muted">第 ${currentPage} / ${totalPages} 页</span>
                <button type="button" class="btn btn-sm" id="btn-next-page" ${currentPage >= totalPages ? 'disabled' : ''}>下一页</button>
              </div>`
            : ''
        }
      </div>
    `;

    // Bind interactive handlers
    container.querySelector('#comment-sort')?.addEventListener('change', (e) => {
      sortMode = (e.target as HTMLSelectElement).value as SortMode;
      currentPage = 1;
      draw();
    });

    container.querySelector('#btn-toggle-spoilers')?.addEventListener('click', () => {
      hideSpoilers = !hideSpoilers;
      draw();
    });

    container.querySelector('#btn-refresh-comments')?.addEventListener('click', () => {
      void loadComments(true);
    });

    container.querySelector('#btn-retry-comments')?.addEventListener('click', () => {
      void loadComments(true);
    });

    container.querySelector('#btn-prev-page')?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        draw();
      }
    });

    container.querySelector('#btn-next-page')?.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        draw();
      }
    });

    container.querySelectorAll('.bgm-mask').forEach((mask) => {
      mask.addEventListener('click', () => {
        mask.classList.toggle('revealed');
      });
    });

    const openLightbox = (src: string) => {
      const rootNode = container.getRootNode();
      const targetRoot: ParentNode =
        rootNode instanceof ShadowRoot ? rootNode : document.body;
      const existing = targetRoot.querySelector('#jf-bgm-lightbox');
      if (existing) existing.remove();

      const backdrop = document.createElement('div');
      backdrop.id = 'jf-bgm-lightbox';
      backdrop.className = 'lightbox-backdrop';
      backdrop.innerHTML = `
        <img class="lightbox-img" src="${escapeHtml(src)}" alt="图片预览" referrerpolicy="no-referrer">
        <div class="lightbox-bar">
          <a class="btn btn-sm" href="${escapeHtml(src)}" target="_blank" rel="noopener noreferrer">新标签页打开原图 ↗</a>
          <button type="button" class="btn btn-primary btn-sm" data-lightbox-close>关闭</button>
        </div>
      `;

      const close = () => {
        window.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
      };
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') close();
      };

      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) close();
      });
      backdrop
        .querySelector('[data-lightbox-close]')
        ?.addEventListener('click', close);
      window.addEventListener('keydown', onKeyDown);

      (rootNode instanceof ShadowRoot ? rootNode : document.body).appendChild(backdrop);
    };

    container.querySelectorAll<HTMLAnchorElement>('.bgm-img-link').forEach((link) => {
      link.addEventListener('click', (ev) => {
        const mask = link.closest('.bgm-mask');
        if (mask && hideSpoilers && !mask.classList.contains('revealed')) {
          ev.preventDefault();
          return;
        }
        const src = link.dataset.lightboxSrc || link.href;
        if (!src || link.querySelector('.bgm-img-error')) return;
        ev.preventDefault();
        openLightbox(src);
      });
    });

    container.querySelectorAll<HTMLImageElement>('.bgm-comment-img').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          const fallback = document.createElement('span');
          fallback.className = 'bgm-img-error';
          fallback.textContent = '[图片加载失败，点击查看原图 ↗]';
          img.replaceWith(fallback);
        },
        { once: true }
      );
    });

    container.querySelectorAll('[data-expand-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.expandId;
        if (id) expandedReplies.add(id);
        draw();
      });
    });

    container.querySelectorAll('[data-collapse-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.collapseId;
        if (id) expandedReplies.delete(id);
        draw();
      });
    });

    container.querySelectorAll('[data-ep-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = Number((btn as HTMLElement).dataset.epStatus) as EpisodeCollectionType;
        epStatusNotice = '正在同步点格子状态...';
        draw();
        try {
          await sendRpc<boolean>({
            type: 'UPDATE_EPISODE_STATUS',
            subjectId: subject.id,
            episodeId: episode.id,
            status: nextStatus
          });
          epStatus = nextStatus;
          epStatusNotice = '点格子已同步';
        } catch (err) {
          epStatusNotice = `同步失败: ${(err as Error).message}`;
        }
        draw();
      });
    });
  }

  void loadEpisodeStatus();
  void loadComments(false);
}
