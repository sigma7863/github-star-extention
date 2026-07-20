import { type CheckStarredResponse } from "../src/shared";
import "../src/github.css";

type RepoTarget = {
  repo: string;
  container: HTMLElement;
  anchor: HTMLAnchorElement;
};

const MARKER_CLASS = "gsm-star-marker";
const SCANNED_ATTR = "data-gsm-scanned";
const REPO_PATH_PATTERN = /^\/([^/\s]+)\/([^/\s?#]+)\/?$/;

export default defineContentScript({
  matches: ["https://github.com/*"],
  runAt: "document_idle",
  main() {
    scheduleScan();

    let lastUrl = location.href;
    const observer = new MutationObserver(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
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

function scheduleScan(): void {
  window.clearTimeout(scanTimer);
  scanTimer = window.setTimeout(scanGitHubRepos, 250);
}

async function scanGitHubRepos(): Promise<void> {
  const targets = findRepoTargets();

  if (targets.length === 0) {
    return;
  }

  for (const target of targets) {
    target.container.setAttribute(SCANNED_ATTR, "true");
    upsertMarker(target, "unknown");
  }

  const repos = [...new Set(targets.map((target) => target.repo))];
  const response = await sendCheckMessage(repos);

  if (!response.ok) {
    for (const target of targets) {
      upsertMarker(target, "unavailable", response.error);
    }
    return;
  }

  for (const target of targets) {
    upsertMarker(target, response.results[target.repo] ? "starred" : "unstarred");
  }
}

function findRepoTargets(): RepoTarget[] {
  const candidates = [
    ...document.querySelectorAll<HTMLAnchorElement>(
      [
        ".pinned-item-list-item a[href]",
        "[data-testid='listitem'] a[href]",
        "li[itemprop='owns'] a[href]",
        "#org-repositories a[href]",
        "#user-repositories-list a[href]",
        "[data-hovercard-type='repository'][href]"
      ].join(",")
    )
  ];

  const byRepo = new Map<string, RepoTarget>();

  for (const anchor of candidates) {
    const repo = repoFromAnchor(anchor);
    if (!repo || byRepo.has(repo)) {
      continue;
    }

    const container = findRepoContainer(anchor);
    if (!container || container.getAttribute(SCANNED_ATTR) === "true") {
      continue;
    }

    byRepo.set(repo, { repo, container, anchor });
  }

  return [...byRepo.values()];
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

function findRepoContainer(anchor: HTMLAnchorElement): HTMLElement | null {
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
  state: "unknown" | "starred" | "unstarred" | "unavailable",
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

function markerLabel(state: "unknown" | "starred" | "unstarred" | "unavailable") {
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
