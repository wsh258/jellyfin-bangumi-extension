import { CACHE_TTL, getCache, setCache } from '../shared/storage';
import type {
  BangumiCollection,
  BangumiEpisode,
  BangumiEpisodeCollection,
  BangumiSubject,
  BangumiUser,
  EpisodeCollectionType,
  EpisodeCommentsPayload,
  SubjectCollectionType
} from '../shared/types';

const API_BASE = 'https://api.bgm.tv/v0';
const NEXT_P1_BASE = 'https://next.bgm.tv/p1';
const BGM_WEB_BASE = 'https://bgm.tv';
const REQUEST_TIMEOUT_MS = 12000;

export class BangumiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.name = 'BangumiApiError';
    this.status = status;
    this.code = code;
  }
}

async function bgmFetchJson<T>(
  url: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json'
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }

    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { title?: string; description?: string };
        detail = errJson.description || errJson.title || detail;
      } catch {
        // ignore non-json error body
      }
      const code =
        res.status === 401
          ? 'UNAUTHORIZED'
          : res.status === 404
            ? 'NOT_FOUND'
            : res.status === 429
              ? 'RATE_LIMITED'
              : 'HTTP_ERROR';
      throw new BangumiApiError(detail, res.status, code);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    if (!text) {
      return undefined as T;
    }
    return JSON.parse(text) as T;
  } catch (err) {
    if (err instanceof BangumiApiError) throw err;
    if ((err as Error)?.name === 'AbortError') {
      throw new BangumiApiError('请求 Bangumi 超时，请稍后重试', 408, 'TIMEOUT');
    }
    throw new BangumiApiError((err as Error)?.message || '网络请求失败', 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}

export async function searchSubjects(
  keyword: string,
  animeOnly = true
): Promise<BangumiSubject[]> {
  const trimmed = keyword.trim();
  if (!trimmed) return [];

  const cacheKey = `search:${animeOnly ? 'anime' : 'all'}:${trimmed.toLowerCase()}`;
  const cached = await getCache<BangumiSubject[]>(cacheKey);
  if (cached) return cached;

  const payload = {
    keyword: trimmed,
    sort: 'match',
    ...(animeOnly ? { filter: { type: [2] } } : {})
  };

  const res = await bgmFetchJson<{ data?: BangumiSubject[] }>(
    `${API_BASE}/search/subjects?limit=10&offset=0`,
    {
      method: 'POST',
      body: payload
    }
  );

  const list = Array.isArray(res?.data) ? res.data : [];
  await setCache(cacheKey, list, CACHE_TTL.search);
  return list;
}

export async function getSubject(subjectId: number): Promise<BangumiSubject> {
  const cacheKey = `subject:${subjectId}`;
  const cached = await getCache<BangumiSubject>(cacheKey);
  if (cached) return cached;

  const subject = await bgmFetchJson<BangumiSubject>(`${API_BASE}/subjects/${subjectId}`);
  await setCache(cacheKey, subject, CACHE_TTL.subject);
  return subject;
}

export async function getEpisodeById(episodeId: number): Promise<BangumiEpisode> {
  const cacheKey = `episode:${episodeId}`;
  const cached = await getCache<BangumiEpisode>(cacheKey);
  if (cached) return cached;

  const episode = await bgmFetchJson<BangumiEpisode>(`${API_BASE}/episodes/${episodeId}`);
  await setCache(cacheKey, episode, CACHE_TTL.episodes);
  return episode;
}

export async function getEpisodes(
  subjectId: number,
  type?: 0 | 1,
  targetEp?: number
): Promise<BangumiEpisode[]> {
  const cacheKey = `episodes:${subjectId}:${type ?? 'all'}`;
  const cached = await getCache<BangumiEpisode[]>(cacheKey);
  if (cached) return cached;

  const all: BangumiEpisode[] = [];
  let offset = 0;
  const limit = 100;
  const maxPages = 12; // cap at 1200 episodes to avoid runaway loops on long-running anime

  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      subject_id: String(subjectId),
      limit: String(limit),
      offset: String(offset)
    });
    if (type !== undefined) {
      params.set('type', String(type));
    }

    const res = await bgmFetchJson<{ data?: BangumiEpisode[]; total?: number }>(
      `${API_BASE}/episodes?${params.toString()}`
    );
    const chunk = Array.isArray(res?.data) ? res.data : [];
    all.push(...chunk);

    if (
      targetEp !== undefined &&
      chunk.some((ep) => ep.ep === targetEp || ep.sort === targetEp)
    ) {
      // Found the target episode in this page; if full list is small, keep going, else stop early
      if (chunk.length < limit) break;
    }

    const total = typeof res?.total === 'number' ? res.total : all.length;
    offset += chunk.length;
    if (chunk.length < limit || offset >= total) {
      break;
    }
  }

  // Only cache complete fetches when targetEp wasn't used to short-circuit
  await setCache(cacheKey, all, CACHE_TTL.episodes);
  return all;
}

export async function getMe(token: string): Promise<BangumiUser> {
  return bgmFetchJson<BangumiUser>(`${API_BASE}/me`, { token });
}

export async function getUserSubjectCollection(
  token: string,
  username: string,
  subjectId: number
): Promise<BangumiCollection | null> {
  try {
    return await bgmFetchJson<BangumiCollection>(
      `${API_BASE}/users/${encodeURIComponent(username)}/collections/${subjectId}`,
      { token }
    );
  } catch (err) {
    if (err instanceof BangumiApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function updateUserSubjectCollection(
  token: string,
  subjectId: number,
  payload: { type?: SubjectCollectionType; rate?: number; comment?: string }
): Promise<void> {
  await bgmFetchJson<void>(`${API_BASE}/users/-/collections/${subjectId}`, {
    method: 'POST',
    token,
    body: payload
  });
}

export async function getUserEpisodeStatus(
  token: string,
  subjectId: number,
  episodeId: number
): Promise<EpisodeCollectionType> {
  let offset = 0;
  const limit = 100;

  for (let page = 0; page < 10; page++) {
    try {
      const res = await bgmFetchJson<{
        data?: BangumiEpisodeCollection[];
        total?: number;
      }>(
        `${API_BASE}/users/-/collections/${subjectId}/episodes?limit=${limit}&offset=${offset}`,
        { token }
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      const found = list.find((item) => item.episode?.id === episodeId);
      if (found) return found.type;

      const total = typeof res?.total === 'number' ? res.total : list.length;
      offset += list.length;
      if (list.length < limit || offset >= total) break;
    } catch (err) {
      if (err instanceof BangumiApiError && err.status === 404) {
        return 0;
      }
      throw err;
    }
  }

  return 0;
}

export async function updateUserEpisodeStatus(
  token: string,
  subjectId: number,
  episodeId: number,
  type: EpisodeCollectionType
): Promise<void> {
  try {
    await bgmFetchJson<void>(`${API_BASE}/users/-/collections/-/episodes/${episodeId}`, {
      method: 'PUT',
      token,
      body: { type }
    });
  } catch (err) {
    // Bangumi requires the subject to be in the user's collection before marking episodes
    if (err instanceof BangumiApiError && (err.status === 400 || err.status === 404)) {
      await updateUserSubjectCollection(token, subjectId, { type: 3 });
      await bgmFetchJson<void>(`${API_BASE}/users/-/collections/-/episodes/${episodeId}`, {
        method: 'PUT',
        token,
        body: { type }
      });
      return;
    }
    throw err;
  }
}

export async function getEpisodeComments(
  episodeId: number,
  token?: string,
  forceRefresh = false
): Promise<EpisodeCommentsPayload> {
  const cacheKey = `comments:${episodeId}`;
  if (!forceRefresh) {
    const cached = await getCache<EpisodeCommentsPayload>(cacheKey);
    if (cached) return cached;
  }

  // 1. Prefer next.bgm.tv p1 JSON API
  try {
    const raw = await bgmFetchJson<unknown>(
      `${NEXT_P1_BASE}/episodes/${episodeId}/comments`,
      { token: token || undefined }
    );
    if (raw && (Array.isArray(raw) || typeof raw === 'object')) {
      const payload: EpisodeCommentsPayload = { source: 'p1', raw };
      await setCache(cacheKey, payload, CACHE_TTL.comments);
      return payload;
    }
  } catch {
    // Fall through to HTML scraping fallback
  }

  // 2. Fallback to bgm.tv/ep/{id} HTML page
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${BGM_WEB_BASE}/ep/${episodeId}`, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Accept: 'text/html,application/xhtml+xml'
      },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new BangumiApiError(`获取网页吐槽箱失败 (HTTP ${res.status})`, res.status);
    }
    const html = await res.text();
    const payload: EpisodeCommentsPayload = { source: 'html', html };
    await setCache(cacheKey, payload, CACHE_TTL.comments);
    return payload;
  } finally {
    clearTimeout(timer);
  }
}
