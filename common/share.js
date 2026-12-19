// Compartilhamento por link e QR code, para qualquer jogo.
// Requer common/qrcode.js (qrcode-generator, MIT) carregado antes, só para qrSvg.
//
// O link leva um payload (qualquer valor serializável em JSON) no fragmento da URL: <página>#r=<token>.
// O fragmento não vai ao servidor. O token é <sal aleatório><JSON ofuscado>, em base64url.
// Ofuscação, não criptografia: só impede de ler o conteúdo a olho nu na URL.
const Share = (() => {
    const TOKEN_KEY = 'r';
    const SALT_BYTES = 6;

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

    function encode(payload) {
        let salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
        let body = xorBytes(new TextEncoder().encode(JSON.stringify(payload)), salt);
        return toBase64Url(new Uint8Array([...salt, ...body]));
    }

    // O token é dado não confiável: lança erro se estiver malformado.
    // `id` identifica o link (é o sal); o formato do payload deve ser validado por quem chama.
    function decode(token) {
        let bytes = fromBase64Url(token);
        let salt = bytes.slice(0, SALT_BYTES);
        let json = new TextDecoder('utf-8', { fatal: true }).decode(xorBytes(bytes.slice(SALT_BYTES), salt));
        return { id: toBase64Url(salt), payload: JSON.parse(json) };
    }

    // Link para a página atual, com o payload no fragmento
    function buildUrl(payload) {
        return `${location.href.replace(/[?#].*$/, '')}#${TOKEN_KEY}=${encode(payload)}`;
    }

    // Se a página foi aberta por um link, tira o token da URL (os dados passam a existir só na memória)
    // e devolve { id, payload }. Devolve null se não há link; lança erro se o token for inválido.
    function takeFromUrl() {
        let token = new URLSearchParams(location.hash.slice(1)).get(TOKEN_KEY);
        if (token === null) {
            return null;
        }
        history.replaceState(history.state, '', location.pathname + location.search);
        return decode(token);
    }

    // QR code em SVG (fundo branco e margem inclusos, escala com o contêiner). Lança erro se o texto não couber.
    function qrSvg(text, { label = 'QR code' } = {}) {
        let qr = qrcode(0, 'L');
        qr.addData(text, 'Byte');
        qr.make();
        return qr.createSvgTag({ cellSize: 1, margin: 4, scalable: true, alt: label });
    }

    return { encode, decode, buildUrl, takeFromUrl, qrSvg };
})();
