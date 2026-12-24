// Lista de seleção de pacotes de palavras (jQuery): preenche #packList e o botão #toggleAllPacks
function plural(count, one, many) {
    return `${count} ${count === 1 ? one : many}`;
}

class PackList {
    #bank;
    #onChange;
    #onError;

    // bank: um WordBank; onChange: a seleção ou as contagens mudaram; onError: um pacote não carregou
    constructor(bank, { onChange, onError }) {
        this.#bank = bank;
        this.#onChange = onChange;
        this.#onError = onError;
        this.#render();
        $('#toggleAllPacks').on('click', () => this.#select(this.#allSelected() ? [] : Object.keys(WordBank.PACKS)));
        this.#load();
    }

    summary() {
        return `${plural(this.#bank.getWordPackages().length, 'pacote', 'pacotes')} · ${plural(this.#bank.countWords(), 'palavra', 'palavras')}`;
    }

    // contagem de palavras de cada pacote; se o pacote não carregar, fica em branco
    syncCounts() {
        Object.keys(WordBank.PACKS).forEach(async id => {
            try {
                await this.#bank.loadWordPackage(id);
            } catch (error) {
                console.error(error);
                return;
            }
            $(`#count_${id}`).text(plural(this.#bank.getPackWordCount(id), 'palavra', 'palavras'));
            this.#onChange();
        });
    }

    async #load() {
        try {
            await this.#bank.loadWordPackages();
            this.#onChange();
        } catch (error) {
            console.error(error);
            this.#onError();
        }
    }

    #select(ids) {
        this.#bank.setWordPackages(ids);
        Object.keys(WordBank.PACKS).forEach(id => $(`#pack_${id}`).prop('checked', ids.includes(id)));
        this.#syncToggleAll();
        this.#onChange();
        this.#load();
    }

    #allSelected() {
        return this.#bank.getWordPackages().length === Object.keys(WordBank.PACKS).length;
    }

    #syncToggleAll() {
        $('#toggleAllPacks').text(this.#allSelected() ? 'Desmarcar todos' : 'Marcar todos');
    }

    #render() {
        Object.entries(WordBank.PACKS).forEach(([id, name]) => {
            let checkbox = $('<input type="checkbox" role="switch" class="form-check-input m-0">')
                .attr('id', `pack_${id}`)
                .prop('checked', this.#bank.getWordPackages().includes(id))
                .on('change', event => {
                    let others = this.#bank.getWordPackages().filter(p => p !== id);
                    this.#select(event.target.checked ? [...others, id] : others);
                });
            let text = $('<span class="flex-grow-1">').text(name)
                .append($('<small class="d-block text-body-secondary">').attr('id', `count_${id}`));
            let toggle = $('<span class="form-check form-switch m-0 p-0">').append(checkbox);
            // o label envolve tudo: a linha inteira é o alvo de toque
            $('<label class="list-group-item d-flex align-items-center gap-3 py-3">')
                .append(text, toggle)
                .appendTo('#packList');
        });
        this.#syncToggleAll();
    }
}
