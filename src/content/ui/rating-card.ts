import { escapeHtml } from '../../shared/bbcode';
import type {
  BangumiCollection,
  BangumiSubject,
  BindingScope,
  ExtensionMessage,
  ExtensionResponse,
  JellyfinItemContext,
  ResolvedItemResult,
  SubjectCollectionType
} from '../../shared/types';

export type RpcSender = <T>(msg: ExtensionMessage) => Promise<T>;

export async function sendRpc<T>(msg: ExtensionMessage): Promise<T> {
  const res = (await chrome.runtime.sendMessage(msg)) as ExtensionResponse<T>;
  if (!res) {
    throw new Error('扩展后台无响应，请刷新页面重试');
  }
  if (!res.ok) {
    throw new Error(res.error || '请求失败');
  }
  return res.data;
}

const COLLECTION_LABELS: Array<{ type: SubjectCollectionType; label: string }> = [
  { type: 1, label: '想看' },
  { type: 3, label: '在看' },
  { type: 2, label: '看过' },
  { type: 4, label: '搁置' },
  { type: 5, label: '抛弃' }
];

function parseSubjectIdInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const urlMatch = trimmed.match(/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/(\d+)/i);
  if (urlMatch) return Number(urlMatch[1]);
  return null;
}

function sourceBadgeLabel(resolved: ResolvedItemResult): string {
  switch (resolved.bindingSource) {
    case 'manual-season':
      return '手动绑定 · 当前季';
    case 'manual-series':
      return '手动绑定 · 整部剧集';
    case 'manual-item':
      return '手动绑定 · 当前条目';
    case 'provider-id':
      return '元数据 ID';
    default:
      return '自动匹配';
  }
}

export function renderRatingCard(
  container: HTMLElement,
  shadowRoot: ShadowRoot,
  ctx: JellyfinItemContext,
  initialResolved: ResolvedItemResult,
  onReResolved: (next: ResolvedItemResult) => void,
  onRetry?: () => void
): void {
  let resolved = initialResolved;
  let userCollection: BangumiCollection | null = null;
  let hasToken = false;
  let selectedType: SubjectCollectionType = 3;
  let selectedRate = 0;
  let commentDraft = '';
  let statusMessage = '';

  async function loadCollection() {
    if (!resolved.subject) return;
    try {
      const storageData = await chrome.storage.local.get(['token']);
      hasToken = Boolean(typeof storageData.token === 'string' && storageData.token);
      if (!hasToken) {
        draw();
        return;
      }
      const col = await sendRpc<BangumiCollection | null>({
        type: 'GET_USER_COLLECTION',
        subjectId: resolved.subject.id
      });
      userCollection = col;
      if (col) {
        selectedType = col.type;
        selectedRate = col.rate ?? 0;
        commentDraft = col.comment ?? '';
      } else {
        selectedType = 3;
        selectedRate = 0;
        commentDraft = '';
      }
      draw();
    } catch {
      draw();
    }
  }

  function openBindingModal() {
    const existing = shadowRoot.getElementById('jf-bgm-bind-modal');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'jf-bgm-bind-modal';
    backdrop.className = 'modal-backdrop';

    const defaultKeyword =
      ctx.seriesOriginalTitle || ctx.seriesName || ctx.originalTitle || ctx.name;
    const defaultScope: BindingScope =
      ctx.seasonId || ctx.type === 'Season'
        ? 'season'
        : ctx.seriesId || ctx.type === 'Series'
          ? 'series'
          : 'item';

    backdrop.innerHTML = `
      <div class="modal-panel">
        <div class="modal-header">
          <div class="modal-title">切换 / 纠偏 Bangumi 条目</div>
          <button type="button" class="btn btn-sm" data-action="close">关闭</button>
        </div>
        <div class="muted">
          当前媒体：<strong>${escapeHtml(ctx.seriesName || ctx.name)}</strong>
          ${ctx.type === 'Episode' ? ` · 第 ${ctx.indexNumber ?? '?'} 集` : ''}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <label class="muted">绑定范围：</label>
          <select class="input" id="bind-scope">
            ${
              ctx.seasonId || ctx.type === 'Season'
                ? `<option value="season" ${defaultScope === 'season' ? 'selected' : ''}>仅当前季（推荐用于多季番）</option>`
                : ''
            }
            ${
              ctx.seriesId || ctx.type === 'Series'
                ? `<option value="series" ${defaultScope === 'series' ? 'selected' : ''}>整部剧集</option>`
                : ''
            }
            <option value="item" ${defaultScope === 'item' ? 'selected' : ''}>仅当前条目</option>
          </select>
          <label class="muted" style="margin-left:6px;">集数偏移 Offset：</label>
          <input class="input" id="bind-offset" type="number" value="${resolved.offset}" style="width:74px;" title="实际集号 - Offset = Bangumi 集号">
        </div>

        <div style="display:flex;gap:8px;">
          <input class="input" id="bind-search-input" style="flex:1;" placeholder="搜索 Bangumi 动画名称..." value="${escapeHtml(defaultKeyword)}">
          <button type="button" class="btn btn-primary" id="bind-search-btn">搜索</button>
        </div>

        <div style="display:flex;gap:8px;">
          <input class="input" id="bind-direct-input" style="flex:1;" placeholder="或直接输入 Bangumi URL / Subject ID（如 425998）">
          <button type="button" class="btn" id="bind-direct-btn">直接绑定</button>
        </div>

        <div id="bind-modal-msg" class="muted"></div>
        <div class="candidate-list" id="bind-candidates"></div>

        ${
          resolved.bindingKey
            ? `<div style="display:flex;justify-content:flex-end;">
                <button type="button" class="btn btn-sm" id="bind-clear-btn">恢复自动匹配</button>
              </div>`
            : ''
        }
      </div>
    `;

    shadowRoot.appendChild(backdrop);

    const candidatesEl = backdrop.querySelector('#bind-candidates') as HTMLElement;
    const msgEl = backdrop.querySelector('#bind-modal-msg') as HTMLElement;
    const searchInput = backdrop.querySelector('#bind-search-input') as HTMLInputElement;
    const directInput = backdrop.querySelector('#bind-direct-input') as HTMLInputElement;
    const offsetInput = backdrop.querySelector('#bind-offset') as HTMLInputElement;
    const scopeSelect = backdrop.querySelector('#bind-scope') as HTMLSelectElement;

    function renderCandidates(list: BangumiSubject[]) {
      if (list.length === 0) {
        candidatesEl.innerHTML = '<div class="muted">暂无候选结果，可尝试更换关键词或直接输入 ID。</div>';
        return;
      }
      candidatesEl.innerHTML = list
        .map(
          (s) => `
          <button type="button" class="candidate-item" data-subject-id="${s.id}">
            ${
              s.images?.small
                ? `<img src="${escapeHtml(s.images.small)}" alt="">`
                : '<div style="width:38px;height:52px;background:rgba(255,255,255,0.08);border-radius:5px;flex-shrink:0;"></div>'
            }
            <div style="flex:1;min-width:0;">
              <div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(s.name_cn || s.name)}
              </div>
              <div class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(s.name)} · ${escapeHtml(s.date || '未知年份')} · ★ ${
                  s.rating?.score ? s.rating.score.toFixed(1) : 'N/A'
                }
              </div>
            </div>
            <span class="badge">#${s.id}</span>
          </button>
        `
        )
        .join('');

      candidatesEl.querySelectorAll('.candidate-item').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const subjectId = Number((btn as HTMLElement).dataset.subjectId);
          await applyBinding(subjectId);
        });
      });
    }

    async function applyBinding(subjectId: number) {
      msgEl.textContent = '正在绑定并加载条目信息...';
      try {
        const offset = Number(offsetInput.value) || 0;
        const scope = scopeSelect.value as BindingScope;
        const nextResolved = await sendRpc<ResolvedItemResult>({
          type: 'SAVE_BINDING',
          ctx,
          scope,
          subjectId,
          offset
        });
        resolved = nextResolved;
        backdrop.remove();
        onReResolved(nextResolved);
      } catch (err) {
        msgEl.textContent = `绑定失败: ${(err as Error).message}`;
      }
    }

    async function doSearch() {
      const kw = searchInput.value.trim();
      if (!kw) return;
      msgEl.textContent = '正在搜索 Bangumi...';
      try {
        const list = await sendRpc<BangumiSubject[]>({
          type: 'SEARCH_SUBJECTS',
          keyword: kw,
          animeOnly: false
        });
        msgEl.textContent = `找到 ${list.length} 条结果，点击即可绑定：`;
        renderCandidates(list);
      } catch (err) {
        msgEl.textContent = `搜索失败: ${(err as Error).message}`;
      }
    }

    renderCandidates(resolved.candidates);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.remove();
    });
    backdrop.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      backdrop.remove();
    });
    backdrop.querySelector('#bind-search-btn')?.addEventListener('click', () => void doSearch());
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void doSearch();
    });
    backdrop.querySelector('#bind-direct-btn')?.addEventListener('click', () => {
      const parsed = parseSubjectIdInput(directInput.value);
      if (!parsed) {
        msgEl.textContent = '请输入有效的数字 ID 或 Bangumi 条目链接';
        return;
      }
      void applyBinding(parsed);
    });
    backdrop.querySelector('#bind-clear-btn')?.addEventListener('click', async () => {
      if (!resolved.bindingKey) return;
      msgEl.textContent = '正在清除手动绑定...';
      await sendRpc<boolean>({ type: 'CLEAR_BINDING', bindingKey: resolved.bindingKey });
      const next = await sendRpc<ResolvedItemResult>({ type: 'RESOLVE_ITEM', ctx });
      resolved = next;
      backdrop.remove();
      onReResolved(next);
    });
  }

  function renderScoreDistribution(subject: BangumiSubject): string {
    const counts = subject.rating?.count ?? {};
    const values: number[] = [];
    for (let i = 1; i <= 10; i++) {
      values.push(Number(counts[String(i)] ?? 0));
    }
    const max = Math.max(1, ...values);
    const total = Math.max(1, subject.rating?.total ?? values.reduce((a, b) => a + b, 0));

    return `
      <div class="dist-chart" title="1~10 分人数分布">
        ${values
          .map((cnt, idx) => {
            const score = idx + 1;
            const heightPct = Math.round((cnt / max) * 100);
            const sharePct = ((cnt / total) * 100).toFixed(1);
            return `
              <div class="dist-col" title="${score} 分：${cnt} 人 (${sharePct}%)">
                <div class="dist-bar-wrap">
                  <div class="dist-bar" style="height:${Math.max(4, heightPct)}%"></div>
                </div>
                <div class="dist-label">${score}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function draw() {
    const subject = resolved.subject;
    if (!subject) {
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div class="brand">
              <span class="brand-dot"></span>
              <span>Bangumi 评分与信息</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              ${onRetry ? '<button type="button" class="btn btn-sm" id="btn-retry-resolve">重试</button>' : ''}
              <button type="button" class="btn btn-primary btn-sm" id="btn-open-bind">手动搜索绑定</button>
            </div>
          </div>
          <div class="warning-box">
            <span>${escapeHtml(resolved.warning || '未能自动匹配到 Bangumi 条目。')}</span>
          </div>
        </div>
      `;
      container
        .querySelector('#btn-open-bind')
        ?.addEventListener('click', () => openBindingModal());
      if (onRetry) {
        container
          .querySelector('#btn-retry-resolve')
          ?.addEventListener('click', () => onRetry());
      }
      return;
    }

    const displayName = subject.name_cn || subject.name;
    const scoreText = subject.rating?.score ? subject.rating.score.toFixed(1) : 'N/A';
    const rankText = subject.rating?.rank ? `Rank #${subject.rating.rank}` : '暂无排名';
    const totalVotes = subject.rating?.total ?? 0;
    const compactMode = ctx.type === 'Episode';
    const topTags = (subject.tags ?? []).slice(0, 6);

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="brand">
            <span class="brand-dot"></span>
            <span>Bangumi 评分</span>
            <span class="badge badge-pink">${escapeHtml(sourceBadgeLabel(resolved))}</span>
            ${
              resolved.offset !== 0
                ? `<span class="badge">Offset ${resolved.offset > 0 ? `+${resolved.offset}` : resolved.offset}</span>`
                : ''
            }
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <a class="btn btn-sm" href="https://bgm.tv/subject/${subject.id}" target="_blank" rel="noopener noreferrer">
              前往 Bangumi ↗
            </a>
            <button type="button" class="btn btn-sm" id="btn-open-bind">切换 / 纠偏</button>
          </div>
        </div>

        ${
          resolved.warning
            ? `<div class="warning-box" style="margin-bottom:12px;">
                <span>${escapeHtml(resolved.warning)}</span>
                <button type="button" class="btn btn-sm" id="btn-fix-warning">调整绑定 / Offset</button>
              </div>`
            : ''
        }

        <div class="rating-body">
          <div class="subject-overview">
            ${
              !compactMode && subject.images?.medium
                ? `<img class="subject-cover" src="${escapeHtml(subject.images.medium)}" alt="${escapeHtml(displayName)}">`
                : ''
            }
            <div class="score-block">
              <div class="score-main">
                <span class="score-num">${scoreText}</span>
                <span class="rank-tag">${rankText}</span>
              </div>
              <div class="subject-title" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</div>
              <div class="subject-meta">
                ${totalVotes} 人评分 · ${escapeHtml(subject.date || '未知放送日')}
                ${subject.eps ? ` · 共 ${subject.eps} 话` : ''}
              </div>
            </div>
          </div>
          ${!compactMode ? renderScoreDistribution(subject) : ''}
        </div>

        ${
          !compactMode && topTags.length > 0
            ? `<div class="tags-row">
                ${topTags
                  .map((t) => `<span class="tag-chip">${escapeHtml(t.name)} (${t.count})</span>`)
                  .join('')}
              </div>`
            : ''
        }

        <div class="collection-bar">
          ${
            hasToken
              ? `
              <div class="collection-row">
                <span class="muted">我的进度：</span>
                ${COLLECTION_LABELS.map(
                  (c) =>
                    `<button type="button" class="btn btn-sm ${
                      userCollection && selectedType === c.type ? 'btn-active' : ''
                    }" data-col-type="${c.type}">${c.label}</button>`
                ).join('')}
              </div>
              <div class="collection-row">
                <span class="muted">我的评分：</span>
                <div class="stars-row">
                  ${Array.from({ length: 10 }, (_, idx) => idx + 1)
                    .map(
                      (n) =>
                        `<button type="button" class="rate-pill ${
                          selectedRate === n ? 'active' : ''
                        }" data-rate="${n}">${n}</button>`
                    )
                    .join('')}
                  ${
                    selectedRate > 0
                      ? `<button type="button" class="btn btn-sm" data-rate="0">清零</button>`
                      : ''
                  }
                </div>
              </div>
              ${
                !compactMode
                  ? `<div class="collection-row">
                      <input type="text" class="input comment-input-inline" id="col-comment-input" maxlength="200" placeholder="写一句 Bangumi 短评（可选）" value="${escapeHtml(commentDraft)}">
                      <button type="button" class="btn btn-primary btn-sm" id="btn-save-collection">保存评分/短评</button>
                      <span class="muted" id="col-status-msg">${escapeHtml(statusMessage)}</span>
                    </div>`
                  : statusMessage
                    ? `<div class="muted">${escapeHtml(statusMessage)}</div>`
                    : ''
              }
            `
              : `<div class="muted">提示：点击浏览器右上角扩展图标完成 Bangumi OAuth 授权登录，即可在此直接打分、收藏与点格子。</div>`
          }
        </div>
      </div>
    `;

    container
      .querySelector('#btn-open-bind')
      ?.addEventListener('click', () => openBindingModal());
    container
      .querySelector('#btn-fix-warning')
      ?.addEventListener('click', () => openBindingModal());

    if (hasToken) {
      container.querySelectorAll('[data-col-type]').forEach((el) => {
        el.addEventListener('click', async () => {
          const nextType = Number((el as HTMLElement).dataset.colType) as SubjectCollectionType;
          selectedType = nextType;
          await saveCollection({ type: nextType });
        });
      });

      container.querySelectorAll('[data-rate]').forEach((el) => {
        el.addEventListener('click', async () => {
          const nextRate = Number((el as HTMLElement).dataset.rate);
          selectedRate = nextRate;
          await saveCollection({ type: selectedType, rate: nextRate });
        });
      });

      const commentInput = container.querySelector('#col-comment-input') as HTMLInputElement | null;
      if (commentInput) {
        commentInput.addEventListener('input', () => {
          commentDraft = commentInput.value;
        });
      }

      container.querySelector('#btn-save-collection')?.addEventListener('click', () => {
        void saveCollection({
          type: selectedType,
          rate: selectedRate,
          comment: commentDraft
        });
      });
    }
  }

  async function saveCollection(payload: {
    type?: SubjectCollectionType;
    rate?: number;
    comment?: string;
  }) {
    if (!resolved.subject) return;
    statusMessage = '保存中...';
    draw();
    try {
      await sendRpc<boolean>({
        type: 'UPDATE_SUBJECT_COLLECTION',
        subjectId: resolved.subject.id,
        payload
      });
      userCollection = {
        subject_id: resolved.subject.id,
        type: payload.type ?? selectedType,
        rate: payload.rate ?? selectedRate,
        comment: payload.comment ?? commentDraft
      };
      statusMessage = '已同步到 Bangumi';
    } catch (err) {
      statusMessage = `保存失败: ${(err as Error).message}`;
    }
    draw();
  }

  draw();
  void loadCollection();
}
