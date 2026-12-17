import { getBindings } from '../shared/storage';
import type {
  BangumiEpisode,
  BangumiSubject,
  BindingSource,
  JellyfinItemContext,
  ResolvedItemResult
} from '../shared/types';
import { getEpisodeById, getEpisodes, getSubject, searchSubjects } from './bangumi-api';

export function normalizeTitle(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_:：·・!！?？.,，。'"“”‘’()（）\[\]【】~～]+/g, '')
    .trim();
}

function bigrams(str: string): string[] {
  if (str.length < 2) return str ? [str] : [];
  const res: string[] = [];
  for (let i = 0; i < str.length - 1; i++) {
    res.push(str.slice(i, i + 2));
  }
  return res;
}

export function diceSimilarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const ba = bigrams(na);
  const bb = bigrams(nb);
  if (ba.length === 0 || bb.length === 0) return 0;

  const map = new Map<string, number>();
  for (const g of ba) {
    map.set(g, (map.get(g) ?? 0) + 1);
  }

  let intersection = 0;
  for (const g of bb) {
    const count = map.get(g) ?? 0;
    if (count > 0) {
      intersection++;
      map.set(g, count - 1);
    }
  }

  return (2 * intersection) / (ba.length + bb.length);
}

function extractYear(dateStr?: string): number | undefined {
  if (!dateStr) return undefined;
  const m = dateStr.match(/^(\d{4})/);
  return m ? Number(m[1]) : undefined;
}

function getSeasonNumber(ctx: JellyfinItemContext): number | undefined {
  if (ctx.type === 'Season') return ctx.indexNumber;
  if (ctx.type === 'Episode') return ctx.parentIndexNumber;
  return undefined;
}

function hasSeasonCue(title: string, seasonNumber: number): boolean {
  if (seasonNumber <= 1) return false;
  const lower = title.toLowerCase();
  const romanMap: Record<number, string> = {
    2: 'ii',
    3: 'iii',
    4: 'iv',
    5: 'v',
    6: 'vi'
  };
  const chineseNum: Record<number, string> = {
    2: '二',
    3: '三',
    4: '四',
    5: '五',
    6: '六'
  };

  const patterns = [
    new RegExp(`第\\s*0?${seasonNumber}\\s*[季期部]`),
    new RegExp(`season\\s*0?${seasonNumber}\\b`, 'i'),
    new RegExp(`\\bs0?${seasonNumber}\\b`, 'i'),
    new RegExp(`\\bpart\\s*0?${seasonNumber}\\b`, 'i'),
    new RegExp(`(?:\\s|^)${seasonNumber}(?:期|nd|rd|th)?$`, 'i')
  ];
  if (chineseNum[seasonNumber]) {
    patterns.push(new RegExp(`第\\s*${chineseNum[seasonNumber]}\\s*[季期部]`));
  }
  if (romanMap[seasonNumber]) {
    patterns.push(new RegExp(`(?:\\s|[^a-z])${romanMap[seasonNumber]}$`, 'i'));
  }

  return patterns.some((p) => p.test(lower));
}

export function scoreCandidate(
  candidate: BangumiSubject,
  ctx: JellyfinItemContext
): number {
  const seasonNum = getSeasonNumber(ctx);
  const queryTitles = [
    ctx.seriesOriginalTitle,
    ctx.seriesName,
    ctx.originalTitle,
    ctx.name
  ].filter((t): t is string => Boolean(t && t.trim()));

  const candTitles = [candidate.name, candidate.name_cn].filter((t): t is string =>
    Boolean(t && t.trim())
  );

  let bestTitleScore = 0;
  for (const qt of queryTitles) {
    const nq = normalizeTitle(qt);
    for (const ct of candTitles) {
      const nc = normalizeTitle(ct);
      if (!nq || !nc) continue;
      if (nq === nc) {
        bestTitleScore = Math.max(bestTitleScore, 60);
      } else {
        const sim = diceSimilarity(nq, nc);
        let score = sim * 35;
        if (nc.includes(nq) || nq.includes(nc)) {
          score = Math.max(score, 32);
        }
        bestTitleScore = Math.max(bestTitleScore, score);
      }
    }
  }

  let totalScore = bestTitleScore;

  // Year scoring (use seasonPremiereDate when resolving a Season > 1 or Episode in Season > 1)
  const targetYear =
    (seasonNum && seasonNum > 1 ? extractYear(ctx.seasonPremiereDate) : undefined) ??
    extractYear(ctx.premiereDate) ??
    ctx.productionYear ??
    ctx.seriesYear;
  const candYear = extractYear(candidate.date);

  if (targetYear && candYear) {
    const diff = Math.abs(targetYear - candYear);
    if (diff === 0) totalScore += 25;
    else if (diff === 1) totalScore += 10;
    else if (diff > 2) totalScore -= 15;
  }

  // Season cue / airdate proximity boost for Season 2+
  if (seasonNum && seasonNum > 1) {
    if (candTitles.some((t) => hasSeasonCue(t, seasonNum))) {
      totalScore += 30;
    } else if (ctx.seasonPremiereDate && candidate.date) {
      const t1 = Date.parse(ctx.seasonPremiereDate);
      const t2 = Date.parse(candidate.date);
      if (!Number.isNaN(t1) && !Number.isNaN(t2)) {
        const days = Math.abs(t1 - t2) / (1000 * 60 * 60 * 24);
        if (days <= 90) totalScore += 25;
      }
    }
  }

  // Mild popularity tie-breaker
  const votes = candidate.rating?.total ?? 0;
  totalScore += Math.min(10, Math.log10(votes + 1) * 2.5);

  return totalScore;
}

export function resolveEpisode(
  episodes: BangumiEpisode[],
  epNumber: number | undefined,
  isSpecial: boolean,
  offset: number
): BangumiEpisode | null {
  if (epNumber === undefined || epNumber === null || Number.isNaN(epNumber)) {
    return null;
  }
  const targetEp = epNumber - offset;
  const targetType = isSpecial ? 1 : 0;

  const sameType = episodes.filter((e) => e.type === targetType);
  const pool = sameType.length > 0 ? sameType : episodes;

  return (
    pool.find((e) => e.ep === targetEp) ??
    pool.find((e) => e.sort === targetEp) ??
    null
  );
}

function buildSearchKeywords(ctx: JellyfinItemContext): string[] {
  const keywords: string[] = [];
  const seasonNum = getSeasonNumber(ctx);
  const baseOriginal = ctx.seriesOriginalTitle || (ctx.type !== 'Episode' ? ctx.originalTitle : undefined);
  const baseName = ctx.seriesName || (ctx.type !== 'Episode' ? ctx.name : undefined) || ctx.name;

  if (seasonNum && seasonNum > 1) {
    if (baseOriginal) keywords.push(`${baseOriginal} ${seasonNum}`);
    if (baseName) keywords.push(`${baseName} 第${seasonNum}季`);
  }

  if (baseOriginal) keywords.push(baseOriginal);
  if (baseName) keywords.push(baseName);

  // Deduplicate keeping order
  return Array.from(new Set(keywords.map((k) => k.trim()).filter(Boolean)));
}

export function getBindingKeyForScope(
  ctx: JellyfinItemContext,
  scope: 'season' | 'series' | 'item'
): string {
  if (scope === 'season' && ctx.seasonId) return `season:${ctx.seasonId}`;
  if (scope === 'series' && ctx.seriesId) return `series:${ctx.seriesId}`;
  return `item:${ctx.itemId}`;
}

export async function resolveItem(ctx: JellyfinItemContext): Promise<ResolvedItemResult> {
  const bindings = await getBindings();

  let matchedSubjectId: number | undefined;
  let preResolvedEpisode: BangumiEpisode | null = null;
  let offset = 0;
  let bindingSource: BindingSource = 'auto-match';
  let bindingKey: string | undefined;

  // 1. Check manual bindings (Season -> Series -> Item)
  const candidateKeys: Array<{ key: string; source: BindingSource }> = [];
  if (ctx.seasonId) {
    candidateKeys.push({ key: `season:${ctx.seasonId}`, source: 'manual-season' });
  }
  if (ctx.type === 'Season') {
    candidateKeys.push({ key: `season:${ctx.itemId}`, source: 'manual-season' });
  }
  if (ctx.seriesId) {
    candidateKeys.push({ key: `series:${ctx.seriesId}`, source: 'manual-series' });
  }
  if (ctx.type === 'Series') {
    candidateKeys.push({ key: `series:${ctx.itemId}`, source: 'manual-series' });
  }
  candidateKeys.push({ key: `item:${ctx.itemId}`, source: 'manual-item' });

  for (const ck of candidateKeys) {
    const b = bindings[ck.key];
    if (b) {
      matchedSubjectId = b.subjectId;
      offset = b.offset ?? 0;
      bindingSource = ck.source;
      bindingKey = ck.key;
      break;
    }
  }

  // 2. Check Jellyfin ProviderIds.Bangumi if present
  if (!matchedSubjectId && ctx.type === 'Episode' && ctx.providerBangumiEpisodeId) {
    try {
      const ep = await getEpisodeById(ctx.providerBangumiEpisodeId);
      if (typeof ep.subject_id === 'number' && ep.subject_id > 0) {
        matchedSubjectId = ep.subject_id;
        preResolvedEpisode = ep;
        bindingSource = 'provider-id';
      }
    } catch {
      // Stale or unknown episode ID; fall through to subject ID or auto-search
    }
  }

  if (!matchedSubjectId && ctx.providerBangumiSubjectId) {
    matchedSubjectId = ctx.providerBangumiSubjectId;
    bindingSource = 'provider-id';
  }

  // Fetch subject first when coming from manual binding or provider-id;
  // if provider-id fails (e.g. deleted/invalid ID), fall through to auto-search.
  let subject: BangumiSubject | null = null;
  if (matchedSubjectId) {
    try {
      subject = await getSubject(matchedSubjectId);
    } catch (err) {
      if (bindingSource === 'provider-id') {
        matchedSubjectId = undefined;
        preResolvedEpisode = null;
        bindingSource = 'auto-match';
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          subject: null,
          candidates: [],
          episode: null,
          episodesCount: 0,
          bindingSource,
          bindingKey,
          offset,
          warning: `手动绑定的条目 #${matchedSubjectId} 加载失败（${msg}），请重新搜索绑定或恢复自动匹配。`
        };
      }
    }
  }

  // 3. Auto-match via Bangumi search
  let candidates: BangumiSubject[] = [];
  if (!matchedSubjectId) {
    const keywords = buildSearchKeywords(ctx);
    const seen = new Map<number, BangumiSubject>();
    const animeOnly = ctx.type !== 'Movie';

    for (const kw of keywords.slice(0, 3)) {
      const res = await searchSubjects(kw, animeOnly);
      for (const s of res) {
        if (!seen.has(s.id)) seen.set(s.id, s);
      }
      // If we already found a very strong title + year match, skip extra queries
      const currentTop = Array.from(seen.values())
        .map((s) => ({ s, score: scoreCandidate(s, ctx) }))
        .sort((a, b) => b.score - a.score)[0];
      if (currentTop && currentTop.score >= 82) {
        break;
      }
    }

    // Fallback to all subject types if anime-only yielded nothing (e.g. live-action / special)
    if (seen.size === 0 && animeOnly && keywords[0]) {
      const fallback = await searchSubjects(keywords[0], false);
      for (const s of fallback) seen.set(s.id, s);
    }

    candidates = Array.from(seen.values())
      .map((s) => ({ s, score: scoreCandidate(s, ctx) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((item) => item.s);

    if (candidates.length > 0) {
      matchedSubjectId = candidates[0].id;
    }
  }

  if (!matchedSubjectId) {
    return {
      subject: null,
      candidates: [],
      episode: null,
      episodesCount: 0,
      bindingSource,
      offset,
      warning: '未能在 Bangumi 自动匹配到对应条目，请点击「手动搜索绑定」查找并绑定。'
    };
  }

  if (!subject) {
    subject = await getSubject(matchedSubjectId);
  }

  let episode: BangumiEpisode | null = null;
  let episodesCount = 0;
  let warning: string | undefined;

  if (ctx.type === 'Episode') {
    if (preResolvedEpisode && offset === 0 && !bindingKey) {
      episode = preResolvedEpisode;
      episodesCount = 1;
    } else {
      const isSpecial = ctx.parentIndexNumber === 0;
      const epNum = ctx.indexNumber;
      const targetEp = epNum !== undefined ? epNum - offset : undefined;
      const episodes = await getEpisodes(subject.id, isSpecial ? 1 : 0, targetEp);
      episodesCount = episodes.length;
      episode = resolveEpisode(episodes, epNum, isSpecial, offset);
      if (!episode) {
        warning = `未能自动定位到第 ${epNum ?? '?'} 集对应的 Bangumi 章节，请检查条目绑定或设置集数偏移（Offset）。`;
      }
    }
  }

  return {
    subject,
    candidates,
    episode,
    episodesCount,
    bindingSource,
    bindingKey,
    offset,
    warning
  };
}
