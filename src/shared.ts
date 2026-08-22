export const GITHUB_TOKEN_STORAGE_KEY = "githubToken";
export const STAR_CACHE_STORAGE_KEY = "starCache";
export const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
export const CACHE_TTL_MS = 5 * 60 * 1000;

export type StarCache = Record<
  string,
  {
    starred: boolean;
    checkedAt: number;
  }
>;

export type CheckStarredRequest = {
  type: "CHECK_STARRED";
  repos: string[];
};

export type InvalidateStarCacheRequest = {
  type: "INVALIDATE_STAR_CACHE";
  repos: string[];
};

export type ExtensionRequest = CheckStarredRequest | InvalidateStarCacheRequest;

export type CheckStarredResponse =
  | {
      ok: true;
      results: Record<string, boolean>;
    }
  | {
      ok: false;
      error: string;
    };

export type InvalidateStarCacheResponse =
  | {
      ok: true;
    }
  | {
      ok: false;
      error: string;
    };

export type ExtensionResponse = CheckStarredResponse | InvalidateStarCacheResponse;
