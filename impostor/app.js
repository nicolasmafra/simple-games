// pacotes disponíveis: cada id corresponde a ../common/words/<id>.json
const PACKS = { comum: "Comum", biblia: "Bíblia", tv: "TV", lugares: "Lugares", comidas: "Comidas", profissoes: "Profissões", esportes: "Esportes", musica: "Música", personalidades: "Personalidades", games: "Games", marcas: "Marcas" };
let loadedPacks = {};
let selectedPacks = Object.keys(PACKS);
let words = [];
let players = [];
let useCustomWords = true;
let usedWords = [];
let timerEnabled = false;
let timerMinutes = 5;
const MAX_TIMER_MINUTES = 60;
const SUSPENSE_MS = 3000;
const DRAWN_MS = 1400;
const MIN_PLAYERS = 3;
// partida atual; null fora dela
let match = null;
// dados do link de revelação aberto; só existem na memória e somem depois da leitura
let linkData = null;
// a página foi aberta por um link: não há "início" a que voltar
let openedFromLink = false;
const LINK_VERSION = 1;
const LINK_SALT_BYTES = 6;
const LINK_READ_LIMIT = 50;

function start() {
    $('#screen_players').on("submit", addPlayer);
    $('#screen_words').on("submit", addWord);
    load();
    renderPackList();
    loadSelectedPacks();
    $('#useCustomWords').on('change', function () {
        useCustomWords = this.checked;
        syncCustomWords();
        save();
    });
    syncCustomWords();
    $('#timerEnabled').on('change', function () {
        timerEnabled = this.checked;
        syncTimerSettings();
        save();
    });
    syncTimerSettings();
    syncStepper();
    syncSummaries();
    window.addEventListener('popstate', onPopState);
    // após um reload, o histórico pode ter sobrado de uma tela mais funda
    syncHistory();
    $('#revealCard')
        .on('pointerdown', function (event) {
            event.preventDefault();
            showSecret();
        })
        .on('pointerup pointercancel pointerleave', hideSecret)
        .on('contextmenu', event => event.preventDefault())
        .on('keydown', function (event) {
            if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault();
                showSecret();
            }
        })
        .on('keyup blur', hideSecret);
    // se o app sair de foco, o segredo não pode ficar na tela
    $(document).on('visibilitychange', hideSecret);
    // o sistema solta o wake lock quando o app sai de foco: pede de novo na volta
    $(document).on('visibilitychange', syncWakeLock);
    // na captura: startMatch desabilita o botão antes de o evento subir
    document.addEventListener('click', vibrateOnTap, true);
    openLinkFromUrl();
}

// sem suporte no iOS Safari
function vibrateOnTap(event) {
    if (event.target.closest('.btn, .list-group-item-action, label.list-group-item')) {
        navigator.vibrate?.(10);
    }
}

let inMatch = false;
let wakeLock = null;

// Mantém a tela acesa durante a partida, se o navegador permitir
async function syncWakeLock() {
    if (!inMatch) {
        wakeLock?.release();
        wakeLock = null;
        return;
    }
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) {
        return;
    }
    try {
        let lock = await navigator.wakeLock.request('screen');
        // enquanto esperava, a partida pode ter acabado ou outro pedido já ter sido atendido
        if (!inMatch || (wakeLock && !wakeLock.released)) {
            lock.release();
        } else {
            wakeLock = lock;
        }
    } catch (error) {
        // recusado (ex.: economia de bateria): o jogo segue normalmente
        console.debug(error);
    }
}

function plural(count, one, many) {
    return `${count} ${count === 1 ? one : many}`;
}

// subtítulos dos botões
function syncSummaries() {
    $('#wordsSummary').text(`${plural(selectedPacks.length, 'pacote', 'pacotes')} · ${plural(customWords().length, 'personalizada', 'personalizadas')}`);
}

// nível de cada tela: é também quantas entradas ela ocupa no histórico
const SCREEN_DEPTH = { home: 0, howto: 1, players: 1, rules: 2, words: 3, drawn: 3, match: 3, link: 3, reveal: 4, first: 3, playing: 3, verdict: 3, end: 3 };
// ordem no fluxo: define de que lado a próxima tela entra
const SCREEN_ORDER = ['home', 'link', 'howto', 'players', 'rules', 'words', 'drawn', 'match', 'reveal', 'first', 'playing', 'verdict', 'end'];
const MATCH_SCREENS = ['drawn', 'match', 'reveal', 'first', 'playing', 'verdict'];
let currentScreen = 'home';

function historyDepth() {
    return history.state?.depth ?? 0;
}

function syncHistory() {
    let target = SCREEN_DEPTH[currentScreen];
    let depth = historyDepth();
    if (depth > target) {
        history.go(target - depth);
    }
    for (let i = depth + 1; i <= target; i++) {
        history.pushState({ depth: i }, '');
    }
}

// Botão voltar do aparelho: faz o mesmo que o botão da tela atual
function onPopState() {
    let depth = historyDepth();
    let target = SCREEN_DEPTH[currentScreen];
    if (depth >= target) {
        // ajuste feito pelo próprio app, ou o "avançar" do navegador (desfeito)
        syncHistory();
        return;
    }
    let modalOpen = $('.modal').hasClass('show');
    // nestas telas o "voltar" não sai direto
    if (modalOpen || currentScreen === 'link' || ['drawn', 'match', 'first', 'playing', 'verdict'].includes(currentScreen)) {
        // continua na tela: forward() em vez de pushState, pois o Chrome
        // pode pular entradas criadas sem um toque do usuário
        history.forward();
        if (modalOpen) {
            hideModal();
        } else if (['match', 'first', 'playing'].includes(currentScreen)) {
            confirmLeave();
        } else if (currentScreen === 'verdict' && !$('#verdictContinue').prop('disabled')) {
            continueMatch();
        }
    } else if (currentScreen === 'reveal') {
        closeReveal();
    } else {
        showScreen({ howto: openedFromLink ? 'link' : 'home', players: 'home', rules: 'players', words: 'rules', end: 'home' }[currentScreen]);
    }
}

function showScreen(name) {
    syncSummaries();
    if (name === 'words') {
        syncPackCounts();
    }
    if (name === 'rules') {
        syncStepper();
    }
    if (name !== currentScreen) {
        // um novo sorteio é sempre um avanço, mesmo a partir do fim
        let forward = name === 'drawn' || SCREEN_ORDER.indexOf(name) > SCREEN_ORDER.indexOf(currentScreen);
        $('.screen').hide().removeClass('from-left from-right');
        $('#screen_' + name).addClass(forward ? 'from-right' : 'from-left').show();
        window.scrollTo(0, 0);
    }
    currentScreen = name;
    syncHistory();
    inMatch = MATCH_SCREENS.includes(name);
    if (!inMatch) {
        stopTimer();
    }
    syncWakeLock();
}

function syncTimerSettings() {
    $('#timerEnabled').prop('checked', timerEnabled);
    $('#timerSettings').toggle(timerEnabled);
    $('#timerMinutes').val(timerMinutes);
    $('#timerMinus').prop('disabled', timerMinutes <= 1);
    $('#timerPlus').prop('disabled', timerMinutes >= MAX_TIMER_MINUTES);
}

function stepTimer(delta) {
    timerMinutes = Math.min(MAX_TIMER_MINUTES, Math.max(1, timerMinutes + delta));
    syncTimerSettings();
    save();
}

// impostores precisam ser menos que os civis
function tooManyImpostors(count) {
    return count * 2 >= players.length;
}

// o máximo só limita o "+": um valor salvo maior não é alterado sozinho, mas bloqueia o sorteio
function syncStepper() {
    let count = parseInt($('[name="impostorCount"]').val()) || 0;
    $('#impostorMinus').prop('disabled', count <= 1);
    $('#impostorPlus').prop('disabled', tooManyImpostors(count + 1));

    let fewPlayers = players.length < MIN_PLAYERS;
    $('#playersNext').prop('disabled', fewPlayers).html(fewPlayers ? 'Poucos jogadores' : 'Avançar &rarr;');
    let blocked = tooManyImpostors(count);
    $('#drawButton').prop('disabled', blocked).text(blocked ? 'Muitos impostores' : 'Sortear');
}

function stepImpostors(delta) {
    let count = parseInt($('[name="impostorCount"]').val()) || 0;
    $('[name="impostorCount"]').val(Math.max(1, count + delta));
    syncStepper();
    save();
}

// Iniciais (primeiro e último nome) em um círculo com cor derivada do nome
function fillAvatar(avatar, name) {
    let parts = name.trim().split(/\s+/);
    if (parts.length > 1) {
        parts = [parts[0], parts[parts.length - 1]];
    }
    let hue = [...name].reduce((hash, char) => (hash * 31 + char.codePointAt(0)) % 360, 0);
    // [...part] não parte emojis ao meio
    return avatar
        .text(parts.map(part => [...part][0] || '').join('').toUpperCase())
        .css('background-color', `oklch(0.5 0.13 ${hue})`);
}

function addPlayer(event) {
    event.preventDefault();

    let element = $('[name="newPlayer"]');
    let newPlayer = element.val();
    element.val('');
    if (!newPlayer || players.includes(newPlayer)) {
        return;
    }
    players.push(newPlayer);

    syncPlayerList();
    save();
    // o rodapé fixo cobriria o nome recém-adicionado
    window.scrollTo(0, document.body.scrollHeight);
}

function confirmRemovePlayer(dom) {
    let player = $(dom).data('player');
    showModal(`Remover <b>${$('<div>').text(player).html()}</b>?`, {
        okText: "Remover",
        cancelText: "Manter",
        onOk: () => {
            removePlayer(dom);
            hideModal();
        }
    });
}

function removePlayer(dom) {
    let element = $(dom);
    let player = element.data('player');
    let index = players.indexOf(player);
    players.splice(index, 1);
    syncPlayerList();
    save();
}

function addWord(event) {
    event.preventDefault();

    let wordElement = $('[name="newWord"]');
    let hintElement = $('[name="newHint"]');
    let word = wordElement.val().trim();
    let hint = hintElement.val().trim();
    if (!word || !hint) {
        // o botão é fixo: o foco leva até o campo que falta, mesmo fora da tela
        (word ? hintElement : wordElement).trigger('focus');
        return;
    }
    words.push({ word, hint });
    wordElement.val('').trigger('focus');
    hintElement.val('');
    syncWordCounter();
    save();
}

async function loadPack(id) {
    if (!loadedPacks[id]) {
        let response = await fetch(`../common/words/${id}.json`);
        if (!response.ok) {
            throw new Error(`Pacote ${id}: HTTP ${response.status}`);
        }
        loadedPacks[id] = await response.json();
    }
}

// Carrega o que falta dos pacotes marcados; devolve false se algum falhar
async function loadSelectedPacks() {
    try {
        await Promise.all(selectedPacks.map(loadPack));
        return true;
    } catch (error) {
        console.error(error);
        showModal("Não foi possível carregar as palavras. Verifique a conexão.");
        return false;
    }
}

function setSelectedPacks(ids) {
    selectedPacks = ids;
    Object.keys(PACKS).forEach(id => $(`#pack_${id}`).prop('checked', ids.includes(id)));
    syncToggleAll();
    save();
    loadSelectedPacks();
}

function allPacksSelected() {
    return selectedPacks.length === Object.keys(PACKS).length;
}

function syncToggleAll() {
    $('#toggleAllPacks').text(allPacksSelected() ? 'Desmarcar todos' : 'Marcar todos');
}

function toggleAllPacks() {
    setSelectedPacks(allPacksSelected() ? [] : Object.keys(PACKS));
}

// contagem de palavras de cada pacote; se o pacote não carregar, fica em branco
function syncPackCounts() {
    Object.keys(PACKS).forEach(async id => {
        try {
            await loadPack(id);
        } catch (error) {
            console.error(error);
            return;
        }
        let count = new Set(Object.values(loadedPacks[id]).flatMap(list => Object.keys(list))).size;
        $(`#count_${id}`).text(plural(count, 'palavra', 'palavras'));
    });
}

function renderPackList() {
    Object.entries(PACKS).forEach(([id, name]) => {
        let checkbox = $('<input type="checkbox" role="switch" class="form-check-input m-0">')
            .attr('id', `pack_${id}`)
            .prop('checked', selectedPacks.includes(id))
            .on('change', function () {
                let others = selectedPacks.filter(p => p !== id);
                setSelectedPacks(this.checked ? [...others, id] : others);
            });
        let text = $('<span class="flex-grow-1">').text(name)
            .append($('<small class="d-block text-body-secondary">').attr('id', `count_${id}`));
        let toggle = $('<span class="form-check form-switch m-0 p-0">').append(checkbox);
        // o label envolve tudo: a linha inteira é o alvo de toque
        $('<label class="list-group-item d-flex align-items-center gap-3 py-3">')
            .append(text, toggle)
            .appendTo('#packList');
    });
    syncToggleAll();
}

function syncCustomWords() {
    $('#useCustomWords').prop('checked', useCustomWords);
    $('#customWords, #addWordBar').toggle(useCustomWords);
}

function customWords() {
    return useCustomWords ? words : [];
}

// Palavras ({ word, hint }) dos pacotes marcados, sem repetir até esgotar o conjunto
function baseWords() {
    let lists = selectedPacks
        .filter(id => loadedPacks[id])
        .flatMap(id => Object.values(loadedPacks[id]));
    // o Map elimina palavras repetidas entre listas
    let selected = [...new Map(lists.flatMap(list => Object.entries(list)))]
        .map(([word, hint]) => ({ word, hint }));
    let unused = selected.filter(e => !usedWords.includes(e.word));
    if (unused.length == 0) {
        usedWords = usedWords.filter(w => !selected.some(e => e.word === w));
        return selected;
    }
    return unused;
}

function drawWord() {
    let custom = customWords();
    let base = baseWords().filter(e => !custom.some(c => c.word === e.word));
    let entry = draw([...custom, ...base]);
    let index = custom.indexOf(entry);
    if (index >= 0) {
        words.splice(index, 1);
    }
    usedWords.push(entry.word);
    return entry;
}

function syncWordCounter() {
    $("#wordCounter").text(words.length);
}

function syncPlayerList() {
    let container = $('#playerList');
    container.find('.item').remove();
    if (players.length == 0) {
        container.find('.empty').show();
    } else {
        container.find('.empty').hide();
    }
    players.forEach(player => {
        let resultItem = container.find('.template').clone();
        resultItem.removeClass('template').addClass('item');
        resultItem.data('player', player);
        resultItem.find('.content').text(player);
        fillAvatar(resultItem.find('.avatar'), player);
        container.append(resultItem);
    });
    syncStepper();
}

function save() {
    localStorage.setItem("words", JSON.stringify(words));
    localStorage.setItem("selectedPacks", JSON.stringify(selectedPacks));
    localStorage.setItem("impostorCount", $('[name="impostorCount"]').val());
    localStorage.setItem("players", JSON.stringify(players));
    localStorage.setItem("useCustomWords", JSON.stringify(useCustomWords));
    localStorage.setItem("usedWords", JSON.stringify(usedWords));
    localStorage.setItem("timerEnabled", JSON.stringify(timerEnabled));
    localStorage.setItem("timerMinutes", JSON.stringify(timerMinutes));
}

function load() {
    let savedWords = localStorage.getItem("words");
    if (savedWords) {
        // palavras salvas antes das dicas são strings: ficam sem dica
        words = JSON.parse(savedWords)
            .map(w => typeof w === 'string' ? { word: w, hint: '' } : w);
        syncWordCounter();
    }
    let impostorCount = localStorage.getItem("impostorCount");
    if (impostorCount) {
        $('[name="impostorCount"]').val(impostorCount);
    }
    selectedPacks = (JSON.parse(localStorage.getItem("selectedPacks")) || Object.keys(PACKS))
        .filter(id => id in PACKS);
    useCustomWords = JSON.parse(localStorage.getItem("useCustomWords")) ?? true;
    usedWords = JSON.parse(localStorage.getItem("usedWords")) || [];
    timerEnabled = JSON.parse(localStorage.getItem("timerEnabled")) ?? false;
    timerMinutes = JSON.parse(localStorage.getItem("timerMinutes")) || 5;
    let savedPlayers = localStorage.getItem("players");
    if (savedPlayers) {
        players = JSON.parse(savedPlayers);
        syncPlayerList();
    }
}

function confirmLeave() {
    showModal("Tem certeza que deseja voltar?", {
        okText: "Sair",
        cancelText: "Ficar",
        onOk: () => {
            showScreen('rules');
            hideModal();
        }
    });
}

let reveal = null;

// Abre o cartão do jogador; o segredo só aparece enquanto o dedo estiver pressionado
function openReveal(player, html, item, fromLink = false) {
    reveal = { player, html, item, fromLink, seen: false };
    $('#revealPlayer').text(player);
    hideSecret();
    showScreen('reveal');
}

function showSecret() {
    if (!reveal) {
        return;
    }
    reveal.seen = true;
    $('#revealPrompt').hide();
    $('#revealSecret').html(reveal.html).show();
    $('#revealCard').addClass('revealed');
}

function hideSecret() {
    $('#revealCard').removeClass('revealed');
    $('#revealSecret').hide().empty();
    $('#revealPrompt').show();
}

function closeReveal() {
    hideSecret();
    let closed = reveal;
    reveal = null;
    if (closed?.fromLink) {
        // leu: os dados somem da memória deste aparelho
        if (closed.seen) {
            consumeLink();
        }
        showScreen('link');
        return;
    }
    if (closed?.seen) {
        closed.item.addClass('opacity-50').find('.content').text(`✓ ${closed.player}`);
        match.seen.add(closed.player);
    }
    syncStartBar();
    showScreen('match');
}

function syncStartBar() {
    $('#startBar').toggle(match.linkShared || match.seen.size === match.players.length);
}

function escapeHtml(text) {
    return $('<div>').text(text).html();
}

// Texto do cartão: vale para o cartão local e para o link
function secretHtml(isImpostor, word, hint) {
    if (isImpostor) {
        let hintText = hint ? `<div class="mt-4">A palavra dica é:<div class="display-6 fw-bold">${escapeHtml(hint)}</div></div>` : '';
        return `<div class="fs-4">Você é o <b class="role-impostor">impostor</b>!</div>${hintText}`;
    }
    // o CSS dimensiona a fonte pelo maior trecho sem quebra da palavra
    let wordLength = Math.max(...word.split(/[\s-]+/).map(part => part.length));
    return `<div class="fs-4">Você é <b class="role-civil">civil</b>.</div><div class="mt-4">A palavra secreta é:<div class="secret-word" style="--len: ${wordLength}">${escapeHtml(word)}</div></div>`;
}

// ---- Link de revelação: cada jogador lê o próprio papel no próprio aparelho ----

// Ofuscação, não criptografia: só impede de ler o conteúdo a olho nu na URL.
// Fluxo de bytes (xorshift32) semeado pelo sal aleatório de cada link.
function xorBytes(bytes, salt) {
    let state = 0x811c9dc5;
    for (const byte of salt) {
        state = Math.imul(state ^ byte, 16777619);
    }
    state = state || 1;
    return bytes.map(byte => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return byte ^ (state & 255);
    });
}

function toBase64Url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
    return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function buildLink() {
    let { roster, word, hint, impostors } = match;
    let salt = crypto.getRandomValues(new Uint8Array(LINK_SALT_BYTES));
    // impostores por posição na lista, não por nome
    let payload = [LINK_VERSION, roster, word, hint, impostors.map(p => roster.indexOf(p))];
    let body = xorBytes(new TextEncoder().encode(JSON.stringify(payload)), salt);
    return `${location.href.replace(/[?#].*$/, '')}#r=${toBase64Url(new Uint8Array([...salt, ...body]))}`;
}

// A URL é dado não confiável: valida tudo e lança erro se algo estiver fora do formato
function parseLink(token) {
    let bytes = fromBase64Url(token);
    let salt = bytes.slice(0, LINK_SALT_BYTES);
    let json = new TextDecoder('utf-8', { fatal: true }).decode(xorBytes(bytes.slice(LINK_SALT_BYTES), salt));
    let [version, players, word, hint, impostors] = JSON.parse(json);
    let valid = version === LINK_VERSION
        && Array.isArray(players) && players.length > 0 && players.every(p => typeof p === 'string')
        && typeof word === 'string' && typeof hint === 'string'
        && Array.isArray(impostors) && impostors.every(i => Number.isInteger(i) && i >= 0 && i < players.length);
    if (!valid) {
        throw new Error('Link fora do formato');
    }
    return { id: toBase64Url(salt), players, word, hint, impostors };
}

// ids dos links já lidos neste aparelho: impede reabrir o mesmo link depois da leitura
function readLinks() {
    try {
        return JSON.parse(localStorage.getItem("readLinks")) || [];
    } catch (error) {
        return [];
    }
}

function openLinkFromUrl() {
    let token = new URLSearchParams(location.hash.slice(1)).get('r');
    if (token === null) {
        return;
    }
    // tira os dados da URL: a partir daqui só existem na memória desta página
    history.replaceState(history.state, '', location.pathname + location.search);
    let data;
    try {
        data = parseLink(token);
    } catch (error) {
        console.error(error);
        showModal("Link inválido ou incompleto. Peça para enviarem de novo.");
        return;
    }
    if (readLinks().includes(data.id)) {
        showModal("Este link já foi lido neste aparelho.");
        return;
    }
    linkData = data;
    openedFromLink = true;
    renderLink();
    showScreen('link');
}

// "Voltar" das regras: quem veio por link volta ao link, não ao início
function leaveHowto() {
    showScreen(openedFromLink ? 'link' : 'home');
}

function renderLink() {
    let list = $('#linkPlayers').empty();
    $('#linkPending').toggle(linkData !== null);
    $('#linkDone').toggle(linkData === null);
    linkData?.players.forEach((player, index) => {
        $('<button type="button" class="btn btn-secondary btn-lg d-flex align-items-center justify-content-center gap-2">')
            .append(fillAvatar($('<span class="avatar" aria-hidden="true">'), player))
            .append($('<span class="text-break">').text(player))
            .on('click', () => confirmLinkPlayer(index))
            .appendTo(list);
    });
}

function confirmLinkPlayer(index) {
    let player = linkData.players[index];
    showModal(`Você é <b>${escapeHtml(player)}</b>?<div class="text-body-secondary mt-2">Só dá para ler uma vez.</div>`, {
        okText: "Sim, sou eu",
        cancelText: "Não",
        onOk: () => {
            hideModal();
            if (linkData) {
                openReveal(player, secretHtml(linkData.impostors.includes(index), linkData.word, linkData.hint), null, true);
            }
        }
    });
}

// apaga os dados da memória e marca o link como lido neste aparelho
function consumeLink() {
    localStorage.setItem("readLinks", JSON.stringify([...readLinks(), linkData.id].slice(-LINK_READ_LIMIT)));
    linkData = null;
    renderLink();
}

async function shareLink() {
    let url = buildLink();
    if (navigator.share) {
        try {
            await navigator.share({ title: 'Impostor', text: 'Abra, toque no seu nome e leia em segredo. Só dá para ler uma vez.', url });
            linkShared();
            return;
        } catch (error) {
            // fechar a folha de compartilhamento não é erro
            if (error.name === 'AbortError') {
                return;
            }
            console.debug(error);
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        showModal("Link copiado! Envie para os jogadores.");
    } catch (error) {
        console.debug(error);
        showModal(`Copie o link e envie aos jogadores:<input readonly class="form-control mt-3" value="${url}" onfocus="this.select()">`);
    }
    linkShared();
}

// com o link enviado, ninguém precisa ver o cartão neste aparelho para iniciar
function linkShared() {
    match.linkShared = true;
    syncStartBar();
}

async function startMatch(button) {
    button.disabled = true;
    try {
        if (await drawMatch()) {
            showDrawn();
        }
    } finally {
        button.disabled = false;
    }
}

// tela de passagem entre o sorteio e os cartões
function showDrawn() {
    let drawn = match;
    showScreen('drawn');
    setTimeout(() => {
        if (match === drawn && currentScreen === 'drawn') {
            showScreen('match');
        }
    }, DRAWN_MS);
}

// Sorteia a partida; devolve false se não for possível
async function drawMatch() {
    let resultContainer = $("#result");
    resultContainer.empty();
    $('#startBar').hide();

    let impostorCount = parseInt($('[name="impostorCount"]').val());

    if (players.length < MIN_PLAYERS) {
        showModal("Adicione mais jogadores");
        return false;
    }
    if (tooManyImpostors(impostorCount)) {
        showModal("Deve haver menos impostores que civis");
        return false;
    }
    if (!await loadSelectedPacks()) {
        return false;
    }
    if (customWords().length == 0 && baseWords().length == 0) {
        showModal("Antes adicione alguma palavra ou marque um pacote");
        return false;
    }

    // debug: um jogador chamado "impostor" é sempre o único impostor
    let debugImpostor = players.find(p => p.trim().toLowerCase() === 'impostor');
    let impostors = debugImpostor ? [debugImpostor] : drawMany([...players], impostorCount);

    let { word, hint } = drawWord();

    // rotação cíclica: mantém a ordem da roda, mas varia quem começa
    let offset = Math.floor(Math.random() * players.length);
    let rotated = [...players.slice(offset), ...players.slice(0, offset)];

    stopTimer();
    match = {
        word,
        hint,
        // ordem dos cartões e do link, que não revela quem começa
        roster: [...players],
        players: rotated,
        impostors,
        eliminated: new Set(),
        seen: new Set(),
        linkShared: false,
        // null: sem contagem regressiva
        remainingMs: timerEnabled ? timerMinutes * 60000 : null,
        deadline: null,
        interval: null,
    };

    // cartões na ordem original, para não revelar quem começa
    players.forEach(player => {
        let isImpostor = impostors.includes(player);

        let resultItem = $('<button type="button" class="btn btn-secondary btn-lg d-flex align-items-center justify-content-center gap-2">')
            .append(fillAvatar($('<span class="avatar" aria-hidden="true">'), player))
            .append($('<span class="content text-break">').text(player));
        let html = secretHtml(isImpostor, word, hint);
        resultItem.on('click', () => openReveal(player, html, resultItem));
        resultContainer.append(resultItem);
    });
    syncWordCounter();
    save();
    return true;
}

function remainingImpostors() {
    return match.impostors.filter(p => !match.eliminated.has(p)).length;
}

function showFirstPlayer() {
    let drawn = match;
    $('#firstSuspense').show();
    $('#firstPlayer').text(match.players[0]).hide();
    $('#firstStart').prop('disabled', true);
    showScreen('first');
    navigator.vibrate?.([80, 400, 80, 400, 80, 400, 80]);
    setTimeout(() => {
        if (match !== drawn || currentScreen !== 'first') {
            return;
        }
        $('#firstSuspense').hide();
        $('#firstPlayer').show();
        $('#firstStart').prop('disabled', false);
        navigator.vibrate?.(300);
    }, SUSPENSE_MS);
}

function startPlaying() {
    renderPlaying();
    showScreen('playing');
    startTimer();
}

function renderPlaying() {
    let count = remainingImpostors();
    $('#remaining').text(count === 1 ? 'Resta 1 impostor' : `Restam ${count} impostores`);
    let list = $('#voteList').empty();
    match.players.filter(p => !match.eliminated.has(p)).forEach(player => {
        $('<button type="button" class="btn btn-secondary btn-lg d-flex align-items-center justify-content-center gap-2">')
            .append(fillAvatar($('<span class="avatar" aria-hidden="true">'), player))
            .append($('<span class="text-break">').text(player))
            .on('click', () => confirmVote(player))
            .appendTo(list);
    });
    $('#timer').toggle(match.remainingMs !== null);
    syncTimer();
}

// o prazo é um instante absoluto: a contagem não atrasa com o app em segundo plano
function startTimer() {
    if (match.remainingMs === null) {
        return;
    }
    clearInterval(match.interval);
    match.deadline = Date.now() + match.remainingMs;
    match.interval = setInterval(tickTimer, 250);
    syncTimer();
}

function stopTimer() {
    if (!match?.interval) {
        return;
    }
    clearInterval(match.interval);
    match.interval = null;
    match.remainingMs = Math.max(0, match.deadline - Date.now());
}

function tickTimer() {
    match.remainingMs = Math.max(0, match.deadline - Date.now());
    syncTimer();
    if (match.remainingMs === 0) {
        navigator.vibrate?.([200, 100, 200]);
        hideModal();
        endGame("O tempo acabou.");
    }
}

function syncTimer() {
    if (match.remainingMs === null) {
        return;
    }
    let seconds = Math.ceil(match.remainingMs / 1000);
    $('#timer')
        .text(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)
        .toggleClass('text-danger', seconds <= 30);
}

function confirmVote(player) {
    let voted = match;
    showModal(`Eliminar <b>${$('<div>').text(player).html()}</b>?`, {
        okText: "Eliminar",
        danger: true,
        cancelText: "Cancelar",
        onOk: () => {
            hideModal();
            // o tempo pode ter acabado com o modal aberto
            if (match === voted && currentScreen === 'playing') {
                revealVerdict(player);
            }
        }
    });
}

// suspense e depois a revelação; o tempo fica parado enquanto isso
function revealVerdict(player) {
    stopTimer();
    match.eliminated.add(player);
    let isImpostor = match.impostors.includes(player);
    $('#verdictName').text(player);
    $('#verdictSuspense').show();
    $('#verdictResult').empty();
    $('#verdictContinue').prop('disabled', true);
    showScreen('verdict');
    navigator.vibrate?.([80, 400, 80, 400, 80, 400, 80]);
    setTimeout(() => {
        $('#verdictSuspense').hide();
        $('#verdictResult').html(isImpostor
            ? '<div class="fs-4">era</div><div class="verdict-role role-impostor">IMPOSTOR!</div>'
            : '<div class="fs-4">era</div><div class="verdict-role role-civil">CIVIL.</div>');
        $('#verdictContinue').prop('disabled', false);
        navigator.vibrate?.(300);
    }, SUSPENSE_MS);
}

function continueMatch() {
    if (remainingImpostors() === 0) {
        endGame(match.impostors.length === 1 ? "O impostor foi descoberto." : "Todos os impostores foram descobertos.");
        return;
    }
    // impostores em número igual ou maior que o de civis restantes
    let civils = match.players.filter(p => !match.eliminated.has(p) && !match.impostors.includes(p)).length;
    if (remainingImpostors() >= civils) {
        endGame("Os civis já não são maioria.");
        return;
    }
    renderPlaying();
    showScreen('playing');
    startTimer();
}

function endGame(reason) {
    stopTimer();
    let civilsWin = remainingImpostors() === 0;
    $('#endTitle').text(civilsWin ? 'Os civis venceram!' : match.impostors.length === 1 ? 'O impostor venceu!' : 'Os impostores venceram!');
    $('#endReason').text(reason);
    $('#endImpostorsLabel').text(match.impostors.length === 1 ? 'O impostor era' : 'Os impostores eram');
    $('#endImpostors').text(match.impostors.join(', '));
    $('#endWord').text(match.word);
    showScreen('end');
}

function draw(items) {
    let index = Math.floor(Math.random() * items.length);
    return items.splice(index, 1)[0];
}

function drawMany(items, count) {
    let draws = [];
    for (let i = 0; i < count; i++) {
        draws.push(draw(items));
    }
    return draws;
}

// Com onOk, vira modal de confirmação: ganha o botão de cancelar e o botão principal executa a ação
function showModal(html, { okText = "OK", cancelText, onOk, danger = false } = {}) {
    $('.modal-body').html(html);
    $('#modalCancel').text(cancelText).toggle(Boolean(onOk));
    $('#modalOk').toggleClass('btn-danger', danger).toggleClass('btn-primary', !danger).text(okText).off('click').on('click', function () {
        if (onOk) {
            onOk(this);
        } else {
            hideModal();
        }
    });
    $('.modal').modal('show');
}

function hideModal() {
    $('.modal').modal('hide');
}
