# GitHub Star Marker

[日本語](README.md) | English

GitHub Star Marker is a browser extension that shows whether you have already starred repositories displayed on GitHub user and organization pages.

Starred repositories get a small yellow star next to the repository name. Unstarred, loading, and unavailable states use a quieter marker so the extension stays close to GitHub's native UI.

## Features

- Marks starred repositories in GitHub pinned repositories
- Marks starred repositories in organization repository lists
- Uses GitHub GraphQL API `viewerHasStarred` for accurate checks
- Stores a GitHub Personal Access Token from the extension options page
- Caches recent results to reduce repeated API calls
- Builds for Chrome and Firefox

## Supported Pages

- `https://github.com/<user>`
- `https://github.com/<org>`
- `https://github.com/<user>?tab=repositories`
- `https://github.com/<org>?tab=repositories`
- `https://github.com/orgs/<org>/repositories`

If GitHub changes its DOM or page layout, the marker placement may need to be updated.

## Setup

```sh
bun install
bun run build
```

In Chrome, load `.output/chrome-mv3` as an unpacked extension.

To build for Firefox:

```sh
bun run build:firefox
```

Then load the generated Firefox output from `about:debugging`.

## Development

Chrome development server:

```sh
bun run dev
```

Firefox development server:

```sh
bun run dev:firefox
```

Type check:

```sh
bun run typecheck
```

## GitHub Token

Open the extension options page and save a GitHub Personal Access Token.

For public repositories, public repository read access is enough. If you want the extension to check private repositories, grant the token access to those repositories.

The token is stored locally using `chrome.storage.local` / `browser.storage.local` equivalent storage. It is only used for GitHub API requests.

## How It Works

1. The content script extracts `owner/repo` values from repository links on GitHub pages.
2. It sends `{ type: "CHECK_STARRED", repos: string[] }` to the background script.
3. The background script batches requests to the GitHub GraphQL API.
4. The extension renders a star next to each repository name based on `viewerHasStarred`.
5. Results are cached briefly to avoid excessive duplicate checks during GitHub page transitions and re-renders.

## Notes

- GitHub Enterprise Server is not currently supported.
- Marker rendering may break if GitHub changes its page structure.
- Firefox builds may show WXT warnings about Firefox manifest requirements.

## License

MIT
