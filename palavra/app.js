// Sorteia uma palavra e a dica; cada uma tem o próprio cartão, visível só enquanto pressionado.
// Sorteio, pacotes e palavras já usadas ficam no WordBank (../common/words.js).
const bank = new WordBank();
let secrets = null;
const LOAD_ERROR = 'Não foi possível carregar as palavras. Verifique a conexão.';

function showSecret(card) {
    if (!secrets) {
        return;
    }
    let text = secrets[card.data('secret')];
    // o CSS dimensiona a fonte pelo maior trecho sem quebra
    let length = Math.max(...text.split(/[\s-]+/).map(part => part.length));
    card.find('.prompt').hide();
    card.find('.reveal-secret')
        .empty()
        .append($('<div class="secret-word">').css('--len', length).text(text))
        .show();
    card.addClass('revealed');
}

function hideSecret(card) {
    card.removeClass('revealed');
    card.find('.reveal-secret').hide().empty();
    card.find('.prompt').show();
}

function hideAll() {
    $('.reveal-card').each((_, card) => hideSecret($(card)));
}

function showModal(text) {
    $('#modalText').text(text);
    bootstrap.Modal.getOrCreateInstance('#modal').show();
}

async function draw() {
    hideAll();
    secrets = null;
    $('#draw').prop('disabled', true);
    try {
        secrets = await bank.drawWord();
        $('#draw').text('Sortear outra');
        showModal('Palavra sorteada!');
    } catch (error) {
        console.error(error);
        showModal(error.code === 'NO_WORDS' ? 'Antes marque um pacote' : LOAD_ERROR);
    }
    // sem sorteio não há cartões
    $('.reveal-card').toggleClass('d-none', !secrets);
    $('#draw').prop('disabled', false);
}

bindHoldToReveal($('.reveal-card'), card => {
    navigator.vibrate?.(10);
    showSecret(card);
}, hideSecret);

const packList = new PackList(bank, {
    onChange: () => $('#wordsSummary').text(packList.summary()),
    onError: () => showModal(LOAD_ERROR),
});

function showScreen(name) {
    $('.screen').hide();
    $('#screen_' + name).show();
    window.scrollTo(0, 0);
}

// a tela de pacotes ocupa uma entrada no histórico, para o "voltar" do aparelho fechá-la
$('#openWords').on('click', () => {
    history.pushState({ screen: 'words' }, '');
    showScreen('words');
    packList.syncCounts();
});
$('#closeWords').on('click', () => history.back());
window.addEventListener('popstate', event => showScreen(event.state?.screen ?? 'draw'));
// após um reload, o histórico pode ter sobrado na tela de pacotes
if (history.state?.screen) {
    history.back();
}
$('#draw').on('click', draw);
// o preview (raw.githack) não serve index.html a partir do diretório
if (location.pathname.endsWith('index.html')) {
    $('#back').attr('href', '../index.html');
}
