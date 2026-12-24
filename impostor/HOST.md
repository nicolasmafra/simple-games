# Host: preparação para um servidor

O jogo ainda é 100% offline, mas a lógica foi separada para que, no futuro, um servidor possa assumir o papel de **Host** sem reescrever a interface (e sem perder o modo offline).

- `host.js`: classe `Host` (+ `HostError`). Guarda **todo** o estado e as regras. Não toca no DOM.
- `app.js`: só interface (telas, eventos, animações). Não guarda estado de jogo nem acessa `localStorage` para dados do Host; só chama métodos do `Host`.

## Princípios

1. **A interface nunca lê nem muda o estado diretamente.** Só chama métodos públicos e usa o que eles devolvem.
2. **Nenhum texto de interface no Host.** Erros são `HostError` com `code` estável; `app.js` traduz em mensagem (ex.: `START_ERRORS`).
3. **O Host só entrega o que o chamador pode saber.** `checkWord` devolve a palavra só ao civil e a dica só ao impostor.
4. **Eventos por callback, não por acesso ao estado.** Hoje só existe `timerEnd`.
5. **Persistência atrás da classe.** `localStorage` é usado só em `host.js` (injetável: `new Host({ storage })`).
6. Os métodos são síncronos, exceto os que carregam pacotes de palavras e `startMatch`. Para um servidor, todos viram chamadas assíncronas; a interface já espera as promessas nesses casos.

## API

### Jogadores
| Método | Descrição |
| --- | --- |
| `addPlayer(name)` | `false` se vazio ou repetido |
| `removePlayer(name)` | `false` se não existir |
| `getPlayers()` | cópia da lista |

### Regras
| Método | Descrição |
| --- | --- |
| `setImpostorCount(n)` / `getImpostorCount()` | inteiro ≥ 1. Sem teto: valor alto só bloqueia `startMatch` |
| `tooManyImpostors(n = atual)` | `n * 2 >= jogadores` |
| `setTimerEnabled(bool)` / `isTimerEnabled()` | contagem regressiva ligada ou não |
| `setMatchDuration(min)` / `getMatchDuration()` | 1 a `Host.MAX_MATCH_MINUTES`; devolve o valor aplicado |

### Palavras
Herdadas de `WordBank` (`../common/words.js`), que também guarda `words` e `usedWords` e define `HostError`.

| Método | Descrição |
| --- | --- |
| `setWordPackages(ids)` / `getWordPackages()` | pacotes marcados (`WordBank.PACKS`); `UNKNOWN_PACK` se id inválido |
| `loadWordPackage(id)` / `loadWordPackages(ids?)` | assíncronos; `PACKS_LOAD_FAILED` se falhar |
| `getPackWordCount(id)` | `null` se ainda não carregado |
| `countWords()` | palavras distintas dos pacotes marcados carregados + personalizadas em uso |
| `addCustomWord(word, hint)` | `false` se palavra ou dica vazia |
| `setUseCustomWords(bool)` / `getUseCustomWords()` | usa as personalizadas no sorteio |
| `getCustomWordCount()` | guardadas, em uso ou não |
| `drawWord()` | assíncrono. Sorteia `{ word, hint }` sem partida e grava em `usedWords`. Erros: `PACKS_LOAD_FAILED`, `NO_WORDS` |

### Partida
| Método | Descrição |
| --- | --- |
| `startMatch(onEvent)` | assíncrono. Sorteia impostores, palavra e quem começa; substitui a partida atual. Devolve `{ matchId }`. Erros: `NOT_ENOUGH_PLAYERS`, `TOO_MANY_IMPOSTORS`, `PACKS_LOAD_FAILED`, `NO_WORDS` |
| `getMatchId()` | `null` fora de partida; serve para ignorar callbacks e `setTimeout` de partidas antigas |
| `getMatchRoster()` | jogadores na ordem original (a dos cartões; não revela quem começa) |
| `getMatchPlayerOrder({ onlyActive })` | ordem da roda; o primeiro começa. `onlyActive` omite eliminados |
| `checkWord(player)` | `{ role: 'civil', word }` ou `{ role: 'impostor', hint }` |
| `markSeen(player)` / `markLinkShared()` / `isReadyToStart()` | progresso da distribuição dos cartões |
| `eliminatePlayer(player)` | devolve `'civil'` ou `'impostor'`; pausa a contagem |
| `getRemainingImpostors()` | impostores ainda na partida |
| `getMatchStatus()` | `{ over, winner, reason, remainingImpostors }` |
| `getMatchResult()` | status + `word`, `hint`, `impostors`; só se encerrada (`MATCH_NOT_OVER`) |
| `getShareData()` | segredo completo, só para o link offline (ver abaixo) |

Fim da partida (`getMatchStatus`):
- `reason: 'timeUp'` → `winner: 'impostors'`
- `reason: 'impostorsFound'` (nenhum impostor restante) → `winner: 'civils'`
- `reason: 'civilsNotMajority'` (impostores ≥ civis restantes) → `winner: 'impostors'`

### Tempo
| Método | Descrição |
| --- | --- |
| `startMatchTimer()` | inicia ou retoma; ao zerar emite `timerEnd` |
| `stopMatchTimer()` | pausa, guardando o que falta |
| `getRemainingMs()` | `null` se a partida não tem contagem |

O prazo é um instante absoluto (`Date.now() + restante`), então a contagem não atrasa com o app em segundo plano. O relógio da tela (`syncTimer`) só consulta `getRemainingMs()`.

### Eventos
O callback de `startMatch(onEvent)` recebe:

| Evento | Quando |
| --- | --- |
| `{ type: 'timerEnd', matchId }` | o tempo acabou; `getMatchStatus()` passa a dar `over` com `reason: 'timeUp'` |

### Erros (`HostError.code`)
`NO_MATCH`, `UNKNOWN_PLAYER`, `ALREADY_ELIMINATED`, `MATCH_OVER`, `MATCH_NOT_OVER`, `INVALID_IMPOSTOR_COUNT`, `INVALID_DURATION`, `UNKNOWN_PACK`, `NOT_ENOUGH_PLAYERS`, `TOO_MANY_IMPOSTORS`, `PACKS_LOAD_FAILED`, `NO_WORDS`.

## Persistência

Mesmas chaves e formato de antes (dados já salvos continuam valendo): `words`, `impostorCount`, `players`, `usedWords`, `timerEnabled`, `timerMinutes`. Continuam **sem** ser salvos: pacotes marcados e uso das palavras personalizadas (F5 volta ao padrão). A partida em andamento também não é salva.

Se o formato mudar, migrar em `Host.#load` (como já é feito com palavras salvas como string e com as chaves antigas).

## O que fica fora do Host (de propósito)

- **Estado de tela**: tela atual, histórico, wake lock, modal, cartão aberto (`reveal`), relógio da tela. É do cliente.
- **Link de revelação** (`buildLink`, `parseLink`, `readLinks`): o aparelho que lê o link não tem Host; `readLinks` (`localStorage`) é dele. `getShareData()` expõe o segredo inteiro e existe só por causa do modo offline. Com servidor, cada jogador consultaria o próprio papel (`checkWord`) e o link passaria a ser só um endereço da partida.
- **Sorteio no cliente** continua válido no modo offline: o `Host` roda no navegador.

## Caminho até o servidor

1. Extrair uma interface com os métodos acima (a classe atual já a define) e criar um `RemoteHost` com os mesmos métodos, cada um virando uma chamada ao servidor.
2. Fazer os getters (`getPlayers`, `getMatchStatus` etc.) assíncronos ou mantê-los sobre um estado sincronizado por eventos do servidor. Hoje `app.js` os chama de forma síncrona.
3. Ampliar os eventos (hoje só `timerEnd`): jogador entrou ou saiu, eliminação, fim de partida, jogador viu o cartão.
4. Identificar quem chama: `checkWord`, `markSeen` e `eliminatePlayer` hoje recebem o nome do jogador; com servidor precisam de sessão ou token por jogador, e só o anfitrião configura e sorteia.
5. Mover para o servidor a leitura dos pacotes (`common/words/*.json`) e o `localStorage`, que passa a ser só cache no cliente.
6. Manter `new Host()` (offline) como implementação local da mesma interface.
