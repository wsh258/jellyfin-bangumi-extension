import { escapeHtml } from './bbcode';
import type { BangumiComment } from './types';

function toTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw.trim().replace(' ', 'T'));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function extractAvatarUrl(rawUser: Record<string, unknown> | undefined): string | undefined {
  if (!rawUser) return undefined;
  const avatar = rawUser.avatar;
  if (typeof avatar === 'string') return normalizeBgmUrl(avatar);
  if (avatar && typeof avatar === 'object') {
    const obj = avatar as Record<string, unknown>;
    const candidate = obj.medium || obj.large || obj.small;
    if (typeof candidate === 'string') return normalizeBgmUrl(candidate);
  }
  return undefined;
}

function normalizeBgmUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `https://bgm.tv${trimmed}`;
  return trimmed;
}

function normalizeSingleP1Comment(
  item: Record<string, unknown>,
  floorIndex: string
): BangumiComment {
  const rawUser = (item.user ?? item.creator) as Record<string, unknown> | undefined;
  const username =
    typeof rawUser?.username === 'string'
      ? rawUser.username
      : String(rawUser?.id ?? 'unknown');
  const nickname =
    typeof rawUser?.nickname === 'string' && rawUser.nickname
      ? rawUser.nickname
      : username;

  const state = typeof item.state === 'number' ? item.state : 0;
  const isDeleted = Boolean(item.deleted || state === 5 || state === 6 || state === 7);

  const rawReplies = Array.isArray(item.replies)
    ? (item.replies as Array<Record<string, unknown>>)
    : [];

  const rawReactions = Array.isArray(item.reactions)
    ? (item.reactions as Array<Record<string, unknown>>)
        .map((r) => ({
          value: Number(r.value ?? 0),
          count: Array.isArray(r.users) ? r.users.length : Number(r.count ?? 0)
        }))
        .filter((r) => r.count > 0)
    : undefined;

  return {
    id: String(item.id ?? floorIndex),
    floor: floorIndex,
    user: {
      username,
      nickname,
      avatar: extractAvatarUrl(rawUser)
    },
    content: isDeleted ? '该评论已被删除或折叠' : String(item.content ?? item.comment ?? ''),
    contentType: 'bbcode',
    createdAt: toTimestampMs(item.createdAt ?? item.created_at),
    replies: rawReplies.map((r, idx) =>
      normalizeSingleP1Comment(r, `${floorIndex}-${idx + 1}`)
    ),
    isDeleted,
    reactions: rawReactions && rawReactions.length > 0 ? rawReactions : undefined
  };
}

/**
 * Normalizes responses from next.bgm.tv/p1/episodes/{id}/comments.
 */
export function normalizeP1Comments(raw: unknown): BangumiComment[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.data)) list = obj.data;
    else if (Array.isArray(obj.comments)) list = obj.comments;
  }

  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeSingleP1Comment(item, String(idx + 1)));
}

function isAllowedHref(href: string): boolean {
  try {
    const u = new URL(href, 'https://bgm.tv');
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isAllowedImgSrc(src: string): string | null {
  try {
    const normalized = normalizeBgmUrl(src);
    const u = new URL(normalized);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    // ignore invalid urls
  }
  return null;
}

const STICKER_PATH_PATTERN = /\/(?:tv_vs|tv_500|musume|blake)\//i;

/**
 * Sanitizes an HTML element from bgm.tv comment DOM using a strict allowlist walker.
 */
function sanitizeBgmHtmlNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
    return '';
  }

  const inner = Array.from(el.childNodes).map(sanitizeBgmHtmlNode).join('');

  if (tag === 'br') return '<br>';
  if (tag === 'strong' || tag === 'b') return `<strong>${inner}</strong>`;
  if (tag === 'em' || tag === 'i') return `<em>${inner}</em>`;
  if (tag === 'u') return `<u>${inner}</u>`;
  if (tag === 'del' || tag === 's') return `<del>${inner}</del>`;
  if (tag === 'code') return `<code>${inner}</code>`;
  if (tag === 'blockquote') return `<blockquote>${inner}</blockquote>`;
  if (tag === 'p') return `${inner}<br>`;

  if (tag === 'div') {
    if (el.classList.contains('quote')) {
      return `<blockquote>${inner}</blockquote>`;
    }
    return inner ? `${inner}<br>` : '';
  }

  if (tag === 'span') {
    if (
      el.classList.contains('text_mask') ||
      el.getAttribute('style')?.includes('background-color:#555')
    ) {
      return `<span class="bgm-mask" tabindex="0" role="button" title="点击显示剧透">${inner}</span>`;
    }
    return inner;
  }

  if (tag === 'a') {
    if (inner.includes('class="bgm-img-link"')) {
      return inner;
    }
    const rawHref = el.getAttribute('href') ?? '';
    const resolved = rawHref.startsWith('/') ? `https://bgm.tv${rawHref}` : rawHref;
    if (!isAllowedHref(resolved)) return inner;
    return `<a href="${escapeHtml(resolved)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
  }

  if (tag === 'img') {
    const rawSrc = el.getAttribute('src') ?? '';
    const safeSrc = isAllowedImgSrc(rawSrc);
    if (!safeSrc) return '';
    const escapedSrc = escapeHtml(safeSrc);
    const alt = escapeHtml(el.getAttribute('alt') ?? '评论图片');
    const isSmile = safeSrc.includes('/img/smiles/') || el.classList.contains('smile');
    if (isSmile) {
      const cls = STICKER_PATH_PATTERN.test(safeSrc)
        ? 'bgm-emoji bgm-sticker'
        : 'bgm-emoji';
      return `<img class="${cls}" src="${escapedSrc}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">`;
    }
    return `<a class="bgm-img-link" href="${escapedSrc}" target="_blank" rel="noopener noreferrer" data-lightbox-src="${escapedSrc}"><img class="bgm-comment-img" src="${escapedSrc}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer"></a>`;
  }

  return inner;
}

function parseMetaTimestamp(metaText: string): { floor?: string; timeText?: string; timestamp: number } {
  const floorMatch = metaText.match(/#(\d+(?:-\d+)?)/);
  const dateMatch = metaText.match(/(\d{4}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/);
  const timeText = dateMatch ? dateMatch[1] : undefined;
  let timestamp = 0;
  if (timeText) {
    const parsed = Date.parse(timeText.replace(' ', 'T') + ':00+08:00');
    if (!Number.isNaN(parsed)) timestamp = parsed;
  }
  return {
    floor: floorMatch ? floorMatch[1] : undefined,
    timeText,
    timestamp
  };
}

function extractBackgroundAvatar(avatarAnchor: Element | null): string | undefined {
  if (!avatarAnchor) return undefined;
  const img = avatarAnchor.querySelector('img');
  if (img?.getAttribute('src')) {
    return normalizeBgmUrl(img.getAttribute('src')!);
  }
  const span = avatarAnchor.querySelector('span[style]');
  const style = span?.getAttribute('style') ?? avatarAnchor.getAttribute('style') ?? '';
  const match = style.match(/url\(['"]?([^'")]+)['"]?\)/i);
  return match ? normalizeBgmUrl(match[1]) : undefined;
}

/**
 * Parses HTML from https://bgm.tv/ep/{ep_id} into structured BangumiComment[].
 * Must run in a DOM environment (Content Script or jsdom).
 */
export function parseBgmHtmlComments(html: string): BangumiComment[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const rows = doc.querySelectorAll('#comment_list .row_reply');
  const comments: BangumiComment[] = [];

  rows.forEach((row, index) => {
    const postId = (row.getAttribute('id') ?? `row_${index}`).replace(/^post_/, '');
    const authorLink =
      row.querySelector(':scope > .inner > strong > a.l') ??
      row.querySelector(':scope > .inner > a.l') ??
      row.querySelector('.re_info ~ strong a.l');
    const nickname = authorLink?.textContent?.trim() || '匿名用户';
    const userHref = authorLink?.getAttribute('href') ?? '';
    const username =
      userHref.split('/').filter(Boolean).pop() ||
      row.getAttribute('data-item-user') ||
      nickname;

    const avatarAnchor = row.querySelector(':scope > a.avatar');
    const avatar = extractBackgroundAvatar(avatarAnchor);

    const metaEl =
      row.querySelector(':scope > .inner > .re_info') ??
      row.querySelector(':scope > .inner > .tip_j') ??
      row.querySelector('.re_info, .tip_j');
    const meta = parseMetaTimestamp(metaEl?.textContent ?? '');

    const messageEl =
      row.querySelector(':scope > .inner > .reply_content > .message') ??
      row.querySelector(':scope > .inner > .reply_content') ??
      row.querySelector('.reply_content .message, .reply_content');

    const contentHtml = messageEl
      ? Array.from(messageEl.childNodes).map(sanitizeBgmHtmlNode).join('').replace(/^(<br>)+|(<br>)+$/g, '')
      : '';

    const subReplyEls = row.querySelectorAll('.topic_sub_reply .sub_reply_bg');
    const replies: BangumiComment[] = [];

    subReplyEls.forEach((sub, subIndex) => {
      const subId = (sub.getAttribute('id') ?? `${postId}_${subIndex}`).replace(/^post_/, '');
      const subAuthor =
        sub.querySelector('.inner strong a.l') ?? sub.querySelector('.inner a.l');
      const subNickname = subAuthor?.textContent?.trim() || '匿名用户';
      const subUserHref = subAuthor?.getAttribute('href') ?? '';
      const subUsername = subUserHref.split('/').filter(Boolean).pop() || subNickname;
      const subAvatar = extractBackgroundAvatar(sub.querySelector('a.avatar'));
      const subMetaEl = sub.querySelector('.re_info, .tip_j');
      const subMeta = parseMetaTimestamp(subMetaEl?.textContent ?? '');
      const subMsgEl =
        sub.querySelector('.cmt_sub_content') ??
        sub.querySelector('.sub_reply_content') ??
        sub.querySelector('.message');
      const subHtml = subMsgEl
        ? Array.from(subMsgEl.childNodes).map(sanitizeBgmHtmlNode).join('').replace(/^(<br>)+|(<br>)+$/g, '')
        : '';

      replies.push({
        id: subId,
        floor: subMeta.floor ?? `${meta.floor ?? index + 1}-${subIndex + 1}`,
        user: {
          username: subUsername,
          nickname: subNickname,
          avatar: subAvatar
        },
        content: subHtml,
        contentType: 'html-text',
        createdAt: subMeta.timestamp,
        createdAtText: subMeta.timeText,
        replies: []
      });
    });

    comments.push({
      id: postId,
      floor: meta.floor ?? String(index + 1),
      user: {
        username,
        nickname,
        avatar
      },
      content: contentHtml,
      contentType: 'html-text',
      createdAt: meta.timestamp,
      createdAtText: meta.timeText,
      replies
    });
  });

  return comments;
}
