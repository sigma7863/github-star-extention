import {
  CACHE_TTL_MS,
  type CheckStarredResponse,
  type InvalidateStarCacheResponse
} from "../src/shared";
import "../src/github.css";

type RepoTarget = {
  repo: string;
  container: HTMLElement;
  anchor: HTMLAnchorElement;
};

type MarkerState = "unknown" | "starred" | "unstarred" | "unavailable";
type DisplayedResult = {
  starred: boolean;
  checkedAt: number;
};

const MARKER_CLASS = "gsm-star-marker";
const REPO_PATH_PATTERN = /^\/([^/\s]+)\/([^/\s?#]+)\/?$/;
const SCAN_DELAY_MS = 120;
const STAR_REFRESH_DELAYS_MS = [900, 2500] as const;
const INVALIDATE_RETRY_DELAY_MS = 300;

export default defineContentScript({
  matches: ["https://github.com/*"],
  runAt: "document_idle",
  main() {
    scheduleScan(0);
    document.addEventListener("click", handlePotentialStarAction, true);
    document.addEventListener("submit", handlePotentialStarAction, true);

    let lastUrl = location.href;
    const observer = new MutationObserver(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        displayedResults.clear();
      }

      scheduleScan();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }
});

let scanTimer: number | undefined;
const displayedResults = new Map<string, DisplayedResult>();
const forcedRefreshRepos = new Map<string, number>();
const inFlightRepos = new Map<string, number>();

function scheduleScan(delay = SCAN_DELAY_MS): void {
  window.clearTimeout(scanTimer);
  scanTimer = window.setTimeout(scanGitHubRepos, delay);
}

async function scanGitHubRepos(): Promise<void> {
  const targets = findRepoTargets();

  if (targets.length === 0) {
    return;
  }

  for (const target of targets) {
    const cached = getDisplayedResult(target.repo);
    upsertMarker(
      target,
      cached === undefined ? "unknown" : cached ? "starred" : "unstarred"
    );
  }

  const repos = [
    ...new Set(
      targets
        .map((target) => target.repo)
        .filter(
          (repo) =>
            (getDisplayedResult(repo) === undefined || forcedRefreshRepos.has(repo)) &&
            !inFlightRepos.has(repo)
        )
    )
  ];

  if (repos.length === 0) {
    return;
  }

  const requestGenerations = new Map(
    repos.map((repo) => [repo, forcedRefreshRepos.get(repo) ?? 0])
  );

  for (const [repo, generation] of requestGenerations) {
    inFlightRepos.set(repo, generation);
  }

  let response: CheckStarredResponse;
  try {
    response = await sendCheckMessage(repos);
  } finally {
    for (const [repo, generation] of requestGenerations) {
      if (inFlightRepos.get(repo) === generation) {
        inFlightRepos.delete(repo);
      }
    }
  }

  if (!response.ok) {
    for (const target of targets.filter((target) => repos.includes(target.repo))) {
      upsertMarker(target, "unavailable", response.error);
    }
    return;
  }

  const now = Date.now();
  for (const [repo, starred] of Object.entries(response.results)) {
    const requestGeneration = requestGenerations.get(repo) ?? 0;
    if ((forcedRefreshRepos.get(repo) ?? 0) !== requestGeneration) {
      continue;
    }

    displayedResults.set(repo, { starred, checkedAt: now });

    if (requestGeneration > 0) {
      forcedRefreshRepos.delete(repo);
    }
  }

  for (const target of targets) {
    const starred = getDisplayedResult(target.repo);
    if (starred !== undefined) {
      upsertMarker(target, starred ? "starred" : "unstarred");
    }
  }
}

function findRepoTargets(): RepoTarget[] {
  const containers = document.querySelectorAll<HTMLElement>(
    [
      ".pinned-item-list-item",
      "#org-repositories li",
      "#user-repositories-list li",
      "[data-testid='listitem']",
      "li[itemprop='owns']",
      "li.Box-row",
      "div.Box-row"
    ].join(",")
  );
  const targets: RepoTarget[] = [];
  const seenContainers = new Set<HTMLElement>();

  for (const container of containers) {
    const anchor = findPrimaryRepoAnchor(container);
    if (!anchor) {
      continue;
    }

    const repo = repoFromAnchor(anchor);
    if (!repo) {
      continue;
    }

    targets.push({ repo, container, anchor });
    seenContainers.add(container);
  }

  const fallbackAnchors = document.querySelectorAll<HTMLAnchorElement>(
    [
      ".pinned-item-list-item a[href]",
      "a[itemprop~='codeRepository'][href]",
      "h3 a[data-hovercard-type='repository'][href]",
      "a.Link--primary[data-hovercard-type='repository'][href]"
    ].join(",")
  );

  for (const anchor of fallbackAnchors) {
    const container = findRepoContainer(anchor);
    if (!container || seenContainers.has(container) || isForkSourceAnchor(anchor)) {
      continue;
    }

    const repo = repoFromAnchor(anchor);
    if (!repo) {
      continue;
    }

    targets.push({ repo, container, anchor });
    seenContainers.add(container);
  }

  return targets;
}

function findPrimaryRepoAnchor(container: HTMLElement): HTMLAnchorElement | null {
  const anchors = [
    ...container.querySelectorAll<HTMLAnchorElement>(
      [
        "a[itemprop~='codeRepository'][href]",
        "h3 a[href]",
        "a.Link--primary[href]",
        "a[data-hovercard-type='repository'][href]",
        "a[href]"
      ].join(",")
    )
  ].filter((anchor) => repoFromAnchor(anchor) && !isForkSourceAnchor(anchor));

  const pageOwner = currentPageOwner();
  return (
    anchors.find((anchor) => repoFromAnchor(anchor)?.startsWith(`${pageOwner}/`)) ??
    anchors[0] ??
    null
  );
}

function repoFromAnchor(anchor: HTMLAnchorElement): string | null {
  const href = anchor.getAttribute("href");
  if (!href) {
    return null;
  }

  const url = new URL(href, location.origin);
  if (url.hostname !== "github.com") {
    return null;
  }

  const match = url.pathname.match(REPO_PATH_PATTERN);
  if (!match) {
    return null;
  }

  const owner = decodeURIComponent(match[1] ?? "");
  const repo = decodeURIComponent(match[2] ?? "");

  if (!owner || !repo || repo.startsWith(".")) {
    return null;
  }

  return `${owner}/${repo}`;
}

function currentPageOwner(): string {
  const orgMatch = location.pathname.match(/^\/orgs\/([^/\s?#]+)\/repositories/);
  if (orgMatch?.[1]) {
    return decodeURIComponent(orgMatch[1]);
  }

  const ownerMatch = location.pathname.match(/^\/([^/\s?#]+)/);
  return ownerMatch?.[1] ? decodeURIComponent(ownerMatch[1]) : "";
}

function isForkSourceAnchor(anchor: HTMLAnchorElement): boolean {
  const context = anchor.closest<HTMLElement>(
    "p, .f6, .text-small, .color-fg-muted, [class*='Truncate']"
  );
  return /\bforked from\b/i.test(context?.textContent ?? "");
}

function findRepoContainer(anchor: Element): HTMLElement | null {
  return (
    anchor.closest<HTMLElement>(".pinned-item-list-item") ??
    anchor.closest<HTMLElement>("[data-testid='listitem']") ??
    anchor.closest<HTMLElement>("li[itemprop='owns']") ??
    anchor.closest<HTMLElement>("li.public") ??
    anchor.closest<HTMLElement>("li.Box-row") ??
    anchor.parentElement
  );
}

function upsertMarker(
  target: RepoTarget,
  state: MarkerState,
  title?: string
): void {
  const existing = target.container.querySelector<HTMLElement>(`.${MARKER_CLASS}`);
  const marker = existing ?? document.createElement("span");

  marker.className = `${MARKER_CLASS} ${MARKER_CLASS}--${state}`;
  marker.setAttribute("aria-label", markerLabel(state));
  marker.setAttribute("title", title ?? markerLabel(state));
  marker.textContent = "★";

  if (!existing) {
    const heading =
      target.anchor.closest<HTMLElement>("h3, .d-inline-block, .h3") ??
      target.anchor.parentElement;
    heading?.append(marker);
  }
}

function markerLabel(state: MarkerState) {
  switch (state) {
    case "starred":
      return "You starred this repository";
    case "unstarred":
      return "You have not starred this repository";
    case "unavailable":
      return "Unable to check star status";
    default:
      return "Checking star status";
  }
}

function sendCheckMessage(repos: string[]): Promise<CheckStarredResponse> {
  return chrome.runtime.sendMessage({ type: "CHECK_STARRED", repos });
}

function getDisplayedResult(repo: string): boolean | undefined {
  const result = displayedResults.get(repo);
  if (!result) {
    return undefined;
  }

  if (Date.now() - result.checkedAt > CACHE_TTL_MS) {
    displayedResults.delete(repo);
    return undefined;
  }

  return result.starred;
}

function handlePotentialStarAction(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }

  const repo = repoFromStarActionTarget(target);
  if (!repo) {
    return;
  }

  for (const delay of STAR_REFRESH_DELAYS_MS) {
    window.setTimeout(() => {
      void refreshRepoAfterStarAction(repo);
    }, delay);
  }
}

async function refreshRepoAfterStarAction(repo: string): Promise<void> {
  markRepoForRefresh(repo);

  if (await invalidateCacheWithRetry(repo)) {
    scheduleScan(0);
  }
}

function markRepoForRefresh(repo: string): void {
  displayedResults.delete(repo);
  forcedRefreshRepos.set(repo, (forcedRefreshRepos.get(repo) ?? 0) + 1);
}

async function invalidateCacheWithRetry(repo: string): Promise<boolean> {
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await sendInvalidateMessage([repo]);
    if (response.ok) {
      return true;
    }

    lastError = response.error;
    await delay(INVALIDATE_RETRY_DELAY_MS);
  }

  console.warn(`GitHub Star Marker: ${lastError || "cache invalidation failed"}`);
  return false;
}

function sendInvalidateMessage(
  repos: string[]
): Promise<InvalidateStarCacheResponse> {
  return chrome.runtime.sendMessage({ type: "INVALIDATE_STAR_CACHE", repos });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function repoFromStarActionTarget(target: Element): string | null {
  const actionElement = target.closest<HTMLElement>(
    [
      "button[aria-label^='Star ']",
      "button[aria-label^='Unstar ']",
      "input[aria-label^='Star ']",
      "input[aria-label^='Unstar ']",
      "form[action*='/star']",
      "form[action*='/unstar']"
    ].join(",")
  );

  if (!actionElement) {
    return null;
  }

  const ariaLabel = actionElement.getAttribute("aria-label");
  const labelMatch = ariaLabel?.match(/\b(?:Unstar|Star)\s+([^/\s]+\/[^/\s]+)/i);
  if (labelMatch?.[1]) {
    return labelMatch[1];
  }

  const form =
    actionElement instanceof HTMLFormElement
      ? actionElement
      : actionElement.closest<HTMLFormElement>("form");

  if (form) {
    const action = form.getAttribute("action");
    const actionUrl = action ? new URL(action, location.origin) : undefined;
    const match = actionUrl?.pathname.match(
      /^\/([^/\s]+)\/([^/\s]+)\/(?:un)?star(?:\/|$)/
    );
    if (match?.[1] && match[2]) {
      return `${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`;
    }
  }

  const container = findRepoContainer(actionElement);
  const anchor = container ? findPrimaryRepoAnchor(container) : null;
  return anchor ? repoFromAnchor(anchor) : null;
}
