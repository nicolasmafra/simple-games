// Host: estado e regras do jogo Impostor.
// Tudo o que está aqui poderia, no futuro, rodar em um servidor. A interface (app.js) só chama os
// métodos públicos e reage a retornos, erros (HostError) e eventos; nunca lê nem altera o estado
// diretamente. O localStorage também fica encapsulado aqui. Ver HOST.md.

// code: identificador estável; a interface decide o texto da mensagem
class HostError extends Error {
    constructor(code, message, options) {
        super(message ?? code, options);
        this.name = 'HostError';
        this.code = code;
    }
}

class Host {
    // pacotes disponíveis: cada id corresponde a ../common/words/<id>.json
    static PACKS = { comum: "Comum", tv: "TV", lugares: "Lugares", comidas: "Comidas", profissoes: "Profissões", esportes: "Esportes", musica: "Música", personalidades: "Personalidades", games: "Games", marcas: "Marcas", biblia: "Bíblia" };
    // desabilitados por padrão
    static OFF_BY_DEFAULT_PACKS = ["biblia"];
    static MIN_PLAYERS = 3;
    static MAX_MATCH_MINUTES = 60;

    #storage;
    #packsUrl;
    // configuração (as quatro primeiras são salvas)
    #players = [];
    #impostorCount = 1;
    #timerEnabled = false;
    #matchMinutes = 5;
    // a seleção de pacotes e o uso das palavras personalizadas não são salvos: F5 volta ao padrão
    #selectedPacks = Object.keys(Host.PACKS).filter(id => !Host.OFF_BY_DEFAULT_PACKS.includes(id));
    #useCustomWords = false;
    // palavras personalizadas ({ word, hint }) e palavras dos pacotes já sorteadas
    #customWords = [];
    #usedWords = [];
    #loadedPacks = {};
    // partida atual; null fora dela
    #match = null;
    #matchSeq = 0;

    // storage: qualquer objeto com getItem/setItem/removeItem; packsUrl: onde ficam os <id>.json
    constructor({ storage = globalThis.localStorage, packsUrl = '../common/words/' } = {}) {
        this.#storage = storage;
        this.#packsUrl = packsUrl;
        this.#load();
    }

    // ---- Persistência ----

    #save() {
        let storage = this.#storage;
        storage.setItem("words", JSON.stringify(this.#customWords));
        storage.setItem("impostorCount", String(this.#impostorCount));
        storage.setItem("players", JSON.stringify(this.#players));
        storage.setItem("usedWords", JSON.stringify(this.#usedWords));
        storage.setItem("timerEnabled", JSON.stringify(this.#timerEnabled));
        storage.setItem("timerMinutes", JSON.stringify(this.#matchMinutes));
    }

    #load() {
        let storage = this.#storage;
        let savedWords = storage.getItem("words");
        if (savedWords) {
            // palavras salvas antes das dicas são strings: ficam sem dica
            this.#customWords = JSON.parse(savedWords)
                .map(w => typeof w === 'string' ? { word: w, hint: '' } : w);
        }
        let impostorCount = parseInt(storage.getItem("impostorCount"));
        if (impostorCount >= 1) {
            this.#impostorCount = impostorCount;
        }
        // chaves antigas: a seleção deixou de ser salva
        storage.removeItem("selectedPacks");
        storage.removeItem("useCustomWords");
        this.#usedWords = JSON.parse(storage.getItem("usedWords")) || [];
        this.#timerEnabled = JSON.parse(storage.getItem("timerEnabled")) ?? false;
        this.#matchMinutes = JSON.parse(storage.getItem("timerMinutes")) || 5;
        let savedPlayers = storage.getItem("players");
        if (savedPlayers) {
            this.#players = JSON.parse(savedPlayers);
        }
    }

    // ---- Jogadores ----

    getPlayers() {
        return [...this.#players];
    }

    // Devolve false se o nome for vazio ou repetido
    addPlayer(name) {
        if (!name || this.#players.includes(name)) {
            return false;
        }
        this.#players.push(name);
        this.#save();
        return true;
    }

    // Devolve false se o jogador não existir
    removePlayer(name) {
        let index = this.#players.indexOf(name);
        if (index < 0) {
            return false;
        }
        this.#players.splice(index, 1);
        this.#save();
        return true;
    }

    // ---- Regras ----

    getImpostorCount() {
        return this.#impostorCount;
    }

    // Sem limite superior: um valor maior que o permitido só bloqueia startMatch (TOO_MANY_IMPOSTORS)
    setImpostorCount(count) {
        if (!Number.isInteger(count) || count < 1) {
            throw new HostError('INVALID_IMPOSTOR_COUNT');
        }
        this.#impostorCount = count;
        this.#save();
    }

    // impostores precisam ser menos que os civis
    tooManyImpostors(count = this.#impostorCount) {
        return count * 2 >= this.#players.length;
    }

    isTimerEnabled() {
        return this.#timerEnabled;
    }

    setTimerEnabled(enabled) {
        this.#timerEnabled = Boolean(enabled);
        this.#save();
    }

    getMatchDuration() {
        return this.#matchMinutes;
    }

    // Duração da partida em minutos (de 1 a MAX_MATCH_MINUTES); devolve o valor aplicado
    setMatchDuration(minutes) {
        if (!Number.isFinite(minutes)) {
            throw new HostError('INVALID_DURATION');
        }
        this.#matchMinutes = Math.min(Host.MAX_MATCH_MINUTES, Math.max(1, Math.round(minutes)));
        this.#save();
        return this.#matchMinutes;
    }

    // ---- Palavras ----

    getWordPackages() {
        return [...this.#selectedPacks];
    }

    setWordPackages(ids) {
        if (!ids.every(id => id in Host.PACKS)) {
            throw new HostError('UNKNOWN_PACK');
        }
        this.#selectedPacks = [...new Set(ids)];
    }

    // Carrega um pacote (uma vez só). Lança HostError PACKS_LOAD_FAILED se falhar
    async loadWordPackage(id) {
        if (!(id in Host.PACKS)) {
            throw new HostError('UNKNOWN_PACK');
        }
        if (this.#loadedPacks[id]) {
            return;
        }
        try {
            let response = await fetch(`${this.#packsUrl}${id}.json`);
            if (!response.ok) {
                throw new Error(`Pacote ${id}: HTTP ${response.status}`);
            }
            this.#loadedPacks[id] = await response.json();
        } catch (error) {
            throw new HostError('PACKS_LOAD_FAILED', error.message, { cause: error });
        }
    }

    // Carrega o que falta dos pacotes informados (padrão: os marcados)
    async loadWordPackages(ids = this.#selectedPacks) {
        await Promise.all(ids.map(id => this.loadWordPackage(id)));
    }

    // Palavras distintas do pacote; null se ainda não foi carregado
    getPackWordCount(id) {
        let pack = this.#loadedPacks[id];
        return pack ? new Set(Object.values(pack).flatMap(list => Object.keys(list))).size : null;
    }

    // Palavras distintas dos pacotes marcados (já carregados) e das personalizadas em uso
    countWords() {
        let all = new Set(this.#activeCustomWords().map(e => e.word));
        this.#selectedPacks
            .filter(id => this.#loadedPacks[id])
            .forEach(id => Object.values(this.#loadedPacks[id]).forEach(list => Object.keys(list).forEach(w => all.add(w))));
        return all.size;
    }

    getUseCustomWords() {
        return this.#useCustomWords;
    }

    setUseCustomWords(use) {
        this.#useCustomWords = Boolean(use);
    }

    // Quantidade de palavras personalizadas guardadas (em uso ou não)
    getCustomWordCount() {
        return this.#customWords.length;
    }

    // Devolve false se a palavra ou a dica for vazia
    addCustomWord(word, hint) {
        word = word?.trim();
        hint = hint?.trim();
        if (!word || !hint) {
            return false;
        }
        this.#customWords.push({ word, hint });
        this.#save();
        return true;
    }

    #activeCustomWords() {
        return this.#useCustomWords ? this.#customWords : [];
    }

    // Palavras ({ word, hint }) dos pacotes marcados, sem repetir até esgotar o conjunto
    #baseWords() {
        let lists = this.#selectedPacks
            .filter(id => this.#loadedPacks[id])
            .flatMap(id => Object.values(this.#loadedPacks[id]));
        // o Map elimina palavras repetidas entre listas
        let selected = [...new Map(lists.flatMap(list => Object.entries(list)))]
            .map(([word, hint]) => ({ word, hint }));
        let unused = selected.filter(e => !this.#usedWords.includes(e.word));
        if (unused.length == 0) {
            this.#usedWords = this.#usedWords.filter(w => !selected.some(e => e.word === w));
            return selected;
        }
        return unused;
    }

    // Uma palavra personalizada sorteada some da lista; uma de pacote entra em usedWords
    #drawWord() {
        let custom = this.#activeCustomWords();
        let base = this.#baseWords().filter(e => !custom.some(c => c.word === e.word));
        let entry = Host.#draw([...custom, ...base]);
        let index = custom.indexOf(entry);
        if (index >= 0) {
            this.#customWords.splice(index, 1);
        }
        this.#usedWords.push(entry.word);
        return entry;
    }

    static #draw(items) {
        let index = Math.floor(Math.random() * items.length);
        return items.splice(index, 1)[0];
    }

    static #drawMany(items, count) {
        let draws = [];
        for (let i = 0; i < count; i++) {
            draws.push(Host.#draw(items));
        }
        return draws;
    }

    // Sorteio avulso, sem partida (jogo "palavra e dica"): devolve { word, hint }.
    // Usa o mesmo histórico de palavras já sorteadas. Lança HostError: PACKS_LOAD_FAILED, NO_WORDS
    async drawWord() {
        await this.loadWordPackages();
        if (this.#activeCustomWords().length == 0 && this.#baseWords().length == 0) {
            throw new HostError('NO_WORDS');
        }
        let { word, hint } = this.#drawWord();
        this.#save();
        return { word, hint };
    }

    // ---- Partida ----

    #requireMatch() {
        if (!this.#match) {
            throw new HostError('NO_MATCH');
        }
        return this.#match;
    }

    #requirePlayer(player) {
        let match = this.#requireMatch();
        if (!match.roster.includes(player)) {
            throw new HostError('UNKNOWN_PLAYER');
        }
        return match;
    }

    // Identifica a partida atual (null fora dela): serve para ignorar callbacks de partidas antigas
    getMatchId() {
        return this.#match?.id ?? null;
    }

    // Sorteia uma partida nova, substituindo a atual. onEvent recebe os eventos dela:
    //   { type: 'timerEnd', matchId }  o tempo acabou (a partida passa a estar encerrada)
    // Lança HostError: NOT_ENOUGH_PLAYERS, TOO_MANY_IMPOSTORS, PACKS_LOAD_FAILED, NO_WORDS
    async startMatch(onEvent) {
        let impostorCount = this.#impostorCount;
        if (this.#players.length < Host.MIN_PLAYERS) {
            throw new HostError('NOT_ENOUGH_PLAYERS');
        }
        if (this.tooManyImpostors(impostorCount)) {
            throw new HostError('TOO_MANY_IMPOSTORS');
        }
        await this.loadWordPackages();
        if (this.#activeCustomWords().length == 0 && this.#baseWords().length == 0) {
            throw new HostError('NO_WORDS');
        }

        let players = this.#players;
        // debug: um jogador chamado "impostor" é sempre o único impostor
        let debugImpostor = players.find(p => p.trim().toLowerCase() === 'impostor');
        let impostors = debugImpostor ? [debugImpostor] : Host.#drawMany([...players], impostorCount);

        let { word, hint } = this.#drawWord();

        // rotação cíclica: mantém a ordem da roda, mas varia quem começa
        let offset = Math.floor(Math.random() * players.length);
        let order = [...players.slice(offset), ...players.slice(0, offset)];

        this.stopMatchTimer();
        this.#match = {
            id: ++this.#matchSeq,
            word,
            hint,
            // ordem dos cartões e do link, que não revela quem começa
            roster: [...players],
            order,
            impostors,
            eliminated: new Set(),
            // quem já viu o próprio cartão e se o link foi compartilhado
            seen: new Set(),
            linkShared: false,
            // null: sem contagem regressiva
            remainingMs: this.#timerEnabled ? this.#matchMinutes * 60000 : null,
            deadline: null,
            timeout: null,
            // 'timeUp' quando o tempo acaba
            endedBy: null,
            onEvent,
        };
        this.#save();
        return { matchId: this.#match.id };
    }

    // Jogadores na ordem original (a dos cartões), que não revela quem começa
    getMatchRoster() {
        return [...this.#requireMatch().roster];
    }

    // Jogadores na ordem da roda; o primeiro é quem começa
    getMatchPlayerOrder({ onlyActive = false } = {}) {
        let match = this.#requireMatch();
        return match.order.filter(p => !onlyActive || !match.eliminated.has(p));
    }

    // O que o jogador pode saber: civil recebe a palavra; impostor recebe só a dica
    //   { role: 'civil', word } | { role: 'impostor', hint }
    checkWord(player) {
        let match = this.#requirePlayer(player);
        return match.impostors.includes(player)
            ? { role: 'impostor', hint: match.hint }
            : { role: 'civil', word: match.word };
    }

    // Registra que o jogador viu o próprio cartão
    markSeen(player) {
        this.#requirePlayer(player);
        this.#match.seen.add(player);
    }

    // Registra que o link da partida foi compartilhado (ninguém precisa ver o cartão neste aparelho)
    markLinkShared() {
        this.#requireMatch().linkShared = true;
    }

    // Todos viram seus cartões, ou o link foi compartilhado
    isReadyToStart() {
        let match = this.#requireMatch();
        return match.linkShared || match.seen.size === match.roster.length;
    }

    // Segredo da partida inteira, para montar o link de revelação offline
    // (com um servidor, cada jogador consultaria o seu papel e isto deixaria de existir)
    getShareData() {
        let match = this.#requireMatch();
        return { roster: [...match.roster], word: match.word, hint: match.hint, impostors: [...match.impostors] };
    }

    // ---- Tempo ----

    // Começa (ou retoma) a contagem regressiva; ao zerar, emite 'timerEnd'
    startMatchTimer() {
        let match = this.#match;
        if (!match || match.remainingMs === null || match.endedBy) {
            return;
        }
        clearTimeout(match.timeout);
        match.deadline = Date.now() + match.remainingMs;
        // o prazo é um instante absoluto: a contagem não atrasa com o app em segundo plano
        match.timeout = setTimeout(() => this.#onTimeout(match), match.remainingMs);
    }

    #onTimeout(match) {
        if (match.timeout === null) {
            return;
        }
        let left = match.deadline - Date.now();
        if (left > 0) {
            match.timeout = setTimeout(() => this.#onTimeout(match), left);
            return;
        }
        match.timeout = null;
        match.remainingMs = 0;
        match.endedBy = 'timeUp';
        match.onEvent?.({ type: 'timerEnd', matchId: match.id });
    }

    // Pausa a contagem, guardando o que falta
    stopMatchTimer() {
        let match = this.#match;
        if (!match || match.timeout === null) {
            return;
        }
        clearTimeout(match.timeout);
        match.timeout = null;
        match.remainingMs = Math.max(0, match.deadline - Date.now());
    }

    // Milissegundos que faltam; null se a partida não tem contagem regressiva
    getRemainingMs() {
        let match = this.#match;
        if (!match || match.remainingMs === null) {
            return null;
        }
        return match.timeout === null ? match.remainingMs : Math.max(0, match.deadline - Date.now());
    }

    // ---- Votação e fim ----

    getRemainingImpostors() {
        let match = this.#requireMatch();
        return match.impostors.filter(p => !match.eliminated.has(p)).length;
    }

    // Elimina o jogador e devolve o papel dele ('civil' | 'impostor').
    // Também pausa a contagem; quem chama a retoma com startMatchTimer.
    eliminatePlayer(player) {
        let match = this.#requirePlayer(player);
        if (match.eliminated.has(player)) {
            throw new HostError('ALREADY_ELIMINATED');
        }
        if (this.getMatchStatus().over) {
            throw new HostError('MATCH_OVER');
        }
        this.stopMatchTimer();
        match.eliminated.add(player);
        return match.impostors.includes(player) ? 'impostor' : 'civil';
    }

    // Situação da partida:
    //   over: encerrou
    //   winner: 'civils' | 'impostors' (null se não encerrou)
    //   reason: 'timeUp' | 'impostorsFound' | 'civilsNotMajority' (null se não encerrou)
    getMatchStatus() {
        let match = this.#requireMatch();
        let remainingImpostors = this.getRemainingImpostors();
        // impostores em número igual ou maior que o de civis restantes
        let civils = match.roster.filter(p => !match.eliminated.has(p) && !match.impostors.includes(p)).length;
        let reason = match.endedBy
            ?? (remainingImpostors === 0 ? 'impostorsFound' : remainingImpostors >= civils ? 'civilsNotMajority' : null);
        return {
            over: reason !== null,
            winner: reason === null ? null : reason === 'impostorsFound' ? 'civils' : 'impostors',
            reason,
            remainingImpostors,
        };
    }

    // Situação final com o segredo revelado; só depois de encerrada (MATCH_NOT_OVER)
    getMatchResult() {
        let match = this.#requireMatch();
        let status = this.getMatchStatus();
        if (!status.over) {
            throw new HostError('MATCH_NOT_OVER');
        }
        return { ...status, word: match.word, hint: match.hint, impostors: [...match.impostors] };
    }
}

if (typeof module !== 'undefined') {
    module.exports = { Host, HostError };
}
