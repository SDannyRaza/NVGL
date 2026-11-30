/* Keep only the latest chart update and render it when the figure is in view. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SPPMultiRuntime = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  function createChartQueue(options = {}) {
    const root = options.root || window;
    const doc = options.document || root.document;
    const margin = options.margin ?? 160;
    const states = new Map();
    let frame = 0, destroyed = false;
    const observer = typeof root.IntersectionObserver === 'function'
      ? new root.IntersectionObserver(schedule, {rootMargin: margin + 'px 0px'})
      : null;

    function visible(node) {
      if (doc.hidden || node.isConnected === false || !node.getClientRects().length) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom >= -margin &&
        rect.top <= root.innerHeight + margin && rect.right >= 0 && rect.left <= root.innerWidth;
    }
    function schedule() {
      if (!destroyed && !frame) frame = root.requestAnimationFrame(paint);
    }
    function paint() {
      frame = 0;
      if (destroyed || doc.hidden) return;
      for (const [id, state] of states) {
        if (!state.node.isConnected && state.node.isConnected !== undefined) {
          observer?.unobserve(state.node);
          if (!state.active) states.delete(id);
          continue;
        }
        if (!state.pending || state.active || !visible(state.node)) continue;
        const render = state.pending;
        state.pending = null;
        state.active = true;
        let result;
        try { result = render(); }
        catch (error) { finish(error); continue; }
        Promise.resolve(result).then(() => finish(), error => finish(error));
        function finish(error) {
          state.active = false;
          if (error) {
            if (typeof options.onError === 'function') options.onError(error, id);
          } else state.rendered++;
          if (!destroyed && state.pending) schedule();
        }
      }
    }
    function set(id, render) {
      if (destroyed) return;
      const node = doc.getElementById(id);
      if (!node) return;
      let state = states.get(id);
      if (!state || state.node !== node) {
        if (state) observer?.unobserve(state.node);
        state = {node, pending: null, active: false, rendered: 0};
        states.set(id, state);
        observer?.observe(node);
      }
      state.pending = render;
      schedule();
    }
    function clear() {
      for (const state of states.values()) state.pending = null;
      if (frame) root.cancelAnimationFrame(frame);
      frame = 0;
    }
    function destroy() {
      clear();
      destroyed = true;
      observer?.disconnect();
      root.removeEventListener('resize', schedule);
      if (!observer) root.removeEventListener('scroll', schedule);
      doc.removeEventListener('visibilitychange', schedule);
      states.clear();
    }
    root.addEventListener('resize', schedule, {passive: true});
    if (!observer) root.addEventListener('scroll', schedule, {passive: true});
    doc.addEventListener('visibilitychange', schedule);
    return {set, flush: schedule, clear, destroy,
      stats: () => ({queued: [...states.values()].filter(s => s.pending).length,
        rendering: [...states.values()].filter(s => s.active).length,
        rendered: [...states.values()].reduce((sum, s) => sum + s.rendered, 0)})};
  }
  return {createChartQueue};
});
