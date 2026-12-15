# simple-games

## Structure
- Static site, no build step. The impostor game lives in `impostor/index.html` (jQuery + Bootstrap from CDN).
- Word packs: `common/words/<id>.json` (`category -> { word: hint }`), registered in `PACKS` in `impostor/index.html`.
- Hints are one broad, everyday association, never more specific or rarer than the word itself (e.g. `cruz` → `sofrimento`, not `madeiro`), and must not give the word away.
- When the word is specific (e.g. a film or series title), the hint must favor ambiguity: it should fit many candidates, so the impostor is left torn between several options.

## Conventions
- UI text in Portuguese (pt-BR); code identifiers in English.
- Commit messages in Portuguese, e.g. `feat(impostor): ...`.
- Preserve data already saved in `localStorage` (migrate if the format changes).

## Workflow
- After a code change, open a PR against `main` without asking for confirmation.
- Testing is optional: open the PR first, then ask the user before running any tests.
- `gh pr create` fails in Claude sessions (GraphQL is blocked); use `gh api repos/nicolasmafra/simple-games/pulls`.
- If a related PR is still open (unmerged), add the new change to that same PR instead of opening a new one.
- Preview link: every PR body must contain `https://raw.githack.com/nicolasmafra/simple-games/<full-sha>/impostor/index.html`, where `<full-sha>` is the full SHA of the PR's last commit. Never point it at the branch (stale cache).
- After every push, update the PR body (`gh api -X PATCH repos/nicolasmafra/simple-games/pulls/<n> -f body=...`) with the link for the new last commit. The SHA only exists after the commit, so the link is added or updated by a follow-up PATCH, not in the initial `POST`.

## Testing (only if the user agrees)
- There is no test suite. Use Playwright against a local HTTP server (`fetch` does not work over `file://`).
- If the CDN is blocked, install the same jquery/bootstrap versions via npm outside the repo and intercept the requests.
