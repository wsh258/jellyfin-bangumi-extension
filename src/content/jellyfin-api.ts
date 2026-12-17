import type { JellyfinItemContext, JellyfinItemType } from '../shared/types';

interface JellyfinServerCred {
  Id?: string;
  AccessToken?: string;
  UserId?: string;
  ManualAddress?: string;
  LocalAddress?: string;
  DateLastAccessed?: number;
}

interface JellyfinRawItem {
  Id: string;
  Type: string;
  Name: string;
  OriginalTitle?: string;
  ProductionYear?: number;
  PremiereDate?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  SeriesId?: string;
  SeriesName?: string;
  SeasonId?: string;
  SeasonName?: string;
  ProviderIds?: Record<string, string>;
}

export function parseJellyfinRoute(
  urlOrHash: string
): { itemId: string; serverId?: string } | null {
  const hashIdx = urlOrHash.indexOf('#');
  const hash = hashIdx >= 0 ? urlOrHash.slice(hashIdx) : urlOrHash;
  if (!hash) return null;

  // Matches #!/details?id=..., #/details?id=..., #!/item?id=...
  const match = hash.match(/^#!?\/(details|item)(?:\.html)?\?(.+)$/i);
  if (!match) return null;

  const params = new URLSearchParams(match[2]);
  const itemId = params.get('id');
  if (!itemId) return null;

  const serverId = params.get('serverId') || undefined;
  return { itemId, serverId };
}

export function getJellyfinCredentials(
  serverId?: string,
  storage: Pick<Storage, 'getItem'> = window.localStorage
): { accessToken: string; userId: string } | null {
  try {
    const raw = storage.getItem('jellyfin_credentials');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { Servers?: JellyfinServerCred[] };
    const servers = Array.isArray(parsed?.Servers) ? parsed.Servers : [];
    const valid = servers.filter((s) => Boolean(s.AccessToken && s.UserId));
    if (valid.length === 0) return null;

    if (serverId) {
      const exact = valid.find((s) => s.Id === serverId);
      if (exact && exact.AccessToken && exact.UserId) {
        return { accessToken: exact.AccessToken, userId: exact.UserId };
      }
    }

    valid.sort((a, b) => (b.DateLastAccessed ?? 0) - (a.DateLastAccessed ?? 0));
    const top = valid[0];
    if (!top.AccessToken || !top.UserId) return null;
    return { accessToken: top.AccessToken, userId: top.UserId };
  } catch {
    return null;
  }
}

export function getJellyfinBaseUrl(
  loc: Pick<Location, 'origin' | 'pathname'> = window.location
): string {
  const path = loc.pathname || '/';
  const webIdx = path.toLowerCase().indexOf('/web/');
  if (webIdx >= 0) {
    const prefix = path.slice(0, webIdx);
    return `${loc.origin}${prefix}`;
  }
  if (path.toLowerCase().endsWith('/web')) {
    const prefix = path.slice(0, -4);
    return `${loc.origin}${prefix}`;
  }
  return loc.origin;
}

function parseNumericProviderId(providerIds?: Record<string, string>): number | undefined {
  const raw = providerIds?.Bangumi ?? providerIds?.bangumi;
  return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

async function fetchJellyfinItem(
  baseUrl: string,
  userId: string,
  accessToken: string,
  itemId: string
): Promise<JellyfinRawItem | null> {
  const fields = 'OriginalTitle,PremiereDate,ProductionYear,ProviderIds';
  const url = `${baseUrl}/Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(
    itemId
  )}?Fields=${fields}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `MediaBrowser Client="JellyfinBangumiExt", Device="Browser", DeviceId="jf-bgm-ext", Version="1.0.0", Token="${accessToken}"`,
      'X-Emby-Token': accessToken,
      Accept: 'application/json'
    }
  });
  if (!res.ok) return null;
  return (await res.json()) as JellyfinRawItem;
}

const SUPPORTED_TYPES = new Set<JellyfinItemType>([
  'Series',
  'Season',
  'Episode',
  'Movie'
]);

export async function fetchJellyfinItemContext(
  itemId: string,
  serverId?: string
): Promise<JellyfinItemContext | null> {
  const creds = getJellyfinCredentials(serverId);
  if (!creds) return null;

  const baseUrl = getJellyfinBaseUrl();
  const item = await fetchJellyfinItem(baseUrl, creds.userId, creds.accessToken, itemId);
  if (!item) return null;

  if (!SUPPORTED_TYPES.has(item.Type as JellyfinItemType)) {
    return null;
  }

  const type = item.Type as JellyfinItemType;
  const itemBgmId = parseNumericProviderId(item.ProviderIds);

  // For Episode items, Jellyfin's ProviderIds.Bangumi holds the Bangumi Episode ID, not Subject ID.
  const providerBangumiEpisodeId = type === 'Episode' ? itemBgmId : undefined;
  let providerBangumiSubjectId = type !== 'Episode' ? itemBgmId : undefined;

  let seriesOriginalTitle: string | undefined;
  let seriesYear: number | undefined;
  let seriesName = item.SeriesName;
  let seriesBgmId: number | undefined;
  let seasonPremiereDate: string | undefined;

  if ((type === 'Season' || type === 'Episode') && item.SeriesId) {
    const series = await fetchJellyfinItem(
      baseUrl,
      creds.userId,
      creds.accessToken,
      item.SeriesId
    );
    if (series) {
      seriesName = series.Name || seriesName;
      seriesOriginalTitle = series.OriginalTitle;
      seriesYear = series.ProductionYear;
      seriesBgmId = parseNumericProviderId(series.ProviderIds);
      if (!providerBangumiSubjectId && type === 'Season' && (item.IndexNumber ?? 1) === 1) {
        providerBangumiSubjectId = seriesBgmId;
      }
    }
  }

  if (type === 'Episode' && item.SeasonId) {
    const season = await fetchJellyfinItem(
      baseUrl,
      creds.userId,
      creds.accessToken,
      item.SeasonId
    );
    if (season) {
      seasonPremiereDate = season.PremiereDate;
      if (!providerBangumiSubjectId) {
        providerBangumiSubjectId = parseNumericProviderId(season.ProviderIds);
      }
    }
  }

  if (type === 'Episode' && !providerBangumiSubjectId && (item.ParentIndexNumber ?? 1) === 1) {
    providerBangumiSubjectId = seriesBgmId;
  }

  if (type === 'Season') {
    seasonPremiereDate = item.PremiereDate;
  }

  return {
    itemId: item.Id,
    type,
    name: item.Name,
    originalTitle: item.OriginalTitle,
    productionYear: item.ProductionYear,
    premiereDate: item.PremiereDate,
    indexNumber: item.IndexNumber,
    parentIndexNumber: item.ParentIndexNumber,
    seriesId: item.SeriesId,
    seriesName,
    seriesOriginalTitle,
    seriesYear,
    seasonId: item.SeasonId,
    seasonName: item.SeasonName,
    seasonPremiereDate,
    providerBangumiSubjectId,
    providerBangumiEpisodeId
  };
}
