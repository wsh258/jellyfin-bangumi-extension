import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOAuthAuthorizeUrl,
  exchangeOAuthCode,
  parseOAuthCallbackUrl,
  shouldRefreshToken
} from '../src/background/oauth';

describe('oauth helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds Bangumi OAuth 2.0 authorize URL with encoded parameters', () => {
    const url = buildOAuthAuthorizeUrl(
      'bgm123',
      'https://abcdef.chromiumapp.org/oauth',
      'state-xyz'
    );
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://bgm.tv/oauth/authorize');
    expect(parsed.searchParams.get('client_id')).toBe('bgm123');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'https://abcdef.chromiumapp.org/oauth'
    );
    expect(parsed.searchParams.get('state')).toBe('state-xyz');
  });

  it('extracts authorization code and rejects mismatched state or OAuth error', () => {
    const okUrl = 'https://abcdef.chromiumapp.org/oauth?code=auth_code_123&state=s1';
    expect(parseOAuthCallbackUrl(okUrl, 's1')).toBe('auth_code_123');

    expect(() => parseOAuthCallbackUrl(okUrl, 'wrong')).toThrow(/state/);

    const errUrl =
      'https://abcdef.chromiumapp.org/oauth?error=access_denied&error_description=User%20cancelled';
    expect(() => parseOAuthCallbackUrl(errUrl, 's1')).toThrow(/User cancelled/);
  });

  it('evaluates token refresh timing correctly', () => {
    const now = 1_700_000_000_000;
    // Within 10 minutes of expiry -> refresh
    expect(shouldRefreshToken('oauth', 'ref_1', now + 5 * 60 * 1000, now)).toBe(true);
    // Far from expiry -> do not refresh
    expect(shouldRefreshToken('oauth', 'ref_1', now + 60 * 60 * 1000, now)).toBe(false);
    // Manual token mode or missing refresh token -> do not refresh
    expect(shouldRefreshToken('manual', 'ref_1', now + 1000, now)).toBe(false);
    expect(shouldRefreshToken('oauth', '', now + 1000, now)).toBe(false);
  });

  it('retries once when Bangumi /oauth/access_token returns transient 500', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'server_error' }), { status: 500 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: 'tok_new',
            refresh_token: 'ref_new',
            expires_in: 604800,
            token_type: 'Bearer'
          }),
          { status: 200 }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    const res = await exchangeOAuthCode(
      'cid',
      'csec',
      'code_abc',
      'https://abcdef.chromiumapp.org/oauth'
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.access_token).toBe('tok_new');
    expect(res.refresh_token).toBe('ref_new');
  });
});
