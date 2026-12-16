# Ideias de design — Impostor

Pesquisa de ideias para deixar o jogo mais bonito, mantendo o layout mobile first (cada botão, campo ou item clicável ocupa a linha toda; layout vertical).

Status: ✅ feito · ⬜ pendente

## 1. Tela de revelação (maior ganho)
- ✅ **Hold-to-reveal:** a palavra só aparece enquanto o dedo está pressionado e some ao soltar. Evita que alguém fique olhando a tela (vazamento mais comum no pass-and-play).
- ✅ **Card em tela cheia** no lugar do modal, palavra em `display-1`; o impostor com cor própria (vermelho) e a dica em destaque.
- ✅ **Flip em CSS 3D** (~200ms) ao revelar: animação que carrega informação.
- ✅ **Estado "já viu"** na lista da partida: jogador que já viu fica esmaecido com ✓.

## 2. Identidade visual
- ✅ **Dark mode por padrão**, seguindo `prefers-color-scheme` via `data-bs-theme` no `<html>` e script curto no `<head>` (`matchMedia`).
- ✅ **Paleta própria** com CSS variables, sem Sass. A doc do Bootstrap documenta `--bs-body-bg`, `--bs-body-color`, `--bs-tertiary-bg`; para os botões, testar `--bs-btn-*` (`--bs-primary` não está nessa página).
- ✅ **Duas cores com papel fixo:** accent para o grupo, vermelho para o impostor.
- ✅ **Tipografia:** display font só no título (ou system font stack, sem CDN) e palavra secreta bem grande.

## 3. Hierarquia e thumb zone
- ✅ Ação principal embaixo, destrutiva em cima. "Reiniciar" hoje é `btn-primary` no rodapé; sugestão: `outline-danger`, afastado da ação principal.
- ✅ **Botão principal fixo no rodapé** (`position: sticky; bottom`) nas telas de jogadores e palavras.
- ✅ **Home informativa:** subtítulos nos botões ("4 jogadores · 1 impostor", "11 pacotes · 3 personalizadas").

## 4. Componentes
- ✅ **Stepper − 1 +** para "Quantos impostores?" (`d-grid` em 3 colunas, alvos grandes). É o caso em que linha inteira de um só controle não serve.
- ✅ **Avatar com iniciais**, cor derivada do nome, na lista de jogadores e nos botões da partida.
- ✅ **Pacotes com `form-switch`**, contagem de palavras por pacote e "marcar todos/nenhum".

## 5. Feedback e polish de mobile
- ✅ **Estado `:active`** com leve `scale(.98)` e `touch-action: manipulation` (sem delay de double-tap).
- ✅ **Haptics:** `navigator.vibrate(10)` no toque e na confirmação. Sem suporte no iOS Safari (até onde sei), então opcional.
- ✅ **Transição curta (~150ms)** entre telas (fade/slide). Só animação que informa.
- ✅ **Wake Lock** (`navigator.wakeLock`) durante a partida, para a tela não apagar. Onde não houver suporte, nada muda.
- ✅ **PWA leve:** `theme-color`, manifest e ícone, `viewport-fit=cover` com `env(safe-area-inset-*)`, `100dvh` no lugar de `100vh`.

## Fontes
- [Imposter Game on One Phone: Pass-and-Play Mode Guide](https://imposter-games.pages.dev/one-phone) (guia de marketing; pouco detalhe de mecânica)
- [Bootstrap 5.3 — Color modes](https://getbootstrap.com/docs/5.3/customize/color-modes/)
- [How mobile game UX interface design drives player retention in 2026](https://ejaw.net/how-mobile-game-ux-interface-design-drives-player-retention-in-2026) (resumo genérico)
