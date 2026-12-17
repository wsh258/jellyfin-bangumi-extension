export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeAttributeUrl(escapedOrRaw: string): string | null {
  const unescaped = escapedOrRaw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  if (!isSafeHttpUrl(unescaped)) {
    return null;
  }
  return escapeHtml(unescaped);
}

const BGM_GIF_IDS = new Set([
  11, 23, 500, 501, 505, 515, 516, 517, 518, 519, 521, 522, 523
]);

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

export function getBangumiSmileUrl(
  num: number
): { url: string; isSticker: boolean } | null {
  if (!Number.isInteger(num) || num <= 0) return null;

  if (num <= 23) {
    const ext = BGM_GIF_IDS.has(num) ? 'gif' : 'png';
    return {
      url: `https://bgm.tv/img/smiles/bgm/${pad2(num)}.${ext}`,
      isSticker: false
    };
  }
  if (num >= 24 && num <= 125) {
    return {
      url: `https://bgm.tv/img/smiles/tv/${pad2(num - 23)}.gif`,
      isSticker: false
    };
  }
  if (num >= 200 && num <= 238) {
    return {
      url: `https://bgm.tv/img/smiles/tv_vs/bgm_${num}.png`,
      isSticker: true
    };
  }
  if (num >= 500 && num <= 529) {
    const ext = BGM_GIF_IDS.has(num) ? 'gif' : 'png';
    return {
      url: `https://bgm.tv/img/smiles/tv_500/bgm_${num}.${ext}`,
      isSticker: true
    };
  }
  return null;
}

export function replaceBangumiEmoticons(html: string): string {
  if (!html) return '';
  return html
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<') && segment.endsWith('>')) {
        return segment;
      }
      return segment
        .replace(/\(bgm(\d+)\)/gi, (full, rawNum: string) => {
          const info = getBangumiSmileUrl(Number(rawNum));
          if (!info) return full;
          const cls = info.isSticker ? 'bgm-emoji bgm-sticker' : 'bgm-emoji';
          return `<img class="${cls}" src="${info.url}" alt="${full}" title="${full}" loading="lazy" referrerpolicy="no-referrer">`;
        })
        .replace(/\(musume_(\d{1,2})\)/gi, (full, rawNum: string) => {
          const n = Number(rawNum);
          if (!Number.isInteger(n) || n <= 0) return full;
          const url = `https://bgm.tv/img/smiles/musume/musume_${pad2(n)}.gif`;
          return `<img class="bgm-emoji bgm-sticker" src="${url}" alt="${full}" title="${full}" loading="lazy" referrerpolicy="no-referrer">`;
        })
        .replace(/\(blake_(\d{1,2})\)/gi, (full, rawNum: string) => {
          const n = Number(rawNum);
          if (!Number.isInteger(n) || n <= 0) return full;
          const url = `https://bgm.tv/img/smiles/blake/blake_${pad2(n)}.gif`;
          return `<img class="bgm-emoji bgm-sticker" src="${url}" alt="${full}" title="${full}" loading="lazy" referrerpolicy="no-referrer">`;
        });
    })
    .join('');
}

function renderInlineImage(rawSrc: string): string {
  const safeSrc = sanitizeAttributeUrl(rawSrc);
  if (!safeSrc) return '[图片]';
  return `<a class="bgm-img-link" href="${safeSrc}" target="_blank" rel="noopener noreferrer" data-lightbox-src="${safeSrc}"><img class="bgm-comment-img" src="${safeSrc}" alt="评论图片" loading="lazy" referrerpolicy="no-referrer"></a>`;
}

/**
 * Renders Bangumi BBCode safely into HTML.
 * Escapes all raw HTML first, then applies allowlisted BBCode tags and emoticons.
 */
export function renderBbcode(input: string): string {
  if (!input) return '';

  let html = escapeHtml(input.replace(/\r\n/g, '\n'));

  // Handle [url=...]text[/url]
  html = html.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_m, rawHref: string, text: string) => {
    const safeHref = sanitizeAttributeUrl(rawHref);
    if (!safeHref) return text;
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });

  // Handle [url]https://...[/url]
  html = html.replace(/\[url\]([\s\S]*?)\[\/url\]/gi, (_m, rawHref: string) => {
    const safeHref = sanitizeAttributeUrl(rawHref);
    if (!safeHref) return rawHref;
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a>`;
  });

  // Handle [img]...[/img] and [img=W,H]...[/img]
  html = html.replace(/\[img(?:=[^\]]+)?\]([\s\S]*?)\[\/img\]/gi, (_m, rawSrc: string) => {
    return renderInlineImage(rawSrc);
  });

  // Handle [photo]...[/photo]
  html = html.replace(/\[photo\]([\s\S]*?)\[\/photo\]/gi, (_m, rawSrc: string) => {
    const trimmed = rawSrc.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      return renderInlineImage(trimmed);
    }
    if (/^[a-z0-9_-]+\/[a-z0-9_-]+\/[a-z0-9_.-]+$/i.test(trimmed)) {
      return renderInlineImage(`https://lain.bgm.tv/pic/photo/l/${trimmed}`);
    }
    return renderInlineImage(trimmed);
  });

  // Simple inline formatting & spoiler masks (apply iteratively for nested tags)
  for (let i = 0; i < 3; i++) {
    html = html
      .replace(
        /\[mask\]([\s\S]*?)\[\/mask\]/gi,
        '<span class="bgm-mask" tabindex="0" role="button" title="点击显示剧透">$1</span>'
      )
      .replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>')
      .replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>')
      .replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>')
      .replace(/\[s\]([\s\S]*?)\[\/s\]/gi, '<del>$1</del>')
      .replace(/\[code\]([\s\S]*?)\[\/code\]/gi, '<code>$1</code>')
      .replace(/\[quote\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>')
      .replace(/\[color=[^\]]+\]([\s\S]*?)\[\/color\]/gi, '$1')
      .replace(/\[size=[^\]]+\]([\s\S]*?)\[\/size\]/gi, '$1');
  }

  // Replace Bangumi emoticons in text nodes only (never inside HTML tags/attributes)
  html = replaceBangumiEmoticons(html);

  // Convert newlines to <br>
  html = html.replace(/\n/g, '<br>');

  return html;
}
