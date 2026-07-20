# GitHub Star Marker

[日本語](#日本語) | [English](#english)

## 日本語

GitHub Star Marker は、GitHub のユーザー / Organization ページ上で、表示されているリポジトリを自分がスター済みかどうか分かるようにするブラウザ拡張機能です。

スター済みのリポジトリには、リポジトリ名の横に黄色い星を表示します。未スター、確認中、トークン未設定などの状態では、GitHub の見た目を邪魔しない控えめな星として表示します。

### 主な機能

- GitHub の pinned repositories でスター済みリポジトリを可視化
- Organization の repositories 一覧でスター済みリポジトリを可視化
- GitHub GraphQL API の `viewerHasStarred` を使った正確な判定
- GitHub Personal Access Token を拡張機能のオプション画面に保存
- 短時間キャッシュで同じリポジトリへの API 呼び出しを削減
- Chrome / Firefox 向けにビルド可能

### 対応ページ

- `https://github.com/<user>`
- `https://github.com/<org>`
- `https://github.com/<user>?tab=repositories`
- `https://github.com/<org>?tab=repositories`
- `https://github.com/orgs/<org>/repositories`

GitHub の DOM や画面構造が変わると、表示位置の調整が必要になる場合があります。

### セットアップ

```sh
bun install
bun run build
```

Chrome では `.output/chrome-mv3` を unpacked extension として読み込んでください。

Firefox 用にビルドする場合:

```sh
bun run build:firefox
```

生成された Firefox 用の出力を `about:debugging` から読み込んでください。

### 開発

Chrome 向けの開発サーバー:

```sh
bun run dev
```

Firefox 向けの開発サーバー:

```sh
bun run dev:firefox
```

型チェック:

```sh
bun run typecheck
```

### GitHub トークン

拡張機能のオプション画面を開き、GitHub Personal Access Token を保存してください。

公開リポジトリだけを判定する場合は、公開リポジトリを読める権限で十分です。private repository も判定したい場合は、そのリポジトリを読める権限をトークンに付与してください。

トークンは `chrome.storage.local` / `browser.storage.local` 相当のローカルストレージに保存されます。GitHub API への問い合わせ以外には使いません。

### 仕組み

1. Content script が GitHub ページ上のリポジトリリンクから `owner/repo` を抽出します。
2. Background script に `{ type: "CHECK_STARRED", repos: string[] }` を送ります。
3. Background script が GitHub GraphQL API にまとめて問い合わせます。
4. `viewerHasStarred` の結果をもとに、ページ上のリポジトリ名の横へ星を表示します。
5. 結果は短時間キャッシュされ、ページ内遷移や再描画で同じ問い合わせが増えすぎないようにします。

### 注意事項

- GitHub Enterprise Server は現在サポート対象外です。
- GitHub のページ構造変更により、星が表示されなくなる可能性があります。
- Firefox ビルドでは、WXT から Firefox 用 manifest に関する警告が表示される場合があります。

### ライセンス

MIT

## English

GitHub Star Marker is a browser extension that shows whether you have already starred repositories displayed on GitHub user and organization pages.

Starred repositories get a small yellow star next to the repository name. Unstarred, loading, and unavailable states use a quieter marker so the extension stays close to GitHub's native UI.

### Features

- Marks starred repositories in GitHub pinned repositories
- Marks starred repositories in organization repository lists
- Uses GitHub GraphQL API `viewerHasStarred` for accurate checks
- Stores a GitHub Personal Access Token from the extension options page
- Caches recent results to reduce repeated API calls
- Builds for Chrome and Firefox

### Supported Pages

- `https://github.com/<user>`
- `https://github.com/<org>`
- `https://github.com/<user>?tab=repositories`
- `https://github.com/<org>?tab=repositories`
- `https://github.com/orgs/<org>/repositories`

If GitHub changes its DOM or page layout, the marker placement may need to be updated.

### Setup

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

### Development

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

### GitHub Token

Open the extension options page and save a GitHub Personal Access Token.

For public repositories, public repository read access is enough. If you want the extension to check private repositories, grant the token access to those repositories.

The token is stored locally using `chrome.storage.local` / `browser.storage.local` equivalent storage. It is only used for GitHub API requests.

### How It Works

1. The content script extracts `owner/repo` values from repository links on GitHub pages.
2. It sends `{ type: "CHECK_STARRED", repos: string[] }` to the background script.
3. The background script batches requests to the GitHub GraphQL API.
4. The extension renders a star next to each repository name based on `viewerHasStarred`.
5. Results are cached briefly to avoid excessive duplicate checks during GitHub page transitions and re-renders.

### Notes

- GitHub Enterprise Server is not currently supported.
- Marker rendering may break if GitHub changes its page structure.
- Firefox builds may show WXT warnings about Firefox manifest requirements.

### License

MIT
