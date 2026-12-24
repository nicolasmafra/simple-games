# simple-games

## Structure
- Root `index.html`: self-contained game list with the intro animation; its theme colors mirror `common/style.css`.
- Static site, no build step. The impostor game lives in `impostor/`: `index.html` (markup), `host.js` (state and rules) and `app.js` (UI only; jQuery + Bootstrap from CDN).
- Where things are in `impostor/` (`Grep` these identifiers and `Read` only that range, not the whole file):
  - `index.html`: markup only (screens `#screen_home|howto|players|rules|words|drawn|match|reveal|playing|verdict|end`, modal)
  - `host.js`: class `Host` (+ `HostError`): all game state and rules, match timer, match persistence (`#save`, `#load`). API, events and error codes are documented in `impostor/HOST.md`
  - `app.js`: reveal card `openReveal`, `showSecret`, `hideSecret`, `closeReveal`; navigation `showScreen`, `onPopState`, `SCREEN_DEPTH`; match `startMatch`, `drawMatch`, `onMatchEvent`; in-game `startPlaying`, `startTimer` (screen clock only), `confirmVote`, `revealVerdict`, `endGame`; dialogs `showModal`, `hideModal`
- `palavra/` (`index.html`, `app.js`): draws a word and its hint, each on its own hold-to-reveal card, with pack selection; uses only `common/`.
- Host/UI split (groundwork for a future server, offline mode must stay): game state and rules live only in `Host`; `app.js` calls its public methods and never reads or changes its state, no UI text in `host.js` (errors are `HostError` codes, mapped to text in `app.js`), and `localStorage` for game data is accessed only in `host.js` and `common/words.js`. Update `impostor/HOST.md` when the API changes.
- Shared code for any game: `common/words.js` (`WordBank`, `HostError`: packs `WordBank.PACKS`, word drawing, custom words; `Host` extends it), `common/packs.js` (`PackList` UI), `common/reveal.js` (`bindHoldToReveal`), `common/theme.js`, `common/style.css` (`.reveal-card`, `.role-*`, `.template`), `common/share.js` (`Share`: `encode`/`decode`, `buildUrl`, `takeFromUrl`, `qrSvg`; the link format is `#r=<token>`, keep it backward compatible) and `common/qrcode.js` (vendored qrcode-generator 1.4.4, MIT). Game-specific payload validation stays in the game (`buildLink`, `parseLink`, `openShare` in `impostor/app.js`).
- Word packs: `common/words/<id>.json` (`category -> { word: hint }`), registered in `WordBank.PACKS` in `common/words.js`.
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
