# simple-games

## Structure
- Root `index.html`: self-contained game list with the intro animation; its theme colors mirror `impostor/style.css`.
- Static site, no build step. The impostor game lives in `impostor/`: `index.html` (markup), `style.css` and `app.js` (jQuery + Bootstrap from CDN).
- Where things are in `impostor/` (`Grep` these identifiers and `Read` only that range, not the whole file):
  - `index.html`: markup only (screens `#screen_home|howto|players|rules|words|drawn|match|reveal|playing|verdict|end`, modal)
  - `style.css`: `#revealCard`, `.role-impostor`, `.role-civil`, `.template`
  - `app.js`: reveal card `openReveal`, `showSecret`, `hideSecret`, `closeReveal`; navigation `showScreen`, `onPopState`, `SCREEN_DEPTH`; match `startMatch`, `drawMatch`, `drawWord`, `baseWords`; in-game `startPlaying`, `startTimer`, `confirmVote`, `revealVerdict`, `endGame`; packs `PACKS`, `loadPack`, `loadSelectedPacks`; persistence (`localStorage`) `save`, `load`; dialogs `showModal`, `hideModal`
- Shared code for any game: `common/share.js` (`Share`: `encode`/`decode`, `buildUrl`, `takeFromUrl`, `qrSvg`; the link format is `#r=<token>`, keep it backward compatible) and `common/qrcode.js` (vendored qrcode-generator 1.4.4, MIT). Game-specific payload validation stays in the game (`buildLink`, `parseLink`, `openShare` in `impostor/app.js`).
- `android/`: wrapper TWA para a Play Store (Bubblewrap). `twa-manifest.json` é a fonte; o .aab sai do workflow `.github/workflows/android-aab.yml`; detalhes em `android/README.md`. Nunca versionar keystore.
- Word packs: `common/words/<id>.json` (`category -> { word: hint }`), registered in `PACKS` in `impostor/app.js`.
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
- The SHA is known right after the commit (`git rev-parse HEAD`), before the push. For a new PR, put the link in the initial `POST` body. After every further push to an open PR, update the body with `gh api -X PATCH repos/nicolasmafra/simple-games/pulls/<n> -f body=...` using the new last commit's SHA.

## Token efficiency
- Paths are known (see Structure): skip `Glob`/`ToolSearch` detours and `Read` only the needed ranges.
- Run independent tool calls in parallel; chain commit, push and the `gh api` call in one `Bash` call (no `| tail` hiding the push's exit status); merge edits to adjacent code into one `Edit`.
- Keep PR bodies and replies short: don't repeat the commit message in the PR body or the PR body in the reply.

## Testing (only if the user agrees)
- There is no test suite. Use Playwright against a local HTTP server (`fetch` does not work over `file://`).
- If the CDN is blocked, install the same jquery/bootstrap versions via npm outside the repo and intercept the requests.
