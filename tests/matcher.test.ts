import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeTitle,
  resolveEpisode,
  resolveItem,
  scoreCandidate
} from '../src/background/matcher';
import type { BangumiEpisode, BangumiSubject, JellyfinItemContext } from '../src/shared/types';

function makeSubject(overrides: Partial<BangumiSubject>): BangumiSubject {
  return {
    id: 1,
    type: 2,
    name: 'Test',
    name_cn: '测试',
    summary: '',
    rating: { rank: 100, total: 1000, count: {}, score: 8.0 },
    ...overrides
  };
}

describe('matcher', () => {
  it('normalizes titles across full-width, punctuation, and case', () => {
    expect(normalizeTitle('葬送のフリーレン！')).toBe('葬送のフリーレン');
    expect(normalizeTitle('Frieren: Beyond Journey’s End (2023)')).toBe(
      'frierenbeyondjourneysend2023'
    );
  });

  it('prefers exact Japanese original title & matching year over spin-off', () => {
    const ctx: JellyfinItemContext = {
      itemId: 'item-1',
      type: 'Series',
      name: '葬送的芙莉莲',
      originalTitle: '葬送のフリーレン',
      productionYear: 2023
    };

    const main = makeSubject({
      id: 400602,
      name: '葬送のフリーレン',
      name_cn: '葬送的芙莉莲',
      date: '2023-09-29',
      rating: { rank: 10, total: 20000, count: {}, score: 8.6 }
    });
    const sequel = makeSubject({
      id: 515759,
      name: '葬送のフリーレン 第2期',
      name_cn: '葬送的芙莉莲 第二季',
      date: '2026-01-01',
      rating: { rank: 50, total: 500, count: {}, score: 8.4 }
    });

    expect(scoreCandidate(main, ctx)).toBeGreaterThan(scoreCandidate(sequel, ctx));
  });

  it('boosts Season 2 candidate using season cue and season premiere date', () => {
    const ctx: JellyfinItemContext = {
      itemId: 'ep-1',
      type: 'Episode',
      name: '第 1 集',
      indexNumber: 1,
      parentIndexNumber: 2,
      seriesName: '辉夜大小姐想让我告白',
      seriesOriginalTitle: 'かぐや様は告らせたい',
      seriesYear: 2019,
      seasonPremiereDate: '2020-04-11T00:00:00Z'
    };

    const s1 = makeSubject({
      id: 248175,
      name: 'かぐや様は告らせたい～天才たちの恋愛頭脳戦～',
      name_cn: '辉夜大小姐想让我告白～天才们的恋爱头脑战～',
      date: '2019-01-12',
      rating: { rank: 50, total: 15000, count: {}, score: 8.0 }
    });
    const s2 = makeSubject({
      id: 292970,
      name: 'かぐや様は告らせたい？～天才たちの恋愛頭脳戦～',
      name_cn: '辉夜大小姐想让我告白？～天才们的恋爱头脑战～ 第2期',
      date: '2020-04-11',
      rating: { rank: 30, total: 18000, count: {}, score: 8.2 }
    });

    expect(scoreCandidate(s2, ctx)).toBeGreaterThan(scoreCandidate(s1, ctx));
  });

  it('resolves normal episodes, special episodes, and offset mapping', () => {
    const episodes: BangumiEpisode[] = [
      { id: 101, type: 0, name: 'ep1', name_cn: '第一集', sort: 1, ep: 1 },
      { id: 102, type: 0, name: 'ep2', name_cn: '第二集', sort: 2, ep: 2 },
      { id: 201, type: 1, name: 'sp1', name_cn: 'SP1', sort: 1, ep: 1 }
    ];

    expect(resolveEpisode(episodes, 2, false, 0)?.id).toBe(102);
    expect(resolveEpisode(episodes, 1, true, 0)?.id).toBe(201);
    // Split-cour continuous numbering: Jellyfin ep 14 with offset 12 -> Bangumi ep 2
    expect(resolveEpisode(episodes, 14, false, 12)?.id).toBe(102);
  });
});

describe('resolveItem with provider episode ID & fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubChromeStorage() {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined)
        }
      }
    });
  }

  it('resolves Episode via providerBangumiEpisodeId -> episode.subject_id', async () => {
    stubChromeStorage();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v0/episodes/1500001')) {
        return new Response(
          JSON.stringify({
            id: 1500001,
            subject_id: 400602,
            type: 0,
            name: 'ep1',
            name_cn: '第1集',
            sort: 1,
            ep: 1
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/v0/subjects/400602')) {
        return new Response(
          JSON.stringify(
            makeSubject({
              id: 400602,
              name: '葬送のフリーレン',
              name_cn: '葬送的芙莉莲'
            })
          ),
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const ctx: JellyfinItemContext = {
      itemId: 'jf-ep-1',
      type: 'Episode',
      name: '第1集',
      indexNumber: 1,
      parentIndexNumber: 1,
      seriesName: '葬送的芙莉莲',
      providerBangumiEpisodeId: 1500001
    };

    const res = await resolveItem(ctx);
    expect(res.subject?.id).toBe(400602);
    expect(res.episode?.id).toBe(1500001);
    expect(res.bindingSource).toBe('provider-id');
  });

  it('falls back to auto-search when providerBangumiEpisodeId returns 404', async () => {
    stubChromeStorage();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v0/episodes/999999999')) {
        return new Response(
          JSON.stringify({ title: 'Not Found', description: "resource can't be found" }),
          { status: 404 }
        );
      }
      if (url.includes('/v0/search/subjects')) {
        return new Response(
          JSON.stringify({
            data: [
              makeSubject({
                id: 400602,
                name: '葬送のフリーレン',
                name_cn: '葬送的芙莉莲',
                date: '2023-09-29'
              })
            ]
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/v0/subjects/400602')) {
        return new Response(
          JSON.stringify(
            makeSubject({
              id: 400602,
              name: '葬送のフリーレン',
              name_cn: '葬送的芙莉莲'
            })
          ),
          { status: 200 }
        );
      }
      if (url.includes('/v0/episodes?subject_id=400602')) {
        return new Response(
          JSON.stringify({
            data: [{ id: 1500001, type: 0, name: 'ep1', name_cn: '第1集', sort: 1, ep: 1 }],
            total: 1
          }),
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const ctx: JellyfinItemContext = {
      itemId: 'jf-ep-1',
      type: 'Episode',
      name: '第1集',
      indexNumber: 1,
      parentIndexNumber: 1,
      seriesName: '葬送的芙莉莲',
      providerBangumiEpisodeId: 999999999
    };

    const res = await resolveItem(ctx);
    expect(res.subject?.id).toBe(400602);
    expect(res.episode?.id).toBe(1500001);
    expect(res.bindingSource).toBe('auto-match');
  });
});
