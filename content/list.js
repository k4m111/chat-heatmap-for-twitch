// Chat Heatmap for Twitch: 操作バーの「盛り上がり一覧」と設定画面。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

// ---- 操作バーの「盛り上がり一覧」 (0.3.0) ----
const BTN_ID = 'tw-chat-heatmap-btn', LIST_ID = 'tw-chat-heatmap-list';
function removeListUi() { document.getElementById(BTN_ID)?.remove(); document.getElementById(LIST_ID)?.remove(); document.getElementById(ZOOM_ID)?.remove(); }
function ensureListButton() {
  const grp = document.querySelector('.video-player .player-controls__right-control-group');
  if (!grp || !S.data) { removeListUi(); return; }
  const old = document.getElementById(BTN_ID);
  if (old && old.parentElement === grp) return;
  if (old) old.remove();
  const b = document.createElement('button');
  b.id = BTN_ID; b.type = 'button'; b.title = tr('listTitle'); b.setAttribute('aria-label', tr('listTitle'));
  b.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin:0 2px;padding:0;border:0;border-radius:4px;background:transparent;color:#fff;cursor:pointer';
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="2" y="11" width="3" height="6" rx="1"/><rect x="6.5" y="6" width="3" height="11" rx="1"/><rect x="11" y="9" width="3" height="8" rx="1"/><rect x="15.5" y="3" width="3" height="14" rx="1"/></svg>';
  b.addEventListener('mouseenter', () => { b.style.background = 'rgba(255,255,255,.15)'; });
  b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick']) b.addEventListener(t, (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { stop(e); if (document.getElementById(LIST_ID)) document.getElementById(LIST_ID).remove(); else openList(); });
  grp.insertBefore(b, grp.firstChild);
  if (!S.hintShown) showHint(b);
}
// 0.5.0: 初めて一覧ボタンが出たときに 1 回だけ、ボタンの上に小さな案内を出す (10 秒か、押すと消える)
function showHint(b) {
  S.hintShown = true; chrome.storage.local.set({ hintShown: true });
  const host = document.querySelector('.video-player'); if (!host) return;
  const hr = host.getBoundingClientRect(), br = b.getBoundingClientRect();
  const t = document.createElement('div'); t.id = 'tw-chat-heatmap-hint';
  t.style.cssText = `position:absolute;z-index:61;right:${Math.max(8, hr.right - br.right - 8)}px;bottom:${hr.bottom - br.top + 10}px;max-width:240px;background:#9147ff;color:#fff;font:13px/1.4 sans-serif;padding:8px 30px 8px 12px;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer`;
  t.textContent = tr('hint');
  const x = document.createElement('span'); x.textContent = '×'; x.title = tr('close'); x.style.cssText = 'position:absolute;right:9px;top:5px;font-size:16px;opacity:.85'; t.appendChild(x);
  const arrow = document.createElement('span'); arrow.style.cssText = 'position:absolute;right:16px;bottom:-6px;width:12px;height:12px;background:#9147ff;transform:rotate(45deg)'; t.appendChild(arrow);
  const close = () => { t.remove(); };
  for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick']) t.addEventListener(ev, (e) => e.stopPropagation());
  t.addEventListener('click', (e) => { stop(e); close(); });
  host.appendChild(t); setTimeout(close, 10000);
  b.addEventListener('click', close, { once: true });
}
// 0.12.0: 「草」×120 (スタンプは画像 ×120)
function wordCount(x, h) {
  const w = document.createElement('span'), parts = x.k.split('|');
  if (parts[0] === 'e') {
    const img = document.createElement('img');
    img.src = `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(parts[1])}/default/dark/1.0`;
    img.style.cssText = `height:${h}px;vertical-align:middle;margin-right:2px`; img.title = wordText(x); img.alt = wordText(x);
    w.append(img, tr('emoteN', x.n));
  } else w.textContent = tr('wordN', wordText(x), x.n);
  return w;
}
const wordsText = (ws) => (ws || []).map((x) => tr('wordN', wordText(x), x.n)).join(' / ');
// 0.12.0: 時刻付きリンクのコピー (右クリック)
function copyLink(t) {
  const d = S.data; if (!d) return;
  const s = Math.max(0, Math.floor(t)), url = `https://www.twitch.tv/videos/${d.id}?t=${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m${s % 60}s`;
  const ok = () => { toast(tr('copied', fmt(s))); log(`copied link ${fmt(s)}`); };
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = url; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select();
    let done = false; try { done = document.execCommand('copy'); } catch (e) { /* 失敗 */ } ta.remove();
    if (done) ok(); else toast(tr('copyFail'));
  };
  try { navigator.clipboard.writeText(url).then(ok, fallback); } catch (e) { fallback(); }
}
// 0.12.0: 見た盛り上がり (飛んだ・再生して通り過ぎた)。アーカイブごとに区間番号で残す
const isSeen = (d, p) => !!(S.show.seen && d.seen && d.seen.includes(p.i));
function markSeen(d, p) {
  if (!d || !p) return; if (!d.seen) d.seen = [];
  if (d.seen.includes(p.i)) return;
  d.seen.push(p.i); S.version++; scheduleSave();
}
function wordNode(word, small) {
  const w = document.createElement('span'); w.style.cssText = small ? 'color:#adadb8' : 'margin-left:auto;padding-left:10px;max-width:130px;overflow:hidden;text-overflow:ellipsis;color:#ddd';
  if (!word) return w;
  const parts = word.k.split('|');
  if (parts[0] === 'e') {
    const img = document.createElement('img');
    img.src = `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(parts[1])}/default/dark/1.0`;
    img.style.cssText = small ? 'height:15px;vertical-align:middle' : 'height:18px;vertical-align:middle'; img.title = wordText(word);
    w.appendChild(img);
  } else w.textContent = tr('word', wordText(word));
  return w;
}
// ---- 盛り上がり一覧 (0.7.0: 1 つの表・四隅四辺で大きさ・上の段で移動・位置の記憶・背景の濃さ) ----
const ICON = {
  clip: '<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="15" r="2.6"/><circle cx="15" cy="15" r="2.6"/><path d="M6.8 13 15 3M13.2 13 5 3"/></svg>',
  play: '<svg width="11" height="11" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 3.5v13l11-6.5z"/></svg>',
  close: '<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>',
  gear: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="2.6"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" stroke-linecap="round"/><circle cx="10" cy="10" r="5.4"/></svg>',
  back: '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 10H4M9 5 4 10l5 5"/></svg>',
  grip: '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M11 1 1 11M11 6 6 11"/></svg>',
};
const LIST_MIN_W = 300, LIST_MIN_H = 180, LIST_DEF_W = 460;
const mk = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
const hostOf = () => document.querySelector('.video-player');
const geomKey = () => (document.fullscreenElement ? 'full' : 'normal');
const bgAlpha = () => S.listAlpha / 100;
// 既定の位置: 一覧ボタンの右端にそろえ、シークバー (とその上の山・印) の上
function defaultGeom(hr) {
  const btn = document.getElementById(BTN_ID), sk = document.querySelector('[data-a-target="player-seekbar"]');
  const br = btn ? btn.getBoundingClientRect() : { right: hr.right - 8, top: hr.bottom - 60 };
  const top = sk ? Math.min(br.top, sk.getBoundingClientRect().top - H - 20) : br.top;
  const r = Math.max(8, hr.right - br.right), b = Math.max(40, hr.bottom - top + 4);
  return { r, b, w: LIST_DEF_W, h: Math.min(440, Math.max(LIST_MIN_H, hr.height - b - 12)) };
}
// 位置と大きさを、プレイヤーの内側に収める
function clampGeom(g, hr) {
  const w = Math.min(Math.max(LIST_MIN_W, g.w), Math.max(LIST_MIN_W, hr.width - 16));
  const h = Math.min(Math.max(LIST_MIN_H, g.h), Math.max(LIST_MIN_H, hr.height - 16));
  return { r: Math.min(Math.max(0, g.r), Math.max(0, hr.width - w)), b: Math.min(Math.max(0, g.b), Math.max(0, hr.height - h)), w, h };
}
function placeList(panel) {
  const host = hostOf(); if (!host) return;
  const hr = host.getBoundingClientRect(); if (!hr.width || !hr.height) return;
  const g = clampGeom((S.listGeom || {})[geomKey()] || defaultGeom(hr), hr);
  Object.assign(panel.style, { right: g.r + 'px', bottom: g.b + 'px', width: g.w + 'px', height: g.h + 'px' });
  updateCols(panel);
}
function saveGeom(panel) {
  const host = hostOf(); if (!host) return;
  const hr = host.getBoundingClientRect(), pr = panel.getBoundingClientRect();
  S.listGeom = Object.assign({}, S.listGeom, { [geomKey()]: { r: Math.round(hr.right - pr.right), b: Math.round(hr.bottom - pr.bottom), w: Math.round(pr.width), h: Math.round(pr.height) } });
  chrome.storage.local.set({ listGeom: S.listGeom });
}
function resetGeom(panel) {
  const g = Object.assign({}, S.listGeom); delete g[geomKey()]; S.listGeom = g;
  chrome.storage.local.set({ listGeom: g }); placeList(panel);
}
// つまんだ所 (n / s / e / w の組み合わせ。'move' は移動) に合わせて、位置と大きさを変える
function dragGeom(panel, e, dir) {
  const host = hostOf(); if (!host || e.button !== 0) return;
  stop(e); const tgt = e.currentTarget; tgt.setPointerCapture(e.pointerId);
  const hr = host.getBoundingClientRect(), pr = panel.getBoundingClientRect();
  const L0 = pr.left - hr.left, T0 = pr.top - hr.top, R0 = pr.right - hr.left, B0 = pr.bottom - hr.top, sx = e.clientX, sy = e.clientY;
  const move = (ev) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy; let L = L0, T = T0, R = R0, B = B0;
    if (dir === 'move') {
      const mx = Math.min(Math.max(dx, -L0), hr.width - R0), my = Math.min(Math.max(dy, -T0), hr.height - B0);
      L += mx; R += mx; T += my; B += my;
    } else {
      if (dir.includes('w')) L = Math.min(Math.max(0, L0 + dx), R0 - LIST_MIN_W);
      if (dir.includes('e')) R = Math.max(Math.min(hr.width, R0 + dx), L0 + LIST_MIN_W);
      if (dir.includes('n')) T = Math.min(Math.max(0, T0 + dy), B0 - LIST_MIN_H);
      if (dir.includes('s')) B = Math.max(Math.min(hr.height, B0 + dy), T0 + LIST_MIN_H);
    }
    Object.assign(panel.style, { right: (hr.width - R) + 'px', bottom: (hr.height - B) + 'px', width: (R - L) + 'px', height: (B - T) + 'px' });
    updateCols(panel);
  };
  const up = () => { tgt.removeEventListener('pointermove', move); tgt.removeEventListener('pointerup', up); tgt.removeEventListener('pointercancel', up); saveGeom(panel); };
  tgt.addEventListener('pointermove', move); tgt.addEventListener('pointerup', up); tgt.addEventListener('pointercancel', up);
}
// 四隅と四辺のつまみ (見えない帯)。右下の角にだけ小さな目印
function addHandles(panel) {
  const E = 6, C = 14, spec = {
    n: `top:0;left:${C}px;right:${C}px;height:${E}px;cursor:ns-resize`, s: `bottom:0;left:${C}px;right:${C}px;height:${E}px;cursor:ns-resize`,
    w: `left:0;top:${C}px;bottom:${C}px;width:${E}px;cursor:ew-resize`, e: `right:0;top:${C}px;bottom:${C}px;width:${E}px;cursor:ew-resize`,
    nw: `left:0;top:0;width:${C}px;height:${C}px;cursor:nwse-resize`, ne: `right:0;top:0;width:${C}px;height:${C}px;cursor:nesw-resize`,
    sw: `left:0;bottom:0;width:${C}px;height:${C}px;cursor:nesw-resize`, se: `right:0;bottom:0;width:${C}px;height:${C}px;cursor:nwse-resize`,
  };
  for (const [d, css] of Object.entries(spec)) { const h = mk('div', 'position:absolute;z-index:3;' + css); h.dataset.rs = d; h.addEventListener('pointerdown', (e) => dragGeom(panel, e, d)); panel.appendChild(h); }
  const mark = mk('div', 'position:absolute;z-index:2;right:3px;bottom:2px;color:#6b6b75;pointer-events:none;line-height:0'); mark.innerHTML = ICON.grip; panel.appendChild(mark);
}
// 幅に合わせて、出す列を変える (md: 全部 / sm: 言葉を隠す / xs: 言葉と再生数を隠す)
const colMode = (panel) => { const w = panel.getBoundingClientRect().width / (FONT[S.listFont] || 1); return w < 350 ? 'xs' : w < 410 ? 'sm' : 'md'; };
function updateCols(panel) {
  const m = colMode(panel); if (panel.dataset.cols === m) return;
  panel.dataset.cols = m; if (panel.dataset.filled && S.data) fillList(panel, S.data);
}
function watchHost(panel) {
  const host = hostOf(); if (!host || typeof ResizeObserver === 'undefined') return;
  let raf = 0; const ro = new ResizeObserver(() => { if (!panel.isConnected) { ro.disconnect(); return; } cancelAnimationFrame(raf); raf = requestAnimationFrame(() => placeList(panel)); });
  ro.observe(host);
}
document.addEventListener('fullscreenchange', () => { const p = document.getElementById(LIST_ID); if (p) setTimeout(() => placeList(p), 250); });
function setListBg(panel) {
  const a = bgAlpha(); panel.style.background = `rgba(24,24,27,${a})`;
  const hd = panel.querySelector('.hm-head'); if (hd) hd.style.background = `rgba(24,24,27,${Math.max(a, 0.96)})`;
}
function openList() {
  const host = hostOf(), d = S.data; if (!host || !document.getElementById(BTN_ID) || !d) return;
  const panel = mk('div', 'position:absolute;z-index:60;display:flex;flex-direction:column;color:#efeff1;font-size:13px;line-height:1.5;border-radius:8px;border:1px solid rgba(255,255,255,.1);box-shadow:0 8px 28px rgba(0,0,0,.55);overflow:hidden');
  panel.id = LIST_ID;
  const inner = mk('div', 'flex:1 1 auto;min-height:0;display:flex;flex-direction:column'); inner.className = 'hm-in';
  panel.appendChild(inner); addHandles(panel); setListBg(panel); applyFont(panel); S.listView = 'list';
  panel.addEventListener('keydown', (e) => { if (/^(INPUT|SELECT)$/.test(e.target.tagName) || e.target.getAttribute('role') === 'switch') e.stopPropagation(); });
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'wheel']) panel.addEventListener(t, (e) => e.stopPropagation());
  host.appendChild(panel);
  placeList(panel); fillList(panel, d); watchHost(panel);
}
function clipStats(p) { const cs = clipsNear(p.from, p.t + 60); return { n: cs.length, views: cs.reduce((s, c) => s + c.views, 0) }; }
function clipLink(c, tipText) {
  const a = mk('span', 'flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;border-radius:4px;cursor:pointer;color:#efeff1;background:rgba(255,255,255,.08)');
  a.title = tipText || tr('openClip');
  a.innerHTML = '<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="14" height="9" rx="1.5"/><path d="M3 8 4.5 3.5l12.5 2L16.5 8"/><path d="M7.5 4.2 6.8 7.9M11.5 4.8l-.8 3.2" stroke-linecap="round"/></svg>';
  a.addEventListener('mouseenter', () => { a.style.background = '#9147ff'; });
  a.addEventListener('mouseleave', () => { a.style.background = 'rgba(255,255,255,.08)'; });
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick']) a.addEventListener(t, (e) => e.stopPropagation());
  a.addEventListener('click', (e) => { stop(e); window.open('https://clips.twitch.tv/' + encodeURIComponent(c.slug || c.id), '_blank', 'noopener'); log('open clip ' + (c.slug || c.id)); });
  return a;
}
function fmtViews(n) { return tr('fmtViews', n); }
// 列の並び。前後の 2px は左右の余白 (列の間は 10px)
const COLS = {
  peaks: { md: '2px 20px 58px 92px minmax(56px,1fr) 34px 54px 24px 2px', sm: '2px 20px 58px minmax(92px,1fr) 34px 54px 24px 2px', xs: '2px 20px 58px minmax(80px,1fr) 34px 24px 2px' },
  clips: { md: '2px 64px minmax(80px,1fr) 58px 58px 24px 2px', sm: '2px 64px minmax(80px,1fr) 58px 24px 2px', xs: '2px 64px minmax(80px,1fr) 24px 2px' },
};
const NUM = 'text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap';
function savePrefs() { chrome.storage.local.set({ listPrefs: { tab: S.listTab, sort: S.listSort } }); }
function fillList(panel, d) {
  S.listVer = S.version;
  if (S.listView === 'settings') { fillSettings(panel); return; }
  S.listRows = []; panel.dataset.filled = '1';
  const inner = panel.querySelector('.hm-in'), oldBody = inner.querySelector('.hm-body'), scroll = oldBody ? oldBody.scrollTop : 0;
  inner.textContent = '';
  const tab = S.listTab === 'clips' ? 'clips' : 'peaks', mode = panel.dataset.cols || colMode(panel);
  const sortOf = (t, def) => (S.listSort && S.listSort[t]) || def;
  const setSort = (t, k) => { S.listSort = Object.assign({}, S.listSort, { [t]: k }); savePrefs(); fillList(panel, d); };
  const peaks = peaksOf(d), nClips = S.clips ? S.clips.length : null, shownClips = Math.min(nClips || 0, 20);
  // 上の段: タブ・(余白をつかんで移動、ダブルクリックで元の位置)・閉じる
  const top = mk('div', 'flex:none;display:flex;align-items:center;gap:6px;padding:10px 10px 4px 12px;cursor:move;user-select:none');
  top.title = tr('moveTip');
  top.addEventListener('pointerdown', (e) => { if (e.target === top) dragGeom(panel, e, 'move'); });
  top.addEventListener('dblclick', (e) => { if (e.target === top) { stop(e); resetGeom(panel); } });
  const tabBtn = (key, label, tip) => {
    const b = mk('span', 'display:inline-block;padding:3px 12px;border-radius:14px;cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap;' + (tab === key ? 'background:#9147ff;color:#fff;' : 'background:rgba(255,255,255,.08);color:#adadb8;'), label);
    b.title = tip; b.addEventListener('click', (e) => { stop(e); S.listTab = key; savePrefs(); fillList(panel, d); }); return b;
  };
  const gear = iconBtn(ICON.gear, tr('settingsTitle'), () => { S.listView = 'settings'; fillList(panel, d); }); gear.style.marginLeft = 'auto';
  const x = iconBtn(ICON.close, tr('close'), () => panel.remove());
  top.append(tabBtn('peaks', tr('tabPeaksN', peaks.length || 10), tr('tipTabPeaks', peaks.length || 10)), tabBtn('clips', tr('tabClipsN', nClips), nClips != null ? tr('tipTabClips', nClips, shownClips) : tr('clipsLoading')), gear, x);
  inner.appendChild(top);
  const desc = mk('div', 'flex:none;padding:2px 12px 8px;color:#adadb8;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
  inner.appendChild(desc);
  // 表: 見出しと行を 1 つのグリッドに入れて、列を必ずそろえる (見出しはスクロールしても上に残る)
  const cols = COLS[tab][mode];
  const body = mk('div', `flex:1 1 auto;min-height:0;overflow:auto;display:grid;grid-template-columns:${cols};column-gap:10px;align-content:start;border-top:1px solid rgba(255,255,255,.08);scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent`);
  body.className = 'hm-body'; inner.appendChild(body);
  const rowOf = (cells, css) => { const r = mk('div', 'grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center;' + (css || '')); r.append(mk('span'), ...cells, mk('span')); return r; };
  const head = (cells) => { const r = rowOf(cells, 'position:sticky;top:0;z-index:1;font-size:11px;color:#8a8a95;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.08)'); r.className = 'hm-head'; body.appendChild(r); setListBg(panel); };
  const colHead = (key, label, tip, cur, opt = {}) => {
    const h = mk('span', `cursor:pointer;user-select:none;white-space:nowrap;display:flex;align-items:center;gap:3px;${opt.right ? 'justify-content:flex-end;' : ''}${cur === key ? 'color:#bf94ff;font-weight:600;' : ''}`);
    if (opt.html) h.innerHTML = opt.html; else h.textContent = label;
    if (cur === key) h.appendChild(document.createTextNode(key === 'time' ? '↑' : '↓'));
    h.title = tip + ' — ' + tr('sortHint');
    h.addEventListener('mouseenter', () => { if (cur !== key) h.style.color = '#efeff1'; }); h.addEventListener('mouseleave', () => { if (cur !== key) h.style.color = ''; });
    h.addEventListener('click', (e) => { stop(e); setSort(tab, key); });
    return h;
  };
  const addRow = (row, start, end, go, link) => {
    row.style.cursor = 'pointer'; row.style.padding = '6px 0'; row.style.borderBottom = '1px solid rgba(255,255,255,.05)';
    row.addEventListener('mouseenter', () => { row.dataset.hover = '1'; paintRow(row); });
    row.addEventListener('mouseleave', () => { delete row.dataset.hover; paintRow(row); });
    row.addEventListener('click', (e) => { stop(e); go(); panel.remove(); });
    if (link != null) { row.addEventListener('contextmenu', (e) => { stop(e); copyLink(link); }); row.title = row.title ? row.title + '\n' + tr('copyTip') : tr('copyTip'); }
    S.listRows.push({ row, start, end }); body.appendChild(row);
  };
  const cell = (css, text) => mk('span', 'min-width:0;' + (css || ''), text);
  if (tab === 'clips') {
    const sort = sortOf('clips', 'views');
    desc.textContent = S.clips == null ? tr('clipsLoading') : nClips ? tr('descClips', nClips, shownClips, sort === 'time') : tr('noClips');
    const hc = [cell(), cell('', tr('colTitle'))];
    if (mode === 'md') hc.push(colHead('time', tr('colTime'), tr('colTimeClip'), sort, { right: true }));
    if (mode !== 'xs') hc.push(colHead('views', '', tr('colViewsClip'), sort, { right: true, html: ICON.play + ' ' + tr('colViewsLabel') }));
    else { const w = cell('display:flex;align-items:center;gap:12px'); w.append(mk('span', '', tr('colTitle')), colHead('time', tr('colTime'), tr('colTimeClip'), sort), colHead('views', '', tr('colViewsClip'), sort, { html: ICON.play + ' ' + tr('colViewsLabel') })); hc[1] = w; }
    hc.push(cell()); head(hc);
    const list = (S.clips || []).slice().sort((a, b) => b.views - a.views).slice(0, 20);
    if (sort === 'time') list.sort((a, b) => a.o - b.o);
    for (const c of list) {
      const th = mk('span', 'width:64px;height:36px;border-radius:4px;background:#2c2c32;position:relative;overflow:hidden;display:block');
      if (c.thumb) { const img = mk('img', 'width:100%;height:100%;object-fit:cover;display:block'); img.loading = 'lazy'; img.alt = ''; img.src = c.thumb.replace(/-\d+x\d+\.jpg$/, '-260x147.jpg'); img.onerror = () => { if (img.src !== c.thumb) img.src = c.thumb; else img.remove(); }; th.appendChild(img); }
      th.appendChild(mk('span', 'position:absolute;right:2px;bottom:2px;font-size:10px;line-height:1;background:rgba(0,0,0,.78);padding:2px 3px;border-radius:2px;color:#fff', fmt(c.len)));
      const title = cell('display:flex;flex-direction:column');
      const t1 = mk('span', 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis', c.title || '—'); t1.title = c.title || ''; title.appendChild(t1);
      const views = () => { const v = mk('span', 'display:inline-flex;align-items:center;gap:3px;color:#5ff0dc'); v.innerHTML = ICON.play; v.append(fmtViews(c.views)); v.title = tr('colViewsClip'); return v; };
      if (mode !== 'md') { const t2 = mk('span', 'color:#adadb8;font-size:12px;display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums', fmt(c.o)); if (mode === 'xs') t2.appendChild(views()); title.appendChild(t2); }
      const cells = [th, title];
      if (mode === 'md') cells.push(cell(NUM + ';color:#dedee3', fmt(c.o)));
      if (mode !== 'xs') { const v = cell(NUM + ';display:flex;justify-content:flex-end'); v.appendChild(views()); cells.push(v); }
      cells.push(clipLink(c));
      addRow(rowOf(cells), c.o, c.end, () => { seekTo(c.o, 'list clip ' + (c.slug || c.id)); toast(tr('toClip', c.title.slice(0, 30), fmt(c.o))); }, c.o);
    }
  } else {
    const sort = sortOf('peaks', 'rate');
    const known = d.dens.reduce((c, v) => c + (v != null ? 1 : 0), 0);
    const busy = twitchWaiting() ? tr('twitchBusy') : known < d.dens.length && !(d.recording && known >= d.dens.length - 1) ? tr('loading', Math.floor((known / d.dens.length) * 100)) : nextScreen(d) >= 0 ? tr('recounting') : peaks.some((p) => !p.refined && !p.failed) ? tr('refining') : (() => { const st = detailStats(d); return st.left > 0 && detailOn() ? tr('detailing', st.pct) : ''; })();
    const pending = !!busy || detailStats(d).left > 0; // 0.20.0
    desc.textContent = tr('tipTabPeaks', peaks.length || 10) + (busy ? tr('sep') + busy : (peaks.some((p) => !p.exact) ? tr('sep') + tr('estNote') : '')) + (pending ? tr('sep') + tr('mayChange') : '') + (peaks.some((p) => p.failed) ? tr('sep') + tr('notMeasured', peaks.filter((p) => p.failed).length) : ''); // 0.22.3
    const freshNote = () => { if (d.recording) body.appendChild(mk('div', 'grid-column:1/-1;padding:8px 12px;color:#adadb8;font-size:11px', tr('freshNote'))); };
    const hc = [colHead('rate', '#', tr('colRank'), sort === 'rate' ? '' : sort), colHead('time', tr('colTime'), tr('colTimePeak'), sort, { right: true }), colHead('rate', tr('colRate'), tr('colRateTip'), sort, { right: true })];
    if (mode === 'md') { const w = cell('white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center', tr('colWord')); w.title = tr('colWordTip'); hc.push(w); }
    hc.push(colHead('clips', '', tr('colClipsTip'), sort, { right: true, html: ICON.clip }));
    if (mode !== 'xs') hc.push(colHead('views', '', tr('colViewsTip'), sort, { right: true, html: ICON.play }));
    hc.push(cell()); head(hc);
    if (!peaks.length) { body.appendChild(mk('div', 'grid-column:1/-1;padding:10px 12px;color:#adadb8', tr('none'))); freshNote(); paintRows(); return; }
    const marks = marksOf(d).length, st = new Map(peaks.map((p) => [p, clipStats(p)]));
    const list = peaks.slice();
    if (sort === 'clips') list.sort((a, b) => st.get(b).n - st.get(a).n || st.get(b).views - st.get(a).views || a.rank - b.rank);
    else if (sort === 'views') list.sort((a, b) => st.get(b).views - st.get(a).views || a.rank - b.rank);
    else if (sort === 'time') list.sort((a, b) => a.jump - b.jump);
    const maxRate = Math.max(...peaks.map((p) => p.rate), 1);
    for (const p of list) {
      const on = p.rank <= marks && S.show.marks;
      const badge = cell(`width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;${p.rank === 1 && on ? 'background:#ffd24d;color:#222' : on ? 'background:#9147ff;color:#fff' : 'background:rgba(255,255,255,.14);color:#dedee3'}`, String(p.rank));
      const rate = cell('position:relative;display:flex;align-items:center;justify-content:flex-end;height:22px;padding-right:6px;border-radius:3px;overflow:hidden');
      rate.append(mk('span', `position:absolute;left:0;top:3px;bottom:3px;width:${Math.max(3, Math.round((p.rate / maxRate) * 100))}%;background:rgba(145,71,255,.34);border-radius:3px`), mk('span', 'position:relative;' + NUM, (p.exact ? '' : tr('approx')) + p.rate));
      rate.title = tr('perMin', p.rate, p.exact);
      const s = st.get(p), num = (v, tip) => { const c = cell(NUM + ';color:' + (s.n ? '#5ff0dc' : '#55555d'), s.n ? v : '–'); c.title = tip; return c; };
      const tcell = cell(NUM, fmt(p.jump)); tcell.title = tr('timeTip', (p.fine ? '' : tr('approxT')) + fmt(p.edge), fmt(p.top), S.lead); // 0.20.1: 頂点 = 山の頂上
      const cells = [badge, tcell, rate];
      if (mode === 'md') { const w = cell('white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#dedee3;text-align:center'); if (p.word) { w.appendChild(wordNode(p.word, true)); w.title = tr('topCmt') + ': ' + wordsText(p.words); } else if (p.failed) { w.textContent = tr('notMeasuredCell'); w.style.color = '#8a8a95'; w.title = tr('notMeasuredTip'); } cells.push(w); }
      cells.push(num(String(s.n), tr('colClipsTip')));
      if (mode !== 'xs') cells.push(num(fmtViews(s.views), tr('colViewsTip')));
      cells.push(s.n ? (() => { const tc = clipsNear(p.from, p.t + 60).sort((a, b) => b.views - a.views)[0]; return clipLink(tc, tr('openTopClip', tc.title.slice(0, 30))); })() : cell());
      const pr = rowOf(cells); if (isSeen(d, p)) pr.style.opacity = '.5';
      addRow(pr, Math.min(p.jump, p.from), p.t + 60, () => { markSeen(d, p); seekTo(p.jump, `list #${p.rank}`); toast(tr('toPeak', p.rank, fmt(p.jump))); }, p.jump);
    }
    freshNote();
  }
  body.scrollTop = scroll;
  paintRows();
}
// 0.8.0: 一覧の中の「表示の設定」(⚙ で開き、← で一覧に戻る)。見ながら変えたいものだけ置く。キー・言語・データはアイコンの設定画面
function fillSettings(panel) {
  S.listRows = []; panel.dataset.filled = '1';
  const inner = panel.querySelector('.hm-in'); inner.textContent = '';
  const top = mk('div', 'flex:none;display:flex;align-items:center;gap:8px;padding:10px 10px 8px;cursor:move;user-select:none');
  top.title = tr('moveTip');
  top.addEventListener('pointerdown', (e) => { if (e.target === top) dragGeom(panel, e, 'move'); });
  top.addEventListener('dblclick', (e) => { if (e.target === top) { stop(e); resetGeom(panel); } });
  const back = iconBtn(ICON.back, tr('backToList'), () => { S.listView = 'list'; fillList(panel, S.data); });
  const x = iconBtn(ICON.close, tr('close'), () => panel.remove()); x.style.marginLeft = 'auto';
  top.append(back, mk('span', 'font-weight:600;pointer-events:none', tr('settingsTitle')), x);
  inner.appendChild(top);
  const body = mk('div', 'flex:1 1 auto;min-height:0;overflow:auto;padding:2px 14px 12px;border-top:1px solid rgba(255,255,255,.08);scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent');
  inner.appendChild(body);
  const row = (label, ...ctl) => { const r = mk('div', 'display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.05)'); r.append(mk('span', 'flex:1;min-width:0', label), ...ctl); body.appendChild(r); return r; };
  // 0.12.0: 項目名の横の「?」。マウスを乗せると説明、押すと下に説明を開く・閉じる
  const help = (r, text) => {
    const q = mk('span', 'display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:6px;border:1px solid #6b6b75;border-radius:50%;font-size:10px;line-height:1;color:#adadb8;cursor:pointer;vertical-align:1px', '?');
    q.title = text; q.setAttribute('role', 'button'); q.setAttribute('aria-label', tr('helpOpen'));
    const box = mk('div', 'display:none;padding:0 0 8px;color:#adadb8;font-size:11px;line-height:1.5;border-bottom:1px solid rgba(255,255,255,.05)', text);
    q.addEventListener('click', (e) => { stop(e); const open = box.style.display === 'none'; box.style.display = open ? '' : 'none'; r.style.borderBottom = open ? 'none' : '1px solid rgba(255,255,255,.05)'; });
    r.firstChild.title = ''; r.firstChild.appendChild(q); r.after(box); return r;
  };
  const sw = (on, fn, label) => {
    const s = mk('span', `flex:none;width:32px;height:18px;border-radius:9px;position:relative;cursor:pointer;background:${on ? '#9147ff' : '#3a3a40'}`);
    s.appendChild(mk('span', `position:absolute;top:2px;${on ? 'right:2px' : 'left:2px'};width:14px;height:14px;border-radius:50%;background:${on ? '#fff' : '#bbb'}`));
    s.setAttribute('role', 'switch'); s.setAttribute('aria-checked', String(on)); s.setAttribute('aria-label', label); s.tabIndex = 0;
    s.addEventListener('click', (e) => { stop(e); fn(!on); });
    return s;
  };
  const sel = (val, opts, fn, label) => {
    const s = mk('select', 'flex:none;max-width:170px;background:#26262c;color:#efeff1;border:1px solid #3a3a40;border-radius:4px;padding:2px 4px;font:inherit;font-size:12px;cursor:pointer');
    for (const [v, t] of opts) { const o = mk('option', '', t); o.value = String(v); s.appendChild(o); }
    s.value = String(val); s.setAttribute('aria-label', label); s.addEventListener('change', () => fn(s.value));
    return s;
  };
  const slider = (val, lo, hi, live, save, label, show = (n) => n + '%') => {
    const w = mk('span', 'flex:none;display:flex;align-items:center;gap:8px');
    const r = mk('input', 'width:120px;accent-color:#9147ff;cursor:pointer'); r.type = 'range'; r.min = lo; r.max = hi; r.step = 5; r.value = val; r.setAttribute('aria-label', label);
    const v = mk('span', 'min-width:44px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:#adadb8;font-size:12px', show(val));
    r.addEventListener('input', () => { v.textContent = show(Number(r.value)); live(Number(r.value)); });
    r.addEventListener('change', () => save(Number(r.value)));
    w.append(r, v); return w;
  };
  const setShow = (k, on) => chrome.storage.local.set({ show: Object.assign({}, S.show, { [k]: on }) });
  help(row(tr('heat'), sw(S.show.heat, (on) => setShow('heat', on), tr('heat'))), tr('helpHeat'));
  const mc = sel(S.markCount, [3, 5, 10].map((n) => [n, tr('places', n)]), (v) => chrome.storage.local.set({ markCount: Number(v) }), tr('marks')); mc.disabled = !S.show.marks;
  help(row(tr('marks'), mc, sw(S.show.marks, (on) => setShow('marks', on), tr('marks'))), tr('helpMarks'));
  help(row(tr('clipsMark'), sw(S.show.clips, (on) => setShow('clips', on), tr('clipsMark'))), tr('helpClips'));
  help(row(tr('hover'), sw(S.show.hover, (on) => setShow('hover', on), tr('hover'))), tr('helpHover'));
  help(row(tr('rise'), sw(S.show.rise, (on) => setShow('rise', on), tr('rise'))), tr('riseTip'));
  const sc = mk('button', 'flex:none;background:#26262c;color:#efeff1;border:1px solid #3a3a40;border-radius:4px;padding:1px 8px;font:inherit;font-size:12px;cursor:pointer', tr('seenClear'));
  sc.addEventListener('click', (e) => { stop(e); if (S.data) { S.data.seen = []; S.version++; scheduleSave(); } toast(tr('seenCleared')); });
  help(row(tr('seen'), sc, sw(S.show.seen, (on) => setShow('seen', on), tr('seen'))), tr('helpSeen'));
  help(row(tr('heatAlpha'), slider(S.heatAlpha, 20, 100, (n) => { S.heatAlpha = n; applyHeatAlpha(); }, (n) => chrome.storage.local.set({ heatAlpha: n }), tr('heatAlpha'))), tr('helpHeatAlpha'));
  { // 0.16.0: 山の色 (5 色＋自由に選ぶ)
    const COLORS = ['#9147ff', '#3d8bff', '#2ecc71', '#ff9f1a', '#e8e8ee'], w = mk('span', 'flex:none;display:flex;align-items:center;gap:5px');
    const pick = mk('input', 'width:22px;height:20px;padding:0;border:1px solid #3a3a40;border-radius:4px;background:transparent;cursor:pointer'); pick.type = 'color'; pick.value = S.hillColor; pick.title = tr('colorCustom'); pick.setAttribute('aria-label', tr('colorCustom'));
    const sw = [];
    const mark = () => { for (const b of sw) b.style.outline = b.dataset.c === S.hillColor ? '2px solid #fff' : 'none'; pick.style.outline = COLORS.includes(S.hillColor) ? 'none' : '2px solid #fff'; };
    const set = (c) => { S.hillColor = c; mark(); const zp = document.getElementById(ZOOM_ID); if (zp) drawZoom(zp); chrome.storage.local.set({ hillColor: c }); };
    COLORS.forEach((c, k) => { const b = mk('span', `display:inline-block;width:16px;height:16px;border-radius:50%;background:${c};cursor:pointer;outline-offset:1px`); b.dataset.c = c; b.title = tr('colorNames')[k]; b.setAttribute('role', 'button'); b.setAttribute('aria-label', tr('colorNames')[k]); b.addEventListener('click', (e) => { stop(e); set(c); }); sw.push(b); w.appendChild(b); });
    pick.addEventListener('input', () => set(pick.value.toLowerCase()));
    for (const t of ['pointerdown', 'mousedown', 'click']) pick.addEventListener(t, (e) => e.stopPropagation());
    w.appendChild(pick); mark();
    help(row(tr('hillColor'), w), tr('helpHillColor'));
  }
  help(row(tr('listAlpha'), slider(S.listAlpha, 40, 100, (n) => { S.listAlpha = n; setListBg(panel); }, (n) => chrome.storage.local.set({ listAlpha: n }), tr('listAlpha'))), tr('helpListAlpha'));
  help(row(tr('lead'), slider(S.lead, 0, 60, (n) => { S.lead = n; S.peaksVer = -1; S.version++; }, (n) => chrome.storage.local.set({ lead: n }), tr('leadTip'), (n) => tr('leadShort', n))), tr('leadTip'));
  help(row(tr('detailMode'), sel(S.detailMode, [['auto', tr('detailAuto')], ['button', tr('detailButton')]], (v) => chrome.storage.local.set({ detailMode: v }), tr('detailMode'))), tr('detailModeTip'));
  help(row(tr('listFont'), sel(S.listFont, [['s', tr('font_s')], ['m', tr('font_m')], ['l', tr('font_l')]], (v) => chrome.storage.local.set({ listFont: v }), tr('listFont'))), tr('helpFont'));
  const rb = mk('button', 'margin-top:12px;background:#26262c;color:#efeff1;border:1px solid #3a3a40;border-radius:4px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer', tr('resetList'));
  rb.addEventListener('click', (e) => { stop(e); resetGeom(panel); toast(tr('listReset')); });
  body.appendChild(rb);
  body.appendChild(mk('div', 'padding-top:10px;color:#8a8a95;font-size:11px', tr('moreInPopup')));
}
function iconBtn(html, tip, fn) {
  const b = mk('span', 'flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:4px;cursor:pointer;color:#adadb8');
  b.innerHTML = html; b.title = tip; b.setAttribute('role', 'button'); b.setAttribute('aria-label', tip);
  b.addEventListener('mouseenter', () => { b.style.background = 'rgba(255,255,255,.1)'; b.style.color = '#efeff1'; });
  b.addEventListener('mouseleave', () => { b.style.background = ''; b.style.color = '#adadb8'; });
  b.addEventListener('click', (e) => { stop(e); fn(); });
  return b;
}
function applyHeatAlpha() { const zp = document.getElementById('tw-chat-heatmap-zoom'); if (zp) for (const q of zp.querySelectorAll('.za, .zl')) q.style.opacity = String(S.heatAlpha / 100); }
function applyFont(panel) { const inner = panel.querySelector('.hm-in'); if (inner) inner.style.zoom = String(FONT[S.listFont] || 1); }
// 今の再生位置が入っている行: 左に黄色の線と薄い黄色。マウスを乗せた行は少し明るく
function paintRow(row) {
  const cur = row.dataset.cur === '1', hov = row.dataset.hover === '1';
  row.style.background = hov ? 'rgba(255,255,255,.08)' : cur ? 'rgba(255,210,77,.12)' : '';
  row.style.boxShadow = cur ? 'inset 3px 0 #ffd24d' : '';
}
function paintRows() {
  const v = document.querySelector('.video-player video') || document.querySelector('video'); const t = v ? v.currentTime : -1;
  for (const r of S.listRows || []) { const on = t >= r.start && t < r.end ? '1' : ''; if ((r.row.dataset.cur || '') !== on) { if (on) r.row.dataset.cur = on; else delete r.row.dataset.cur; paintRow(r.row); } }
}
// 一覧の外を押したら閉じる。Esc でも閉じる
document.addEventListener('pointerdown', (e) => { const p = document.getElementById(LIST_ID); if (p && !p.contains(e.target) && !(e.target.closest && e.target.closest('#' + BTN_ID))) p.remove(); }, true);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const p = document.getElementById(LIST_ID); if (p) { p.remove(); e.stopPropagation(); } } }, true);
