// Cartão .reveal-card: o segredo só aparece enquanto pressionado (ou com espaço/enter).
// show e hide recebem o cartão (objeto jQuery)
function bindHoldToReveal(cards, show, hide) {
    cards
        .on('pointerdown', function (event) {
            event.preventDefault();
            show($(this));
        })
        .on('pointerup pointercancel pointerleave keyup blur', function () {
            hide($(this));
        })
        .on('contextmenu', event => event.preventDefault())
        .on('keydown', function (event) {
            if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault();
                show($(this));
            }
        });
    // se o app sair de foco, o segredo não pode ficar na tela
    $(document).on('visibilitychange', () => cards.each((_, card) => hide($(card))));
}
