// no <head> para não piscar o tema claro; escuro salvo preferência explícita por claro
(function () {
    var light = window.matchMedia('(prefers-color-scheme: light)');
    function apply() {
        document.documentElement.setAttribute('data-bs-theme', light.matches ? 'light' : 'dark');
        // mesmas cores de --bs-body-bg em common/style.css
        document.querySelector('meta[name="theme-color"]').content = light.matches ? '#faf8f5' : '#14121c';
    }
    apply();
    light.addEventListener('change', apply);
})();
