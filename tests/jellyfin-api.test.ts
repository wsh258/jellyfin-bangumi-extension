import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchJellyfinItemContext,
  getJellyfinBaseUrl,
  getJellyfinCredentials,
  parseJellyfinRoute
} from '../src/content/jellyfin-api';

describe('jellyfin-api helpers', () => {
  it('parses Jellyfin hash routes across details and legacy item formats', () => {
    expect(
      parseJellyfinRoute('https://jf.example.com/web/#!/details?id=abc123&serverId=srv1')
    ).toEqual({ itemId: 'abc123', serverId: 'srv1' });

    expect(parseJellyfinRoute('#/item?id=xyz789')).toEqual({
      itemId: 'xyz789',
      serverId: undefined
    });

    expect(parseJellyfinRoute('https://jf.example.com/web/#!/home')).toBeNull();
  });

  it('picks matching server credentials or falls back to most recent access', () => {
    const fakeStorage = {
      getItem: () =>
        JSON.stringify({
          Servers: [
            { Id: 's1', AccessToken: 'tok1', UserId: 'u1', DateLastAccessed: 100 },
            { Id: 's2', AccessToken: 'tok2', UserId: 'u2', DateLastAccessed: 200 }
          ]
        })
    };

    expect(getJellyfinCredentials('s1', fakeStorage)).toEqual({
      accessToken: 'tok1',
      userId: 'u1'
    });
    expect(getJellyfinCredentials(undefined, fakeStorage)).toEqual({
      accessToken: 'tok2',
      userId: 'u2'
    });
  });

  it('derives base URL cleanly with and without reverse proxy subpath', () => {
    expect(
      getJellyfinBaseUrl({ origin: 'http://localhost:8096', pathname: '/web/index.html' })
    ).toBe('http://localhost:8096');

    expect(
      getJellyfinBaseUrl({
        origin: 'https://nas.example.com',
        pathname: '/jellyfin/web/index.html'
      })
    ).toBe('https://nas.example.com/jellyfin');
  });
});

describe('fetchJellyfinItemContext provider IDs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('stores Episode ProviderIds.Bangumi as providerBangumiEpisodeId and Season as providerBangumiSubjectId', async () => {
    localStorage.setItem(
      'jellyfin_credentials',
      JSON.stringify({
        Servers: [{ Id: 'srv1', AccessToken: 'tok', UserId: 'u1', DateLastAccessed: 100 }]
      })
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/Items/ep1')) {
        return new Response(
          JSON.stringify({
            Id: 'ep1',
            Type: 'Episode',
            Name: '第1集',
            IndexNumber: 1,
            ParentIndexNumber: 1,
            SeriesId: 'ser1',
            SeriesName: '某动画',
            SeasonId: 'sea1',
            ProviderIds: { Bangumi: '1600001' }
          }),
          { status: 200 }
        );
      }
      if (url.includes('/Items/ser1')) {
        return new Response(
          JSON.stringify({
            Id: 'ser1',
            Type: 'Series',
            Name: '某动画',
            OriginalTitle: 'Original Anime',
            ProductionYear: 2026
          }),
          { status: 200 }
        );
      }
      if (url.includes('/Items/sea1')) {
        return new Response(
          JSON.stringify({
            Id: 'sea1',
            Type: 'Season',
            Name: '第 1 季',
            ProviderIds: { Bangumi: '512345' }
          }),
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const ctx = await fetchJellyfinItemContext('ep1', 'srv1');
    expect(ctx).not.toBeNull();
    expect(ctx?.providerBangumiEpisodeId).toBe(1600001);
    expect(ctx?.providerBangumiSubjectId).toBe(512345);
  });
});
