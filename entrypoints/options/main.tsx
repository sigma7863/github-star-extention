import { FormEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  GITHUB_GRAPHQL_ENDPOINT,
  GITHUB_TOKEN_STORAGE_KEY,
  STAR_CACHE_STORAGE_KEY
} from "../../src/shared";
import "./style.css";

function OptionsApp() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("Loading settings...");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    chrome.storage.local.get(GITHUB_TOKEN_STORAGE_KEY).then((stored) => {
      const savedToken = stored[GITHUB_TOKEN_STORAGE_KEY];
      setToken(typeof savedToken === "string" ? savedToken : "");
      setStatus(
        typeof savedToken === "string" && savedToken.length > 0
          ? "Token is saved."
          : "Add a GitHub token to enable star checks."
      );
    });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setStatus("Checking token...");

    try {
      const trimmedToken = token.trim();
      if (trimmedToken.length === 0) {
        await chrome.storage.local.remove([
          GITHUB_TOKEN_STORAGE_KEY,
          STAR_CACHE_STORAGE_KEY
        ]);
        setStatus("Token removed.");
        return;
      }

      await validateToken(trimmedToken);
      await chrome.storage.local.set({
        [GITHUB_TOKEN_STORAGE_KEY]: trimmedToken,
        [STAR_CACHE_STORAGE_KEY]: {}
      });
      setStatus("Token saved and verified.");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not save this token."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="options-shell">
      <section className="settings-panel" aria-labelledby="settings-title">
        <div>
          <p className="eyebrow">GitHub Star Marker</p>
          <h1 id="settings-title">Options</h1>
          <p className="intro">
            Save a GitHub Personal Access Token so the extension can check
            whether you starred repositories on GitHub pages.
          </p>
        </div>

        <section className="setup-guide" aria-labelledby="token-guide-title">
          <h2 id="token-guide-title">Token setup</h2>
          <ol>
            <li>
              Open{" "}
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noreferrer"
              >
                GitHub fine-grained tokens
              </a>
              .
            </li>
            <li>
              Select the owner that matches the repositories you want to check.
            </li>
            <li>
              Use public repository access for public repositories, or select
              only the private repositories you need.
            </li>
            <li>
              Under account permissions, grant <strong>Starring: Read</strong>.
              Repository metadata read access is enough for public repository
              lookup.
            </li>
            <li>
              Paste the generated token below. The save check also verifies that
              the token can read your GitHub login.
            </li>
          </ol>
        </section>

        <form onSubmit={handleSubmit}>
          <label htmlFor="token">GitHub token</label>
          <input
            id="token"
            type="password"
            autoComplete="off"
            value={token}
            placeholder="github_pat_..."
            onChange={(event) => setToken(event.target.value)}
          />
          <p className="hint">
            Fine-grained tokens are recommended. This extension only reads
            GitHub's GraphQL <code>viewerHasStarred</code> field plus{" "}
            <code>viewer.login</code> during validation, and does not write to
            repositories.
          </p>

          <div className="actions">
            <button type="submit" disabled={isSaving}>
              {isSaving ? "Saving..." : "Save token"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setToken("")}
              disabled={isSaving}
            >
              Clear field
            </button>
          </div>
        </form>

        <p className="status" role="status">
          {status}
        </p>
      </section>
    </main>
  );
}

async function validateToken(token: string): Promise<void> {
  const response = await fetch(GITHUB_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/vnd.github+json"
    },
    body: JSON.stringify({ query: "query StarMarkerViewer { viewer { login } }" })
  });

  if (!response.ok) {
    throw new Error(`GitHub rejected the token (${response.status}).`);
  }

  const payload = (await response.json()) as {
    data?: { viewer?: { login?: string } };
    errors?: Array<{ message?: string }>;
  };

  if (!payload.data?.viewer?.login) {
    throw new Error(payload.errors?.[0]?.message ?? "Token verification failed.");
  }
}

createRoot(document.getElementById("root")!).render(<OptionsApp />);
