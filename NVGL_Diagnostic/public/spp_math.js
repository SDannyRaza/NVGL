/* Multi-constellation SPP typesets LaTeX locally when a lesson first opens. */
(function (root) {
  'use strict';
  let loading;

  function ready() {
    if (root.katex?.renderToString) return Promise.resolve(true);
    if (loading) return loading;
    const script = root.document.createElement('script');
    const source = root.document.getElementById('spp-math-source');
    script.src = source?.dataset.src || '/vendor/katex-0.16.47.min.js';
    script.async = true;
    loading = new Promise(resolve => {
      const finish = () => {
        const available = typeof root.katex?.renderToString === 'function';
        if (!available) {
          script.remove();
          loading = undefined;
        }
        resolve(available);
      };
      script.onload = finish;
      script.onerror = finish;
    });
    root.document.head.append(script);
    return loading;
  }

  function render(tex, displayMode = true) {
    const source = String(tex);
    if (root.katex?.renderToString) {
      try {
        return root.katex.renderToString(source, {
          displayMode, output: 'mathml', throwOnError: true, trust: false,
          strict: 'error', maxExpand: 1000
        });
      } catch {
        // Preserve the authored expression if a browser asset or expression fails.
      }
    }
    const escaped = source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return '<code class="spp-tex-source">' + escaped + '</code>';
  }

  const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function terms(entries = []) {
    if (!entries.length) return '';
    return `<section class="mc-equation-terms" aria-label="Equation symbols and meanings"><h4>Meaning of each term</h4><dl>${entries.map(({symbol,meaning}) => `<div><dt>${render(symbol,false)}</dt><dd>${escape(meaning)}</dd></div>`).join('')}</dl></section>`;
  }
  root.SPPMath = {ready, render, terms};
})(window);
