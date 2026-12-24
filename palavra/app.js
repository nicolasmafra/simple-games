// Sorteia uma palavra e a dica; cada uma tem o próprio cartão, visível só enquanto pressionado.
// Sorteio e palavras já usadas ficam no Host (../impostor/host.js).
const host = new Host();
let secrets = null;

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
        secrets = await host.drawWord();
        $('#draw').text('Sortear outra');
        showModal('Palavra sorteada!');
    } catch (error) {
        console.error(error);
        showModal('Não foi possível carregar as palavras. Verifique a conexão.');
    }
    // sem sorteio não há cartões
    $('.reveal-card').toggleClass('d-none', !secrets);
    $('#draw').prop('disabled', false);
}

$('.reveal-card')
    .on('pointerdown', function (event) {
        event.preventDefault();
        navigator.vibrate?.(10);
        showSecret($(this));
    })
    .on('pointerup pointercancel pointerleave keyup blur', function () {
        hideSecret($(this));
    })
    .on('contextmenu', event => event.preventDefault())
    .on('keydown', function (event) {
        if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            showSecret($(this));
        }
    });
// se o app sair de foco, o segredo não pode ficar na tela
$(document).on('visibilitychange', hideAll);
$('#draw').on('click', draw);
// o preview (raw.githack) não serve index.html a partir do diretório
if (location.pathname.endsWith('index.html')) {
    $('#back').attr('href', '../index.html');
}
