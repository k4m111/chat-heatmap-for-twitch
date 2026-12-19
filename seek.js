// Chat Heatmap for Twitch: ページ側で動く小さな部品。
// content/seekbar.js から 'tw-heatmap-seek' を受け取り、Twitch のプレイヤーの seekTo で再生位置を動かす。
// プレイヤーは React の中から getPosition・seekTo・getDuration を持つものを探す。
(() => {
  let cached = null, cachedRoot = null;
  function findPlayer() {
    if (cached) { try { cached.getPosition(); if (cachedRoot && cachedRoot.isConnected) return cached; } catch {} cached = null; }
    const root = document.querySelector('.video-player'); if (!root) return null;
    const k = Object.keys(root).find((x) => x.startsWith('__reactFiber')); if (!k) return null;
    const seen = new Set(); const q = [root[k]]; let n = 0;
    while (q.length && n < 4000) {
      const f = q.shift(); n++; if (!f || seen.has(f)) continue; seen.add(f);
      const mp = f.memoizedProps;
      for (const c of [f.stateNode, mp && mp.mediaPlayerInstance, mp && mp.player]) {
        if (c && typeof c.getPosition === 'function' && typeof c.seekTo === 'function' && typeof c.getDuration === 'function') { cached = c; cachedRoot = root; return c; }
      }
      q.push(f.return, f.child, f.sibling);
    }
    return null;
  }
  window.addEventListener('tw-heatmap-seek', (ev) => {
    let ok = false;
    try { const d = JSON.parse(ev.detail); const p = findPlayer(); if (p && d && typeof d.t === 'number' && isFinite(d.t)) { p.seekTo(Math.max(0, d.t)); ok = true; } } catch {}
    if (!ok) try { window.dispatchEvent(new Event('tw-heatmap-seek-fail')); } catch {} // 開発用のログに使う
  });
})();
