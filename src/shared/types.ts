export type JellyfinItemType = 'Series' | 'Season' | 'Episode' | 'Movie';

export interface JellyfinItemContext {
  itemId: string;
  type: JellyfinItemType;
  name: string;
  originalTitle?: string;
  productionYear?: number;
  premiereDate?: string;
  indexNumber?: number; // Episode number (for Episode) or Season number (for Season)
  parentIndexNumber?: number; // Season number (for Episode)
  seriesId?: string;
  seriesName?: string;
  seriesOriginalTitle?: string;
  seriesYear?: number;
  seasonId?: string;
  seasonName?: string;
  seasonPremiereDate?: string;
  providerBangumiSubjectId?: number;
  providerBangumiEpisodeId?: number;
}

export interface BangumiImages {
  large?: string;
  common?: string;
  medium?: string;
  small?: string;
  grid?: string;
}

export interface BangumiRating {
  rank: number;
  total: number;
  count: Record<string, number>;
  score: number;
}

export interface BangumiSubject {
  id: number;
  type: number;
  name: string;
  name_cn: string;
  summary: string;
  date?: string;
  platform?: string;
  images?: BangumiImages;
  rating: BangumiRating;
  eps?: number;
  total_episodes?: number;
  volumes?: number;
  tags?: Array<{ name: string; count: number }>;
  meta_tags?: string[];
}

export interface BangumiEpisode {
  id: number;
  subject_id?: number;
  type: number; // 0: main, 1: SP, 2: OP, 3: ED
  name: string;
  name_cn: string;
  sort: number;
  ep?: number;
  airdate?: string;
  duration?: string;
  desc?: string;
  comment?: number;
}

export interface BangumiUser {
  id: number;
  username: string;
  nickname: string;
  avatar?: {
    large?: string;
    medium?: string;
    small?: string;
  };
  sign?: string;
}

// 1: Wish, 2: Collect (Watched), 3: Doing (Watching), 4: On Hold, 5: Dropped
export type SubjectCollectionType = 1 | 2 | 3 | 4 | 5;

export interface BangumiCollection {
  subject_id: number;
  type: SubjectCollectionType;
  rate: number;
  comment?: string;
  ep_status?: number;
  updated_at?: string;
  private?: boolean;
}

// 0: None, 1: Wish, 2: Done, 3: Dropped
export type EpisodeCollectionType = 0 | 1 | 2 | 3;

export interface BangumiEpisodeCollection {
  episode: BangumiEpisode;
  type: EpisodeCollectionType;
}

export interface BangumiCommentUser {
  username: string;
  nickname: string;
  avatar?: string;
}

export interface BangumiComment {
  id: string;
  floor?: string;
  user: BangumiCommentUser;
  content: string;
  contentType: 'bbcode' | 'html-text';
  createdAt: number; // Unix timestamp in ms, 0 if unknown
  createdAtText?: string;
  replies: BangumiComment[];
  isDeleted?: boolean;
  reactions?: Array<{ value: number; count: number }>;
}

export interface SubjectBinding {
  subjectId: number;
  offset: number;
  subjectName: string;
  subjectImage?: string;
  updatedAt: number;
}

export type BindingScope = 'season' | 'series' | 'item';

export type BindingSource =
  | 'manual-season'
  | 'manual-series'
  | 'manual-item'
  | 'provider-id'
  | 'auto-match';

export interface ResolvedItemResult {
  subject: BangumiSubject | null;
  candidates: BangumiSubject[];
  episode: BangumiEpisode | null;
  episodesCount: number;
  bindingSource: BindingSource;
  bindingKey?: string;
  offset: number;
  warning?: string;
}

export type AuthMode = 'none' | 'oauth' | 'manual';

export interface OAuthAppConfig {
  clientId: string;
  clientSecret: string;
}

export interface OAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  user_id?: number;
}

export interface AuthState {
  authMode: AuthMode;
  token: string;
  refreshToken: string;
  tokenExpiresAt: number;
  user: BangumiUser | null;
  oauthConfig: OAuthAppConfig;
}

export interface EpisodeCommentsPayload {
  source: 'p1' | 'html';
  raw?: unknown;
  html?: string;
}

export type ExtensionMessage =
  | { type: 'RESOLVE_ITEM'; ctx: JellyfinItemContext }
  | { type: 'SEARCH_SUBJECTS'; keyword: string; animeOnly?: boolean }
  | {
      type: 'SAVE_BINDING';
      ctx: JellyfinItemContext;
      scope: BindingScope;
      subjectId: number;
      offset: number;
    }
  | { type: 'CLEAR_BINDING'; bindingKey: string }
  | { type: 'GET_EPISODE_COMMENTS'; episodeId: number; forceRefresh?: boolean }
  | { type: 'VERIFY_TOKEN'; token: string }
  | { type: 'START_OAUTH_LOGIN'; clientId: string; clientSecret: string }
  | { type: 'REFRESH_OAUTH_TOKEN' }
  | { type: 'LOGOUT' }
  | { type: 'GET_USER_COLLECTION'; subjectId: number }
  | {
      type: 'UPDATE_SUBJECT_COLLECTION';
      subjectId: number;
      payload: { type?: SubjectCollectionType; rate?: number; comment?: string };
    }
  | { type: 'GET_EPISODE_STATUS'; subjectId: number; episodeId: number }
  | {
      type: 'UPDATE_EPISODE_STATUS';
      subjectId: number;
      episodeId: number;
      status: EpisodeCollectionType;
    }
  | { type: 'SYNC_ORIGINS' }
  | { type: 'CLEAR_CACHE' };

export type ExtensionResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };
