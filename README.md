# GitHub Star Marker

GitHub profile, organization, and repository listing pages get a small star marker showing whether you have already starred each repository.

## Setup

```sh
bun install
bun run build
```

Load `.output/chrome-mv3` as an unpacked extension in Chrome. For Firefox:

```sh
bun run build:firefox
```

Then load the generated Firefox output in `about:debugging`.

## GitHub token

Open the extension options page and save a GitHub Personal Access Token. Public repository read access is enough for public repositories. Private repository checks require the token to have access to those repositories.

## License

MIT
