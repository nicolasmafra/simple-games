// Interface do jogo. O estado e as regras ficam em host.js (ver HOST.md): aqui só há telas, eventos e animações.
let host;
const SUSPENSE_MS = 3000;
const DRAWN_MS = 1400;
// mensagens dos erros de host.startMatch
const START_ERRORS = {
    NOT_ENOUGH_PLAYERS: "Adicione mais jogadores",
    TOO_MANY_IMPOSTORS: "Deve haver menos impostores que civis",
    PACKS_LOAD_FAILED: "Não foi possível carregar as palavras. Verifique a conexão.",
    NO_WORDS: "Antes adicione alguma palavra ou marque um pacote",
};
// dados do link de revelação aberto; só existem na memória e somem depois da leitura
let linkData = null;
// a página foi aberta por um link: não há "início" a que voltar
let openedFromLink = false;
const LINK_VERSION = 1;
const LINK_READ_LIMIT = 50;

function start() {
    host = new Host();
    $('#screen_players').on("submit", addPlayer);
    $('#screen_words').on("submit", addWord);
    syncPlayerList();
    syncWordCounter();
    renderPackList();
    loadSelectedPacks();
    $('#useCustomWords').on('change', function () {
        host.setUseCustomWords(this.checked);
        syncCustomWords();
    });
    syncCustomWords();
    $('#timerEnabled').on('change', function () {
        host.setTimerEnabled(this.checked);
        syncTimerSettings();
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
    $('#wordsSummary').text(`${plural(host.getWordPackages().length, 'pacote', 'pacotes')} · ${plural(host.countWords(), 'palavra', 'palavras')}`);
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
    let enabled = host.isTimerEnabled();
    let minutes = host.getMatchDuration();
    $('#timerEnabled').prop('checked', enabled);
    $('#timerSettings').toggle(enabled);
    $('#timerMinutes').val(minutes);
    $('#timerMinus').prop('disabled', minutes <= 1);
    $('#timerPlus').prop('disabled', minutes >= Host.MAX_MATCH_MINUTES);
}

function stepTimer(delta) {
    host.setMatchDuration(host.getMatchDuration() + delta);
    syncTimerSettings();
}

// o máximo só limita o "+": um valor salvo maior não é alterado sozinho, mas bloqueia o sorteio
function syncStepper() {
    let count = host.getImpostorCount();
    $('[name="impostorCount"]').val(count);
    $('#impostorMinus').prop('disabled', count <= 1);
    $('#impostorPlus').prop('disabled', host.tooManyImpostors(count + 1));

    let fewPlayers = host.getPlayers().length < Host.MIN_PLAYERS;
    $('#playersNext').prop('disabled', fewPlayers).html(fewPlayers ? 'Poucos jogadores' : 'Avançar &rarr;');
    let blocked = host.tooManyImpostors(count);
    $('#drawButton').prop('disabled', blocked).text(blocked ? 'Muitos impostores' : 'Sortear');
}

function stepImpostors(delta) {
    host.setImpostorCount(Math.max(1, host.getImpostorCount() + delta));
    syncStepper();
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
    if (!host.addPlayer(newPlayer)) {
        return;
    }

    syncPlayerList();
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
    host.removePlayer($(dom).data('player'));
    syncPlayerList();
}

function addWord(event) {
    event.preventDefault();

    let wordElement = $('[name="newWord"]');
    let hintElement = $('[name="newHint"]');
    if (!host.addCustomWord(wordElement.val(), hintElement.val())) {
        // o botão é fixo: o foco leva até o campo que falta, mesmo fora da tela
        (wordElement.val().trim() ? hintElement : wordElement).trigger('focus');
        return;
    }
    wordElement.val('').trigger('focus');
    hintElement.val('');
    syncWordCounter();
}

// Carrega o que falta dos pacotes marcados; devolve false se algum falhar
async function loadSelectedPacks() {
    try {
        await host.loadWordPackages();
        syncSummaries();
        return true;
    } catch (error) {
        console.error(error);
        showModal("Não foi possível carregar as palavras. Verifique a conexão.");
        return false;
    }
}

function setSelectedPacks(ids) {
    host.setWordPackages(ids);
    Object.keys(Host.PACKS).forEach(id => $(`#pack_${id}`).prop('checked', ids.includes(id)));
    syncToggleAll();
    loadSelectedPacks();
}

function allPacksSelected() {
    return host.getWordPackages().length === Object.keys(Host.PACKS).length;
}

function syncToggleAll() {
    $('#toggleAllPacks').text(allPacksSelected() ? 'Desmarcar todos' : 'Marcar todos');
}

function toggleAllPacks() {
    setSelectedPacks(allPacksSelected() ? [] : Object.keys(Host.PACKS));
}

// contagem de palavras de cada pacote; se o pacote não carregar, fica em branco
function syncPackCounts() {
    Object.keys(Host.PACKS).forEach(async id => {
        try {
            await host.loadWordPackage(id);
        } catch (error) {
            console.error(error);
            return;
        }
        $(`#count_${id}`).text(plural(host.getPackWordCount(id), 'palavra', 'palavras'));
        syncSummaries();
    });
}

function renderPackList() {
    Object.entries(Host.PACKS).forEach(([id, name]) => {
        let checkbox = $('<input type="checkbox" role="switch" class="form-check-input m-0">')
            .attr('id', `pack_${id}`)
            .prop('checked', host.getWordPackages().includes(id))
            .on('change', function () {
                let others = host.getWordPackages().filter(p => p !== id);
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
    $('#useCustomWords').prop('checked', host.getUseCustomWords());
    $('#customWords, #addWordBar').toggle(host.getUseCustomWords());
}

function syncWordCounter() {
    $("#wordCounter").text(host.getCustomWordCount());
}

function syncPlayerList() {
    let players = host.getPlayers();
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
        host.markSeen(closed.player);
    }
    syncStartBar();
    showScreen('match');
}

function syncStartBar() {
    $('#startBar').toggle(host.isReadyToStart());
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

// Codificação, decodificação e QR code ficam em ../common/share.js

function buildLink() {
    let { roster, word, hint, impostors } = host.getShareData();
    // impostores por posição na lista, não por nome
    return Share.buildUrl([LINK_VERSION, roster, word, hint, impostors.map(p => roster.indexOf(p))]);
}

// A URL é dado não confiável: valida tudo e lança erro se algo estiver fora do formato
function parseLink({ id, payload }) {
    let [version, players, word, hint, impostors] = payload;
    let valid = version === LINK_VERSION
        && Array.isArray(players) && players.length > 0 && players.every(p => typeof p === 'string')
        && typeof word === 'string' && typeof hint === 'string'
        && Array.isArray(impostors) && impostors.every(i => Number.isInteger(i) && i >= 0 && i < players.length);
    if (!valid) {
        throw new Error('Link fora do formato');
    }
    return { id, players, word, hint, impostors };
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
    let data;
    try {
        // tira os dados da URL: a partir daqui só existem na memória desta página
        let shared = Share.takeFromUrl();
        if (shared === null) {
            return;
        }
        data = parseLink(shared);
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

// Compartilhar: mostra o QR code do link e oferece gerar o link para enviar.
// O QR code e o botão usam o mesmo link, gerado aqui.
function openShare() {
    let url = buildLink();
    let body;
    try {
        body = `<div class="qr-box mx-auto mb-3">${Share.qrSvg(url, { label: 'QR code com o link da partida' })}</div>`
            + `<p class="mb-0">Cada jogador aponta a câmera do celular para o QR code e toca no próprio nome.</p>`;
        linkShared();
    } catch (error) {
        console.error(error);
        body = `<p class="mb-0">A partida é grande demais para um QR code. Gere o link e envie aos jogadores.</p>`;
    }
    showModal(body, { okText: "Gerar link", cancelText: "Fechar", onOk: () => shareLink(url) });
}

async function shareLink(url) {
    if (navigator.share) {
        try {
            await navigator.share({ title: 'Impostor', text: 'Abra, toque no seu nome e leia em segredo. Só dá para ler uma vez.', url });
            hideModal();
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
    host.markLinkShared();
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
    let drawn = host.getMatchId();
    showScreen('drawn');
    setTimeout(() => {
        if (host.getMatchId() === drawn && currentScreen === 'drawn') {
            showScreen('match');
        }
    }, DRAWN_MS);
}

// Sorteia a partida e monta os cartões; devolve false se não for possível
async function drawMatch() {
    let resultContainer = $("#result");
    resultContainer.empty();
    $('#startBar').hide();

    try {
        await host.startMatch(onMatchEvent);
    } catch (error) {
        if (!(error instanceof HostError) || !START_ERRORS[error.code]) {
            throw error;
        }
        if (error.code === 'PACKS_LOAD_FAILED') {
            console.error(error);
        }
        showModal(START_ERRORS[error.code]);
        return false;
    }

    // cartões na ordem original, para não revelar quem começa
    host.getMatchRoster().forEach(player => {
        let resultItem = $('<button type="button" class="btn btn-secondary btn-lg d-flex align-items-center justify-content-center gap-2">')
            .append(fillAvatar($('<span class="avatar" aria-hidden="true">'), player))
            .append($('<span class="content text-break">').text(player));
        resultItem.on('click', () => openReveal(player, localSecretHtml(player), resultItem));
        resultContainer.append(resultItem);
    });
    syncWordCounter();
    return true;
}

// Cartão deste aparelho: o Host só diz ao jogador o que ele pode saber
function localSecretHtml(player) {
    let { role, word, hint } = host.checkWord(player);
    return secretHtml(role === 'impostor', word, hint);
}

// eventos da partida, vindos do Host
function onMatchEvent(event) {
    if (event.type === 'timerEnd' && event.matchId === host.getMatchId()) {
        navigator.vibrate?.([200, 100, 200]);
        hideModal();
        endGame();
    }
}

function showFirstPlayer() {
    let drawn = host.getMatchId();
    $('#firstSuspense').show();
    $('#firstPlayer').text(host.getMatchPlayerOrder()[0]).hide();
    $('#firstStart').prop('disabled', true);
    showScreen('first');
    navigator.vibrate?.([80, 400, 80, 400, 80, 400, 80]);
    setTimeout(() => {
        if (host.getMatchId() !== drawn || currentScreen !== 'first') {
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
    let count = host.getRemainingImpostors();
    $('#remaining').text(count === 1 ? 'Resta 1 impostor' : `Restam ${count} impostores`);
    let list = $('#voteList').empty();
    host.getMatchPlayerOrder({ onlyActive: true }).forEach(player => {
        $('<button type="button" class="btn btn-secondary btn-lg d-flex align-items-center justify-content-center gap-2">')
            .append(fillAvatar($('<span class="avatar" aria-hidden="true">'), player))
            .append($('<span class="text-break">').text(player))
            .on('click', () => confirmVote(player))
            .appendTo(list);
    });
    $('#timer').toggle(host.getRemainingMs() !== null);
    syncTimer();
}

// a contagem regressiva é do Host; aqui só se atualiza o relógio da tela
let timerDisplay = null;

function startTimer() {
    if (host.getRemainingMs() === null) {
        return;
    }
    host.startMatchTimer();
    clearInterval(timerDisplay);
    timerDisplay = setInterval(syncTimer, 250);
    syncTimer();
}

function stopTimer() {
    host.stopMatchTimer();
    clearInterval(timerDisplay);
    timerDisplay = null;
}

function syncTimer() {
    let remaining = host.getRemainingMs();
    if (remaining === null) {
        return;
    }
    let seconds = Math.ceil(remaining / 1000);
    $('#timer')
        .text(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)
        .toggleClass('text-danger', seconds <= 30);
}

function confirmVote(player) {
    let voted = host.getMatchId();
    showModal(`Eliminar <b>${$('<div>').text(player).html()}</b>?`, {
        okText: "Eliminar",
        danger: true,
        cancelText: "Cancelar",
        onOk: () => {
            hideModal();
            // o tempo pode ter acabado com o modal aberto
            if (host.getMatchId() === voted && currentScreen === 'playing') {
                revealVerdict(player);
            }
        }
    });
}

// suspense e depois a revelação; o tempo fica parado enquanto isso
function revealVerdict(player) {
    let isImpostor = host.eliminatePlayer(player) === 'impostor';
    stopTimer();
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
    if (host.getMatchStatus().over) {
        endGame();
        return;
    }
    renderPlaying();
    showScreen('playing');
    startTimer();
}

function endReasonText(reason, single) {
    return {
        timeUp: "O tempo acabou.",
        impostorsFound: single ? "O impostor foi descoberto." : "Todos os impostores foram descobertos.",
        civilsNotMajority: "Os civis já não são maioria.",
    }[reason];
}

function endGame() {
    stopTimer();
    let result = host.getMatchResult();
    let single = result.impostors.length === 1;
    $('#endTitle').text(result.winner === 'civils' ? 'Os civis venceram!' : single ? 'O impostor venceu!' : 'Os impostores venceram!');
    $('#endReason').text(endReasonText(result.reason, single));
    $('#endImpostorsLabel').text(single ? 'O impostor era' : 'Os impostores eram');
    $('#endImpostors').text(result.impostors.join(', '));
    $('#endWord').text(result.word);
    showScreen('end');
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
