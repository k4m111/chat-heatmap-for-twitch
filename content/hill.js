// Chat Heatmap for Twitch: シークバーの上に埋め込む山 (拡大・縮小・高さの変更・時刻の目盛り)。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

// ---- 山 (0.13.0 の拡大表示から。0.15.0 でシークバーのすぐ上に埋め込み、0.21.0 で大きな枠をなくした) ----
const ZOOM_ID = 'tw-chat-heatmap-zoom', ZOOM_MIN = 300;
// 0.21.0: 大きな枠 (Z・虫めがね) はなくし、埋め込みの山だけにした。山の高さは上端のドラッグで変わる (通常と全画面で別々に覚える)。
// 既定は最小 (36px)。HILL_RICH 以上にすると、大きな枠と同じもの (下の時刻・上端の毎分・見出し・操作の案内) も出す
const HILL_MIN = 36, HILL_MAX = 200, HILL_RICH = 84;
const hillMax = () => { const pl = document.querySelector('.video-player'); return Math.max(HILL_MIN, Math.min(HILL_MAX, pl && pl.clientHeight ? Math.round(pl.clientHeight * 0.5) : HILL_MAX)); };
const zh = () => Math.max(HILL_MIN, Math.min(hillMax(), Math.round(Number((S.hillH || {})[geomKey()]) || HILL_MIN)));
const zRich = () => zh() >= HILL_RICH;
// 0.20.0: 「毎分」は、どこに出る数字も 1 分間に書かれた実数にそろえる。
// 30 秒ごとの件数 (詳細生成) がある所は、その時刻を中心にした 1 分間 (前後 30 秒ずつ)。ない所は区間の値 (1 分ごとの区間なら実数、3 分ごとなら平均なので「約」)
function slotCount(d, k) { const B = d.binSec, i = Math.floor((k * FINE) / B), f = d.fine && d.fine[i]; if (!f) return null; const j = k - (i * B) / FINE; return j >= 0 && j < f.length ? f[j] : null; }
function minuteAt(d, t) {
  const B = d.binSec, i = Math.floor(t / B); if (i < 0 || i >= d.dens.length) return null;
  if (d.fine && d.fine[i]) {
    const L = d.length || d.dens.length * B, a = Math.max(0, Math.min(t - 30, L - 60)), b = a + 60;
    let n = 0, ok = true;
    for (let k = Math.floor(a / FINE); k * FINE < b; k++) {
      const s0 = k * FINE, s1 = Math.min(s0 + FINE, L); if (s1 <= s0) break;
      const ov = Math.min(b, s1) - Math.max(a, s0); if (ov <= 0) continue;
      let c = slotCount(d, k); const w = s1 - s0;
      if (c == null) { ok = false; const v = d.dens[Math.floor(s0 / B)]; c = v == null ? 0 : v * w; }
      n += (c * ov) / w;
    }
    return { n: Math.round(n), exact: ok, fine: true };
  }
  const v = d.dens[i]; if (v == null) return null;
  return { n: Math.round(v * 60), exact: !!(d.exact && d.exact[i] >= 0) && B <= 60, fine: false };
}
// その区間の中で、いちばん多かった 1 分間 (30 秒ずつずらして数える)
function bestMinute(d, k) {
  const B = d.binSec; let best = null;
  for (let t = k * B; t <= (k + 1) * B; t += FINE) { const r = minuteAt(d, Math.min(t === (k + 1) * B ? t - 0.001 : t, (d.length || Infinity) - 0.001)); if (r && r.fine && (!best || r.n > best.n)) best = { n: r.n, t, exact: r.exact }; } // 区間の終わりの境目も、この区間の細かい件数で数える
  return best;
}
// 0.20.0: 近い盛り上がりにまとめられた場所なら「→ 盛り上がり N 位の一部」
function partOf(d, t, n) {
  const ps = peaksOf(d); if (!ps.length || n == null) return '';
  const sep = Math.min(900, Math.max(180, d.length / 40)), low = Math.min(...ps.map((p) => p.rate));
  if (n < low) return '';
  let best = null; for (const p of ps) { const g = Math.abs(t - (p.best != null ? p.best : p.t)); if (g < sep && (!best || g < best.g)) best = { p, g }; }
  return best ? tr('partOf', best.p.rank) : '';
}
// その時刻の 1 秒あたりの件数。詳細生成で残した 30 秒ごとの件数があればそれ、なければ区間の値
function slotRate(d, t) {
  const B = d.binSec, i = Math.floor(t / B); if (i < 0 || i >= d.dens.length) return null;
  const f = d.fine && d.fine[i];
  if (f) { const k = Math.floor((t - i * B) / FINE); if (k >= 0 && k < f.length) { const w = Math.min(FINE, Math.min((i + 1) * B, d.length) - (i * B + k * FINE)); return { v: f[k] / Math.max(1, w), fine: true, exact: true }; } }
  const v = d.dens[i]; return v == null ? null : { v, fine: false, exact: !!(d.exact && d.exact[i] >= 0) };
}
function zoomDur() { const v = document.querySelector('.video-player video') || document.querySelector('video'); return (S.dur > 0 ? S.dur : v && v.duration) || (S.data && S.data.length) || 0; }
function clampZoom(z) { const dur = zoomDur(); z.span = Math.max(Math.min(ZOOM_MIN, dur), Math.min(z.span || dur, dur)); z.center = Math.max(z.span / 2, Math.min(dur - z.span / 2, z.center)); return z; }
function openZoom(center) {
  const d = S.data; if (!d) return;
  const v = document.querySelector('.video-player video') || document.querySelector('video');
  if (center == null) center = S.hoverX != null && S.seekEl ? (S.hoverX / S.seekEl.getBoundingClientRect().width) * zoomDur() : (v ? v.currentTime : 0);
  S.zoom = clampZoom({ center, span: S.zoomSpan || zoomDur() }); // 0.14.0: 初めは全体表示
  const p = document.getElementById(ZOOM_ID) || buildZoom(); if (!p) return;
  placeZoom(p); drawZoom(p);
  log(`zoom open at ${fmt(center)}, ${Math.round(S.zoom.span / 60)} min`);
}
function buildZoom() {
  const sk0 = S.seekEl || document.querySelector('[data-a-target="player-seekbar"]');
  const host = sk0 && sk0.parentElement; if (!host) return null; // 0.16.0
  const p = document.createElement('div'); p.id = ZOOM_ID;
  p.dataset.mode = 'dock';
  p.style.cssText = 'position:absolute;z-index:10;pointer-events:auto;box-sizing:border-box;padding:0;background:rgba(0,0,0,.22);border-radius:4px;transition:background .15s;color:#efeff1;font:12px/1.3 sans-serif;user-select:none';
  p.innerHTML = `<div class="zrs" style="position:absolute;left:0;right:0;top:-3px;height:7px;cursor:ns-resize;z-index:1;touch-action:none"></div>`
    + `<div class="zh" style="display:flex;align-items:center;gap:10px;white-space:nowrap;position:absolute;right:0;top:0;z-index:2;background:rgba(0,0,0,.7);border-radius:4px;padding:1px 6px;font-size:11px"><span class="zt" style="font-weight:600"></span><span class="zr" style="color:#adadb8;font-variant-numeric:tabular-nums"></span><span class="zc" style="color:#8a8a95;font-size:11px;overflow:hidden;text-overflow:ellipsis"></span><span class="zq" style="flex:none;cursor:help;color:#adadb8;font-size:11px;border:1px solid #3a3a40;border-radius:50%;width:14px;height:14px;line-height:14px;text-align:center">?</span><span class="zall" role="button" style="flex:none;cursor:pointer;color:#adadb8;font-size:11px;border:1px solid #3a3a40;border-radius:3px;padding:0 6px"></span><span class="zx" role="button" style="flex:none;cursor:pointer;color:#adadb8;font-size:16px;line-height:1;padding:0 2px">×</span></div>`
    + `<div class="zg" style="position:relative;height:${zh()}px;cursor:crosshair;touch-action:none"><svg width="100%" height="${zh()}" style="display:block;overflow:visible">`
    + `<g class="zrise"></g><rect class="zhl" y="0" height="${zh()}" fill="rgba(255,210,77,.2)" style="display:none"/><path class="za"/><path class="zl" fill="none" stroke-width="1.5"/><g class="zax"></g><g class="zcl"></g><g class="zmk"></g>`
    + `<line class="zcur" y1="0" y2="${zh()}" stroke="#fff" stroke-width="1.5" style="display:none"/><line class="zhv" y1="0" y2="${zh()}" stroke="rgba(255,255,255,.55)" stroke-dasharray="3 3" style="display:none"/><circle class="zdot" r="3.5" fill="#fff" stroke="rgba(0,0,0,.55)" stroke-width="1" style="display:none;pointer-events:none"/></svg>`
    + `<span class="zy" style="position:absolute;left:2px;top:0;color:#8a8a95;font-size:10px;pointer-events:none"></span>`
    + `<div class="zpv" style="position:absolute;bottom:calc(100% + 26px);display:none;pointer-events:none;border:2px solid #fff;border-radius:4px;background:#000 no-repeat;box-shadow:0 2px 10px rgba(0,0,0,.6)"><span class="zpt" style="position:absolute;left:0;right:0;bottom:-20px;text-align:center;font-size:12px;color:#fff;text-shadow:0 0 3px #000"></span></div>`
    + `<span class="zlb" style="position:absolute;top:-2px;display:none;background:rgba(0,0,0,.8);padding:1px 5px;border-radius:3px;white-space:nowrap;font-size:11px;pointer-events:none;font-variant-numeric:tabular-nums"></span></div>`
    + `<div class="tip" style="position:absolute;bottom:calc(100% + 24px);display:none;z-index:3;font:12px/1.4 sans-serif;color:#fff;background:rgba(0,0,0,.85);padding:4px 8px;border-radius:4px;white-space:nowrap;pointer-events:none"></div>`
    + `<div class="zk" style="display:none;margin-top:1px;color:#8a8a95;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>`; // 0.13.0: 操作の案内は下の行に
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu']) p.addEventListener(t, (e) => e.stopPropagation());
  p.querySelector('.zx').style.display = 'none'; // 埋め込みは閉じない (消すのは ⚙「チャットの山」)
  p.querySelector('.zr').addEventListener('click', (e) => { if (!canSwitch()) return; stop(e); cycleTime(); }); // 0.21.0 (0.21.1: アーカイブも)
  const zoomAll = () => { S.zoom.span = zoomDur(); S.zoomSpan = 0; clampZoom(S.zoom); S.zoomTouched = Date.now(); drawZoom(p); };
  p.querySelector('.zall').addEventListener('click', (e) => { stop(e); zoomAll(); });
  p.querySelector('.zg').addEventListener('dblclick', (e) => { stop(e); if (S.zoomHit) return; clearTimeout(S.zoomClickT); zoomAll(); });
  const g = p.querySelector('.zg');
  // 0.15.0: 盛り上がりの印・クリップの印の上か (シークバーと同じ札を出し、押すとそこへ飛ぶ)
  const hitAt = (x, y) => {
    { let best = null; for (const m of p._mk || []) { const dd = Math.abs(m.x - x); if (dd <= 9 && Math.abs(y - m.y) <= 10 && (!best || dd < best.dd)) best = { kind: 'mark', q: m.q, x: m.x, dd }; } if (best) return best; }
    if (y >= zh() - 13 && y <= zh() + 3) { let best = null; for (const c of p._cl || []) { const dd = Math.abs(c.x - x); if (dd <= 5 && (!best || dd < best.dd)) best = { kind: 'clip', g: c.g, x: c.x, dd }; } if (best) return best; }
    return null;
  };
  const offX = () => g.getBoundingClientRect().left - p.getBoundingClientRect().left;
  const showHit = (h) => {
    const tip = p.querySelector('.tip'), hl = p.querySelector('.zhl');
    S.zoomHit = h; g.style.cursor = h ? 'pointer' : 'crosshair';
    if (!h) { tip.style.display = 'none'; hl.style.display = 'none'; return; }
    p.querySelector('.zhv').style.display = 'none'; p.querySelector('.zlb').style.display = 'none'; p.querySelector('.zpv').style.display = 'none'; p.querySelector('.zdot').style.display = 'none';
    if (h.kind === 'mark') {
      showTip(p, h.q, h.x + offX(), true);
      const z = S.zoom, W = g.getBoundingClientRect().width, X = (t) => ((t - (z.center - z.span / 2)) / z.span) * W;
      if (S.show.rise) { const x0 = X(h.q.edge), x1 = X(Math.max(h.q.edge, h.q.top)); /* 0.20.1 */ hl.setAttribute('x', Math.min(x0, x1).toFixed(1)); hl.setAttribute('width', Math.max(2, Math.abs(x1 - x0)).toFixed(1)); hl.style.display = ''; }
    } else { showClipTip(p, h.g, h.x + offX()); hl.style.display = 'none'; }
  };
  const poke = (e) => { // 0.19.0
    S.zoomXY = [e.clientX, e.clientY]; const now = Date.now(); if (now - (S.zoomPoked || 0) < 150) return; S.zoomPoked = now;
    S.zoomPokeJ = !S.zoomPokeJ; const j = S.zoomPokeJ ? 1 : 0; // 同じ位置だと「動いていない」とみなされるので 1px ずらす
    const o = { bubbles: true, cancelable: true, clientX: e.clientX + j, clientY: e.clientY, screenX: e.screenX + j, screenY: e.screenY, movementX: j ? 1 : -1, view: window };
    try { p.dispatchEvent(new PointerEvent('pointermove', o)); p.dispatchEvent(new MouseEvent('mousemove', o)); } catch (er) { /* 無視 */ }
  };
  const tAt = (x) => { const z = S.zoom, w = g.getBoundingClientRect().width; return z.center - z.span / 2 + (x / w) * z.span; };
  const inTicks = (y) => zRich() && canSwitch() && y > zh() + 1; // 0.21.0: 下の時刻の段 (押すと時刻の出し方が変わる)
  let drag = null;
  g.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; stop(e); poke(e); S.zoomTouched = Date.now(); drag = { x: e.clientX, c: S.zoom.center, moved: false, shift: e.shiftKey }; try { g.setPointerCapture(e.pointerId); } catch (er) { /* 無視 */ } });
  g.addEventListener('pointermove', (e) => {
    const r = g.getBoundingClientRect(), x = e.clientX - r.left; S.zoomXY = [e.clientX, e.clientY];
    if (drag) {
      const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true;
      if (drag.moved) { S.zoom.center = drag.c - (dx / r.width) * S.zoom.span; clampZoom(S.zoom); S.zoomTouched = Date.now(); g.style.cursor = 'grabbing'; drawZoom(p); }
    }
    const y = e.clientY - r.top;
    if (!(drag && drag.moved) && inTicks(y)) { showHit(null); g.style.cursor = 'pointer'; zoomHover(p, x, tr('timeModeTip', tr('tm_' + S.timeMode))); return; }
    const h = drag && drag.moved ? null : hitAt(x, y);
    showHit(h); if (!h) zoomHover(p, x);
  });
  g.addEventListener('pointerup', (e) => {
    if (!drag) return; const r = g.getBoundingClientRect(), x = e.clientX - r.left, dr = drag; drag = null; g.style.cursor = 'crosshair';
    stop(e); if (dr.moved) return;
    if (inTicks(e.clientY - r.top)) { cycleTime(); zoomHover(p, x, tr('timeModeTip', tr('tm_' + S.timeMode))); return; } // 0.21.0
    const hit = hitAt(x, e.clientY - r.top);
    if (hit && hit.kind === 'mark') { const q = hit.q; markSeen(S.data, q); seekTo(q.jump, `zoom marker #${q.rank}`); toast(tr('toPeak', q.rank, fmt(q.jump))); return; }
    if (hit && hit.kind === 'clip') { const c = hit.g.list[0]; seekTo(c.o, 'zoom clip ' + (c.slug || c.id)); toast(tr('toClip', c.title.slice(0, 30), fmt(c.o))); return; }
    const t = Math.max(0, tAt(x)), d = S.data, sh = e.shiftKey || dr.shift; if (!d) return;
    clearTimeout(S.zoomClickT); S.zoomClickT = setTimeout(() => { // 0.14.0: ダブルクリック (全体表示) と区別するため少し待つ
    if (sh) { // Shift: その山の盛り上がり始めの少し前から
      const h = hillAt(d, Math.floor(t / d.binSec));
      if (h) { const j = Math.max(0, h.edge - S.lead); seekTo(j, 'zoom shift-click rise ' + fmt(h.edge)); toast(tr('toRise', fmtAt(j))); return; }
    }
    seekTo(t, 'zoom click'); toast(tr('zoomJump', fmtAt(t)));
    }, 260);
  });
  g.addEventListener('contextmenu', (e) => { const r = g.getBoundingClientRect(), h = hitAt(e.clientX - r.left, e.clientY - r.top); if (h && h.kind === 'mark') { stop(e); copyLink(h.q.jump); } });
  g.addEventListener('pointerleave', () => { showHit(null); p.querySelector('.zdot').style.display = 'none'; p.querySelector('.zhv').style.display = 'none'; p.querySelector('.zlb').style.display = 'none'; p.querySelector('.zpv').style.display = 'none'; S.zoomHover = false; });
  g.addEventListener('pointerenter', () => { S.zoomHover = true; });
  g.addEventListener('wheel', (e) => {
    e.preventDefault(); e.stopPropagation(); poke(e);
    const r = g.getBoundingClientRect(), x = e.clientX - r.left, z = S.zoom, tm = tAt(x), frac = x / r.width;
    z.span = z.span * (e.deltaY > 0 ? 1.25 : 0.8); clampZoom(z); z.center = tm - (frac - 0.5) * z.span; clampZoom(z);
    S.zoomSpan = z.span >= zoomDur() - 1 ? 0 : z.span; S.zoomTouched = Date.now(); drawZoom(p); zoomHover(p, x);
  }, { passive: false });
  // 0.21.0: 上端をドラッグして高さを変える。ダブルクリックで最小 (既定) に戻す
  const rs = p.querySelector('.zrs'); let rsz = null; rs.title = tr('hillResize');
  const setH = (h) => { S.hillH = Object.assign({}, S.hillH, { [geomKey()]: Math.round(Math.max(HILL_MIN, Math.min(hillMax(), h))) }); placeZoom(p); drawZoom(p); liftRow(p); dockSeekbar(true, p); };
  const saveH = () => { chrome.storage.local.set({ hillH: S.hillH }); log(`hill height ${zh()}px (${geomKey()})`); };
  // 7px の帯から外れても追えるよう、ドラッグの間は window で拾う (setPointerCapture は効かないことがある)。離したあとのクリックは Twitch に渡さない
  const rsMove = (e) => { if (!rsz || !e.isTrusted) return; e.stopPropagation(); poke(e); S.zoomTouched = Date.now(); setH(rsz.h + (rsz.y - e.clientY)); };
  const rsUp = (e) => {
    if (!rsz || !e.isTrusted) return; e.stopPropagation(); rsz = null;
    window.removeEventListener('pointermove', rsMove, true); window.removeEventListener('pointerup', rsUp, true); saveH();
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, true), 300);
  };
  rs.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; stop(e); poke(e); rsz = { y: e.clientY, h: zh() }; window.addEventListener('pointermove', rsMove, true); window.addEventListener('pointerup', rsUp, true); });
  rs.addEventListener('dblclick', (e) => { stop(e); rsz = null; setH(HILL_MIN); saveH(); });
  p.addEventListener('pointerenter', () => { S.zoomPanelHover = true; p.style.background = 'rgba(0,0,0,.36)'; }); p.addEventListener('pointerleave', () => { S.zoomPanelHover = false; p.style.background = 'rgba(0,0,0,.22)'; });
  host.appendChild(p);
  return p;
}
function placeZoom(p) {
  const seek = S.seekEl || document.querySelector('[data-a-target="player-seekbar"]'), host = p.parentElement; if (!seek || !host) return;
  const sr = seek.getBoundingClientRect(), hr = host.getBoundingClientRect(); if (!sr.width) return;
  const h = p.offsetHeight || zh() + 46;
  p.style.left = Math.round(sr.left - hr.left) + 'px'; p.style.width = Math.round(sr.width) + 'px';
  // 0.18.0: シークバーのすぐ上 (再生時刻などは liftRow で山の上へずらす)。0.18.1: シークバーの線の 2px 上
  const bar = seek.querySelector('.seekbar-bar'), br = bar && bar.getBoundingClientRect().height ? bar.getBoundingClientRect() : sr;
  p.style.top = Math.round(br.top - 2 - hr.top - h) + 'px';
}
function zoomHover(p, x, text) {
  const d = S.data, z = S.zoom; if (!d || !z) return;
  const w = p.querySelector('.zg').getBoundingClientRect().width, t = z.center - z.span / 2 + (x / w) * z.span;
  const hv = p.querySelector('.zhv'), lb = p.querySelector('.zlb');
  hv.setAttribute('x1', x); hv.setAttribute('x2', x); hv.style.display = '';
  const r = minuteAt(d, Math.max(0, t)); // 0.20.0
  lb.textContent = text || (fmtAt(Math.max(0, t), true) + (r ? '　' + tr('perMin', r.n, r.exact) + partOf(d, t, r.n) : ''));
  lb.style.display = '';
  let left = Math.min(w - lb.offsetWidth, x + 8);
  const zhd = p.querySelector('.zh');
  if (!zRich() && zhd && zhd.style.display !== 'none' && zhd.offsetWidth) { // 0.19.0: 右上の札 (全体・?) と重なるなら左側へ (0.21.0: 高いときは札が右下なので不要)
    const hl = zhd.getBoundingClientRect().left - p.querySelector('.zg').getBoundingClientRect().left;
    if (left + lb.offsetWidth > hl - 4) left = x - 8 - lb.offsetWidth;
    if (Math.max(0, left) + lb.offsetWidth > hl - 4) { left = Math.min(w - lb.offsetWidth, x + 8); lb.style.top = (zhd.offsetHeight + 1) + 'px'; } else lb.style.top = '-2px'; // 札の真下なら、札の下の段へ
  } else lb.style.top = '-2px';
  lb.style.left = Math.max(0, left) + 'px';
  const dot = p.querySelector('.zdot'), pts = p._pts; // 0.19.0: マウスの位置の山の線の上に白丸 (旧ヒートマップと同じ)
  if (dot && pts && pts.length) {
    let y = pts[0][1];
    if (x >= pts[pts.length - 1][0]) y = pts[pts.length - 1][1];
    else for (let k = 1; k < pts.length; k++) if (x <= pts[k][0]) { const [ax, ay] = pts[k - 1], [bx, by] = pts[k]; y = x <= ax ? ay : ay + (by - ay) * ((x - ax) / (bx - ax || 1)); break; }
    dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1)); dot.style.display = '';
  }
  showPreview(p, x, w, t);
}
// 0.14.0: マウス位置のプレビュー画像 (Twitch のシークバーと同じストーリーボード)
function loadStoryboard(id) {
  const now = Date.now(), c = S.sb;
  if (c && c.id === id && (c.loading || now - c.at < (S.data && S.data.recording ? 180000 : 3600000))) return;
  S.sb = { id, at: now, loading: true, data: c && c.id === id ? c.data : null };
  send({ type: 'storyboard', id }).then(async (q) => {
    // 1.0.0: 一覧はページ側で読む (Twitch のプレイヤーと同じ読み方。拡張機能に cloudfront の権限が要らない)
    let r = q;
    if (q && q.url) {
      try {
        const res = await fetch(q.url); if (!res.ok) throw new Error('HTTP ' + res.status);
        const list = await res.json(), arr = Array.isArray(list) ? list : [];
        const sb = arr.find((x) => x.quality === 'high') || arr[0];
        if (!sb || !Array.isArray(sb.images) || !sb.images.length) throw new Error('empty');
        const base = q.url.slice(0, q.url.lastIndexOf('/') + 1);
        r = { images: sb.images.map((x) => (/^https?:/.test(x) ? x : base + x)), count: sb.count, interval: sb.interval, cols: sb.cols, rows: sb.rows, width: sb.width, height: sb.height };
      } catch (e) { r = { error: String(e && e.message || e) }; }
    }
    if (!S.sb || S.sb.id !== id) return;
    S.sb.loading = false; S.sb.at = Date.now();
    if (r && !r.error && r.images) { S.sb.data = r; log(`previews: ${r.count} images every ${r.interval}s`); } else log('previews: ' + (r && r.error));
  });
}
function showPreview(p, x, w, t) {
  const pv = p.querySelector('.zpv'), sb = S.sb && S.data && S.sb.id === S.data.id ? S.sb.data : null;
  if (!sb || !(t >= 0)) { pv.style.display = 'none'; return; }
  const per = sb.cols * sb.rows, idx = Math.max(0, Math.min(sb.count - 1, Math.floor(t / sb.interval))), sheet = Math.floor(idx / per), k = idx % per;
  if (sheet >= sb.images.length) { pv.style.display = 'none'; return; }
  const pw = sb.width, ph = sb.height;
  pv.style.width = pw + 'px'; pv.style.height = ph + 'px';
  pv.style.backgroundImage = `url("${sb.images[sheet]}")`;
  pv.style.backgroundPosition = `-${(k % sb.cols) * pw}px -${Math.floor(k / sb.cols) * ph}px`;
  pv.style.left = Math.max(0, Math.min(w - pw - 4, x - pw / 2)) + 'px';
  pv.querySelector('.zpt').textContent = fmtAt(Math.max(0, t), true);
  pv.style.display = '';
}
// 山の線の、その x での高さ (点のあいだはまっすぐつなぐ)
function lineY(pts, x) {
  if (!pts || !pts.length) return 0;
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let k = 1; k < pts.length; k++) if (x <= pts[k][0]) { const [ax, ay] = pts[k - 1], [bx, by] = pts[k]; return x <= ax ? ay : ay + (by - ay) * ((x - ax) / (bx - ax || 1)); }
  return pts[0][1];
}
function sizeZoom(p) { // 0.21.0: 高さ (上端のドラッグで変わる)
  const h = zh(), gh = h + (zRich() ? 16 : 0), g = p.querySelector('.zg');
  if (g.style.height !== gh + 'px') { g.style.height = gh + 'px'; g.querySelector('svg').setAttribute('height', gh); }
  p.querySelector('.zhl').setAttribute('height', h); p.querySelector('.zcur').setAttribute('y2', h); p.querySelector('.zhv').setAttribute('y2', h);
  const zk = p.querySelector('.zk'), kd = zRich() ? '' : 'none'; if (zk.style.display !== kd) zk.style.display = kd;
  const zhd = p.querySelector('.zh'); zhd.style.top = zRich() ? 'auto' : '0'; zhd.style.bottom = zRich() ? '0' : 'auto'; // 0.21.0: 高いときは札を右下へ (上だと印や Twitch の時刻と重なる)
}
function drawZoom(p) {
  const d = S.data, z = S.zoom; if (!d || !z) return;
  sizeZoom(p);
  const g = p.querySelector('.zg'), W = g.getBoundingClientRect().width || 600, a = z.center - z.span / 2, b = a + z.span;
  const X = (t) => ((t - a) / z.span) * W;
  // 点の間隔: 30 秒 (広く見るときは 1px に 2 点まで)
  const step = Math.max(FINE, Math.ceil(z.span / Math.max(60, W / 2) / FINE) * FINE);
  const vals = [], times = [], fines = []; let fineN = 0, allN = 0;
  for (let t = Math.floor(a / step) * step; t < b; t += step) {
    let m = null, mt = t + step / 2, fn = true;
    for (let u = t; u < t + step; u += FINE) { const r = minuteAt(d, u); if (r) { allN++; if (r.fine) fineN++; else fn = false; if (m == null || r.n > m) { m = r.n; mt = u; } } }
    vals.push(m); times.push(step > FINE ? mt : t); fines.push(fn);
  }
  const f = fillGaps(vals.slice()) || vals.map(() => 0);
  // 0.20.0: 1 分間の件数はそれ自体がなだらかなので、細かい件数がある所は均さない (山の頂上の数字 = 一覧の数字)
  const sm = f.map((v, k, q) => (fines[k] ? v : (q[k - 1] ?? v) * 0.25 + v * 0.5 + (q[k + 1] ?? v) * 0.25));
  const ref = Math.max(...sm, 1e-6) * 1.1;
  const Y = (v) => zh() - 2 - (zh() - 8) * Math.min(v / ref, 1);
  const pts = sm.map((v, k) => [X(times[k]), Y(v)]); p._pts = pts; // 0.19.0: マウス位置の白丸の高さに使う
  const top = pts.map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('');
  { // 0.16.0: 山の色と透け具合 (⚙ で変えられる)
    const c = S.hillColor || '#9147ff', n = parseInt(c.slice(1), 16), r = n >> 16, g2 = (n >> 8) & 255, b2 = n & 255, lt = (v) => Math.round(v + (255 - v) * 0.45);
    const za = p.querySelector('.za'), zl = p.querySelector('.zl');
    za.setAttribute('fill', `rgba(${r},${g2},${b2},0.55)`); zl.setAttribute('stroke', `rgb(${lt(r)},${lt(g2)},${lt(b2)})`);
    za.style.opacity = zl.style.opacity = String(S.heatAlpha / 100);
  }
  p.querySelector('.zl').setAttribute('d', top);
  p.querySelector('.za').setAttribute('d', pts.length ? `M${pts[0][0].toFixed(1)},${zh()}${top.replace(/^M/, 'L')}L${pts[pts.length - 1][0].toFixed(1)},${zh()}Z` : '');
  p.querySelector('.zy').textContent = zRich() ? tr('zoomMax', Math.round(ref / 1.1)) : '';
  // 目盛り
  const ax = p.querySelector('.zax'); ax.textContent = '';
  const tick = [60, 120, 300, 600, 900, 1800, 3600, 7200].find((s) => (s / z.span) * W >= 80) || 7200;
  const NS = 'http://www.w3.org/2000/svg', mkS = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  ax.appendChild(mkS('line', { x1: 0, x2: W, y1: zh() + 0.5, y2: zh() + 0.5, stroke: 'rgba(255,255,255,.2)' }));
  for (let t = Math.ceil(a / tick) * tick; t <= b; t += tick) {
    if (!zRich()) continue; // 0.18.1: 低いときは目盛りを出さない (山の下の余白をなくすため)。0.21.0: 高くしたら出す
    const x = X(t); ax.appendChild(mkS('line', { x1: x, x2: x, y1: zh(), y2: zh() + 4, stroke: 'rgba(255,255,255,.4)' })); // 0.15.0: 埋め込みは目盛りの数字を出さない (Twitch の時刻の文字と重なる)
    const tx = mkS('text', { x, y: zh() + 14, fill: '#dedee3', 'font-size': 10, 'text-anchor': 'middle', style: 'paint-order:stroke;stroke:rgba(0,0,0,.7);stroke-width:2.5px' }); tx.textContent = fmtAt(t); ax.appendChild(tx);
  }
  // 盛り上がり: 範囲 (始まり〜頂点) と黄色い線、番号の印
  const rg = p.querySelector('.zrise'), mk = p.querySelector('.zmk'); rg.textContent = ''; mk.textContent = ''; p._mk = []; p._cl = [];
  for (const q of S.show.marks ? marksOf(d) : []) {
    if (q.top < a - 600 || q.edge > b + 600) continue;
    // 0.20.1: 印は山の頂上 (いちばん多かった 1 分間の真ん中 = 一覧の「毎分」の所) に置く。範囲は黄色の線〜印 (印が黄色の線より前なら印の位置で止める)
    const seen = isSeen(d, q), x0 = X(q.edge), x1 = X(q.top), xr = X(Math.max(q.edge, q.top));
    if (S.show.rise) {
      rg.appendChild(mkS('rect', { x: x0, y: 0, width: Math.max(1, xr - x0), height: zh(), fill: 'rgba(191,148,255,.16)' }));
      rg.appendChild(mkS('line', { x1: x0, x2: x0, y1: 0, y2: zh(), stroke: '#ffd24d', 'stroke-width': 1.5, opacity: seen ? 0.45 : 1 }));
    }
    if (q.top >= a && q.top <= b) {
      const c = mkS('g', { opacity: seen ? 0.45 : 1 });
      const cy = Math.max(8, lineY(pts, x1) - 9); // 0.21.0: 印は山の頂上のすぐ上 (今までは上端に並べていた)
      c.appendChild(mkS('circle', { cx: x1, cy, r: 7, fill: q.rank === 1 ? '#ffd24d' : 'rgba(145,70,255,.95)' }));
      const tx = mkS('text', { x: x1, y: cy + 3.5, fill: q.rank === 1 ? '#222' : '#fff', 'font-size': 9, 'font-weight': 700, 'text-anchor': 'middle' }); tx.textContent = String(q.rank); c.appendChild(tx);
      mk.appendChild(c); p._mk.push({ x: x1, y: cy, q });
    }
  }
  const cg = p.querySelector('.zcl'); cg.textContent = '';
  if (S.show.clips) { // 0.15.0: 近いクリップは 1 本の印にまとめる (シークバーと同じ)
    const groups = [];
    for (const c of (S.clips || []).filter((c) => c.o >= a && c.o <= b).sort((u, v) => u.o - v.o)) { const x = X(c.o), gp = groups[groups.length - 1]; if (gp && x - gp.x0 <= 6) { gp.list.push(c); gp.x1 = x; } else groups.push({ x0: x, x1: x, list: [c] }); }
    for (const gp of groups) {
      gp.list.sort((u, v) => v.views - u.views);
      const x = (gp.x0 + gp.x1) / 2, hh = gp.list.length > 1 ? 10 : 8;
      cg.appendChild(mkS('rect', { x: x - 1.5, y: zh() - hh - 1, width: 3, height: hh, rx: 1, fill: '#5ff0dc', opacity: 0.85 }));
      p._cl.push({ x, g: gp });
    }
  }
  p.querySelector('.zq').title = tr('zoomHelpQ') + '\n' + tr('zoomHint', canSwitch()).replace(/　/g, '\n');
  const full = z.span >= zoomDur() - 1, za = p.querySelector('.zall'); za.textContent = tr('zoomAll'); za.style.display = full ? 'none' : '';
  p.querySelector('.zt').textContent = tr('zoomTitle'); p.querySelector('.zt').style.display = 'none';
  p.querySelector('.zc').style.display = zRich() ? '' : 'none'; p.querySelector('.zr').style.display = !zRich() && full && !canSwitch() ? 'none' : '';
  const zr = p.querySelector('.zr'); const [lp, rp] = globalThis.CHM_I18N.lang === 'ja' ? ['（', '）'] : [' (', ')']; // 0.22.2: 英語は半角の括弧
  zr.textContent = `${fmtAt(Math.max(0, a), true)} – ${fmtAt(b, true)}${lp}${full ? tr('zoomAll') : tr('zoomSpan', Math.round(z.span / 60))}${rp}` + (canSwitch() ? ' · ' + tr('tm_' + tMode()) : '');
  zr.style.cursor = canSwitch() ? 'pointer' : ''; zr.title = canSwitch() ? tr('timeModeTip', tr('tm_' + tMode())) : '';
  const zc = p.querySelector('.zc'), coarse = allN && fineN / allN < 0.9; zc.textContent = tr(coarse ? 'zoomCoarseShort' : 'zoomFine'); zc.title = coarse ? tr('zoomCoarse') : '';
  p.querySelector('.zk').textContent = tr('zoomHint', canSwitch());
  { const zhd = p.querySelector('.zh'), zk = p.querySelector('.zk'); zk.style.paddingRight = zRich() && zhd.offsetWidth ? (zhd.offsetWidth + 8) + 'px' : ''; } // 案内の文字を札の左で切る
  p.dataset.ver = S.version; updateZoomCur(p);
}
function updateZoomCur(p) {
  const z = S.zoom, v = document.querySelector('.video-player video') || document.querySelector('video'), c = p.querySelector('.zcur'); if (!z || !v) return;
  const W = p.querySelector('.zg').getBoundingClientRect().width, x = ((v.currentTime - (z.center - z.span / 2)) / z.span) * W;
  if (x < 0 || x > W) { c.style.display = 'none'; return; }
  c.setAttribute('x1', x); c.setAttribute('x2', x); c.style.display = '';
}
function tickZoom() {
  let p = document.getElementById(ZOOM_ID);
  if (p && S.seekEl && p.parentElement !== S.seekEl.parentElement) { p.remove(); p = null; } // シークバーが作り直されたら作り直す
  if (p && !S.show.heat) { p.remove(); p = null; } // ⚙「チャットの山」オフ
  if (!p && S.data && S.show.heat) { openZoom(); p = document.getElementById(ZOOM_ID); } // 0.17.0: 読み込みの最初から出す
  dockSeekbar(!!p, p); // 0.15.0: 山を出している間は、シークバーのヒートマップの山・印を隠す
  if (!p) { liftRow(null); return; }
  if (!S.data || !S.zoom) { p.remove(); liftRow(null); return; }
  if (S.sb == null || S.sb.id !== S.data.id || !S.sb.loading) loadStoryboard(S.data.id);
  // 0.14.0: 「操作バーと一緒に隠れる」は、Twitch の操作バーが出ている間・パネルを触っている間だけ出す
  const ctl = document.querySelector('.video-player [data-a-target="player-controls"]');
  p.style.display = ''; // 0.17.0: Twitch の操作バーと一緒に出る・消える
  // 0.14.0: 拡大しているときは再生位置を追う (操作してから 5 秒は追わない)
  const v = document.querySelector('.video-player video') || document.querySelector('video'), z = S.zoom, dur = zoomDur();
  if (!S.zoomSpan && dur > 0 && Math.abs(z.span - dur) > 1) { z.span = dur; clampZoom(z); p.dataset.ver = ''; } // 0.18.0: 拡大していないときは、配信が伸びても全体を表示し続ける
  if (v && z.span < dur - 1 && Date.now() - (S.zoomTouched || 0) > 5000 && !S.zoomHover) {
    const a = z.center - z.span / 2, ct = v.currentTime;
    if (ct < a + z.span * 0.03 || ct > a + z.span * 0.9) { z.center = ct + z.span * 0.3; clampZoom(z); p.dataset.ver = ''; }
  }
  { // 0.16.0: 操作バーが消えて見えない間は、クリック・ホイールを拾わない (すぐに切り替えるため属性の変化を見張る)
    const syncPe = () => { const q = document.getElementById(ZOOM_ID); if (q) { const hidden = !!(ctl && ctl.getAttribute('data-a-visible') === 'false'), busy = S.zoomPanelHover || Date.now() - (S.zoomTouched || 0) < 3000;
      if (hidden && busy && S.zoomXY) { const o = { bubbles: true, cancelable: true, clientX: S.zoomXY[0], clientY: S.zoomXY[1], view: window }; try { q.dispatchEvent(new MouseEvent('mousemove', o)); } catch (er) { /* 無視 */ } } // 0.19.0: 山を触っている間に Twitch が隠そうとしたら、すぐ出し直す
      const pe = hidden && !S.zoomPanelHover ? 'none' : 'auto'; if (q.style.pointerEvents !== pe) q.style.pointerEvents = pe; } }; // 0.19.0: マウスが山の上にある間は、隠れてもホイールがページに抜けない
    if (ctl && S.zoomObsEl !== ctl) { if (S.zoomObs) S.zoomObs.disconnect(); S.zoomObs = new MutationObserver(syncPe); S.zoomObs.observe(ctl, { attributes: true, attributeFilter: ['data-a-visible'] }); S.zoomObsEl = ctl; }
    syncPe();
  }
  { const zhd = p.querySelector('.zh'), sh = zRich() || S.zoomPanelHover || z.span < dur - 1 ? 'flex' : 'none'; /* 0.22.2: '' だと flex が外れて札どうしの間が詰まる */ if (zhd.style.display !== sh) zhd.style.display = sh; } // 埋め込み: 見出しは触っているとき・拡大中だけ
  placeZoom(p); liftRow(p);
  if (p.dataset.ver !== String(S.version) || p.dataset.w !== String(Math.round(p.offsetWidth))) { p.dataset.w = String(Math.round(p.offsetWidth)); drawZoom(p); } else updateZoomCur(p);
}
// 0.18.0: Twitch の再生時刻 (左)・「ライブ配信 ▶|」(右) など、シークバーのすぐ上の行を、埋め込みの山の上へずらす。
// 見た目の位置だけ (translate)。山を消したら元に戻す
function liftRow(p) {
  const done = S.rowLifted || (S.rowLifted = new Set());
  const seek = S.seekEl || document.querySelector('[data-a-target="player-seekbar"]');
  const on = !!(p && seek && p.isConnected && p.getBoundingClientRect().height);
  if (!on) { for (const q of done) { q.style.translate = ''; delete q.dataset.twHmRow; } done.clear(); S.rowTop = null; return; }
  const sr = seek.getBoundingClientRect(), pt = p.getBoundingClientRect().top;
  const ctl = document.querySelector('.video-player [data-a-target="player-controls"]') || seek.parentElement;
  const found = [];
  for (const q of ctl.querySelectorAll('p, span, div, button')) {
    if (p.contains(q) || (S.el && S.el.contains(q)) || q.children.length > 3 || !q.textContent.trim()) continue;
    const shift = Number(q.dataset.twHmRow || 0), r = q.getBoundingClientRect(), top = r.top + shift, bottom = r.bottom + shift; // ずらす前の位置で判定
    if (!r.height || r.height > 30 || r.width > sr.width * 0.4 || bottom > sr.top + 2 || bottom < sr.top - 40 || r.right < sr.left || r.left > sr.right) continue;
    found.push({ q, top, bottom });
  }
  const keep = found.filter((f) => !found.some((g) => g !== f && g.q.contains(f.q))); // 入れ子はいちばん外だけ (二重にずれないように)
  const now = new Set(); let rowTop = null;
  for (const f of keep) {
    const need = Math.max(0, Math.ceil(f.bottom - (pt - 2)));
    if (Number(f.q.dataset.twHmRow || 0) !== need) { f.q.style.translate = need ? `0 -${need}px` : ''; f.q.dataset.twHmRow = String(need); }
    now.add(f.q); rowTop = Math.min(rowTop == null ? Infinity : rowTop, f.top - need);
  }
  for (const q of done) if (!now.has(q)) { q.style.translate = ''; delete q.dataset.twHmRow; }
  S.rowLifted = now; S.rowTop = rowTop;
}
function dockSeekbar(on, p) {
  const el = S.el; if (!el) return;
  const lb = el.querySelector('.lbl'); // 「チャット取得中」などの文字: 埋め込みのときはパネルの上に出す
  if (lb) { let top = '-34px'; if (on && p && p.style.display !== 'none') { const pr = p.getBoundingClientRect(), er = el.getBoundingClientRect(); if (pr.height) top = Math.round(Math.min(pr.top, S.rowTop != null ? S.rowTop : pr.top) - er.top - 16) + 'px'; } if (lb.style.top !== top) lb.style.top = top; }
}
