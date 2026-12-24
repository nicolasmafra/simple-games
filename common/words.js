// Palavras, comum aos jogos: pacotes, palavras personalizadas e sorteio sem repetição.
// Sem textos de interface; o localStorage das palavras fica encapsulado aqui.

// code: identificador estável; a interface decide o texto da mensagem
class HostError extends Error {
    constructor(code, message, options) {
        super(message ?? code, options);
        this.name = 'HostError';
        this.code = code;
    }
}

class WordBank {
    // pacotes disponíveis: cada id corresponde a words/<id>.json
    static PACKS = { comum: "Comum", tv: "TV", lugares: "Lugares", comidas: "Comidas", profissoes: "Profissões", esportes: "Esportes", musica: "Música", personalidades: "Personalidades", games: "Games", marcas: "Marcas", biblia: "Bíblia", pictionary_facil: "Pictionary fácil", pictionary_medio: "Pictionary médio", pictionary_dificil: "Pictionary difícil" };
    // pictionary_*: traduzidos de https://github.com/wordgeneratorpictionary/pictionary-words
    // (gerador: https://wordgeneratorpictionary.com/), licença para uso não comercial
    // desabilitados por padrão
    static OFF_BY_DEFAULT_PACKS = ["biblia", "pictionary_facil", "pictionary_medio", "pictionary_dificil"];

    #storage;
    #packsUrl;
    // a seleção de pacotes e o uso das palavras personalizadas não são salvos: F5 volta ao padrão
    #selectedPacks = Object.keys(WordBank.PACKS).filter(id => !WordBank.OFF_BY_DEFAULT_PACKS.includes(id));
    #useCustomWords = false;
    // palavras personalizadas ({ word, hint }) e palavras dos pacotes já sorteadas
    #customWords = [];
    #usedWords = [];
    #loadedPacks = {};

    // storage: qualquer objeto com getItem/setItem/removeItem; packsUrl: onde ficam os <id>.json
    constructor({ storage = globalThis.localStorage, packsUrl = '../common/words/' } = {}) {
        this.#storage = storage;
        this.#packsUrl = packsUrl;
        this.#load();
    }

    #save() {
        this.#storage.setItem("words", JSON.stringify(this.#customWords));
        this.#storage.setItem("usedWords", JSON.stringify(this.#usedWords));
    }

    #load() {
        let storage = this.#storage;
        let savedWords = storage.getItem("words");
        if (savedWords) {
            // palavras salvas antes das dicas são strings: ficam sem dica
            this.#customWords = JSON.parse(savedWords)
                .map(w => typeof w === 'string' ? { word: w, hint: '' } : w);
        }
        this.#usedWords = JSON.parse(storage.getItem("usedWords")) || [];
        // chaves antigas: a seleção deixou de ser salva
        storage.removeItem("selectedPacks");
        storage.removeItem("useCustomWords");
    }

    // ---- Palavras ----

    getWordPackages() {
        return [...this.#selectedPacks];
    }

    setWordPackages(ids) {
        if (!ids.every(id => id in WordBank.PACKS)) {
            throw new HostError('UNKNOWN_PACK');
        }
        this.#selectedPacks = [...new Set(ids)];
    }

    // Carrega um pacote (uma vez só). Lança HostError PACKS_LOAD_FAILED se falhar
    async loadWordPackage(id) {
        if (!(id in WordBank.PACKS)) {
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

    // Sorteia { word, hint }; uma personalizada sorteada some da lista, uma de pacote entra em usedWords.
    // Lança HostError: PACKS_LOAD_FAILED, NO_WORDS
    async drawWord() {
        await this.loadWordPackages();
        if (this.#activeCustomWords().length == 0 && this.#baseWords().length == 0) {
            throw new HostError('NO_WORDS');
        }
        let custom = this.#activeCustomWords();
        let base = this.#baseWords().filter(e => !custom.some(c => c.word === e.word));
        let entry = WordBank.draw([...custom, ...base]);
        let index = custom.indexOf(entry);
        if (index >= 0) {
            this.#customWords.splice(index, 1);
        }
        this.#usedWords.push(entry.word);
        this.#save();
        return { word: entry.word, hint: entry.hint };
    }

    static draw(items) {
        let index = Math.floor(Math.random() * items.length);
        return items.splice(index, 1)[0];
    }
}
