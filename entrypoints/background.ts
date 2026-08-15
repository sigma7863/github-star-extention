import {
  CACHE_TTL_MS,
  GITHUB_GRAPHQL_ENDPOINT,
  GITHUB_TOKEN_STORAGE_KEY,
  STAR_CACHE_STORAGE_KEY,
  type CheckStarredRequest,
  type CheckStarredResponse,
  type ExtensionResponse,
  type InvalidateStarCacheRequest,
  type StarCache
} from "../src/shared";

const GRAPHQL_BATCH_SIZE = 40;

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender,
      sendResponse: (response: ExtensionResponse) => void
    ) => {
      if (isCheckStarredRequest(message)) {
        checkStarred(message.repos)
          .then(sendResponse)
          .catch((error: unknown) => {
            sendResponse({
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Unable to check starred repositories."
            });
          });

        return true;
      }

      if (isInvalidateStarCacheRequest(message)) {
        invalidateStarCache(message.repos)
          .then(sendResponse)
          .catch(() => sendResponse({ ok: true }));

        return true;
      }

      return false;
    }
  );
});

function isCheckStarredRequest(message: unknown): message is CheckStarredRequest {
  return (
    typeof message === "object" &&
    message !== null &&
    (message as CheckStarredRequest).type === "CHECK_STARRED" &&
    Array.isArray((message as CheckStarredRequest).repos)
  );
}

function isInvalidateStarCacheRequest(
  message: unknown
): message is InvalidateStarCacheRequest {
  return (
    typeof message === "object" &&
    message !== null &&
    (message as InvalidateStarCacheRequest).type === "INVALIDATE_STAR_CACHE" &&
    Array.isArray((message as InvalidateStarCacheRequest).repos)
  );
}

async function checkStarred(repos: string[]): Promise<CheckStarredResponse> {
  const uniqueRepos = [...new Set(repos.map(normalizeRepo).filter(Boolean))];

  if (uniqueRepos.length === 0) {
    return { ok: true, results: {} };
  }

  const storage = await chrome.storage.local.get([
    GITHUB_TOKEN_STORAGE_KEY,
    STAR_CACHE_STORAGE_KEY
  ]);
  const token = storage[GITHUB_TOKEN_STORAGE_KEY];

  if (typeof token !== "string" || token.trim().length === 0) {
    return { ok: false, error: "GitHub token is not configured." };
  }

  const now = Date.now();
  const cache: StarCache =
    typeof storage[STAR_CACHE_STORAGE_KEY] === "object" &&
    storage[STAR_CACHE_STORAGE_KEY] !== null
      ? storage[STAR_CACHE_STORAGE_KEY]
      : {};

  const results: Record<string, boolean> = {};
  const staleRepos: string[] = [];

  for (const repo of uniqueRepos) {
    const cached = cache[repo];
    if (cached && now - cached.checkedAt < CACHE_TTL_MS) {
      results[repo] = cached.starred;
    } else {
      staleRepos.push(repo);
    }
  }

  if (staleRepos.length > 0) {
    const freshResults = await fetchStarredReposInBatches(token, staleRepos);
    for (const [repo, starred] of Object.entries(freshResults)) {
      results[repo] = starred;
      cache[repo] = { starred, checkedAt: now };
    }

    await chrome.storage.local.set({ [STAR_CACHE_STORAGE_KEY]: cache });
  }

  return { ok: true, results };
}

async function invalidateStarCache(repos: string[]): Promise<{ ok: true }> {
  const uniqueRepos = [...new Set(repos.map(normalizeRepo).filter(Boolean))];

  if (uniqueRepos.length === 0) {
    return { ok: true };
  }

  const storage = await chrome.storage.local.get(STAR_CACHE_STORAGE_KEY);
  const cache: StarCache =
    typeof storage[STAR_CACHE_STORAGE_KEY] === "object" &&
    storage[STAR_CACHE_STORAGE_KEY] !== null
      ? storage[STAR_CACHE_STORAGE_KEY]
      : {};

  for (const repo of uniqueRepos) {
    delete cache[repo];
  }

  await chrome.storage.local.set({ [STAR_CACHE_STORAGE_KEY]: cache });
  return { ok: true };
}

async function fetchStarredReposInBatches(
  token: string,
  repos: string[]
): Promise<Record<string, boolean>> {
  const results: Record<string, boolean> = {};

  for (let index = 0; index < repos.length; index += GRAPHQL_BATCH_SIZE) {
    const batch = repos.slice(index, index + GRAPHQL_BATCH_SIZE);
    Object.assign(results, await fetchStarredRepos(token, batch));
  }

  return results;
}

async function fetchStarredRepos(
  token: string,
  repos: string[]
): Promise<Record<string, boolean>> {
  const aliases = repos.map((repo, index) => {
    const [owner, name] = repo.split("/");
    return `repo${index}: repository(owner: ${JSON.stringify(
      owner
    )}, name: ${JSON.stringify(name)}) { viewerHasStarred }`;
  });

  const response = await fetch(GITHUB_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/vnd.github+json"
    },
    body: JSON.stringify({ query: `query StarMarkerCheck { ${aliases.join("\n")} }` })
  });

  if (!response.ok) {
    throw new Error(`GitHub API request failed (${response.status}).`);
  }

  const payload = (await response.json()) as {
    data?: Record<string, { viewerHasStarred?: boolean } | null>;
    errors?: Array<{ message?: string }>;
  };

  if (payload.errors?.length && !payload.data) {
    throw new Error(payload.errors[0]?.message ?? "GitHub API returned an error.");
  }

  const results: Record<string, boolean> = {};
  repos.forEach((repo, index) => {
    results[repo] = payload.data?.[`repo${index}`]?.viewerHasStarred === true;
  });

  return results;
}

function normalizeRepo(repo: string): string {
  const match = repo.trim().match(/^([^/\s]+)\/([^/\s]+)$/);
  return match ? `${match[1]}/${match[2]}` : "";
}
