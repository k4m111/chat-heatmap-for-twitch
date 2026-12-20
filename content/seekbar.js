// Chat Heatmap for Twitch: Twitch のシークバーまわり (再生位置の移動・印の説明・マウスを乗せたときの表示)。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

// ---- 再生位置を動かす (ページ側の seek.js に頼む) ----
function seekTo(t, why) {
  window.dispatchEvent(new CustomEvent('tw-heatmap-seek', { detail: JSON.stringify({ t }) }));
  log(`seek to ${fmt(t)} (${why})`);
}
function toast(text) {
  const host = document.querySelector('.video-player'); if (!host) return;
  let el = host.querySelector('#tw-chat-heatmap-toast');
  if (!el) {
    el = document.createElement('div'); el.id = 'tw-chat-heatmap-toast';
    el.style.cssText = 'position:absolute;left:50%;top:12%;transform:translateX(-50%);z-index:50;pointer-events:none;background:rgba(0,0,0,.75);color:#fff;font:13px/1.4 sans-serif;padding:6px 12px;border-radius:6px;white-space:nowrap';
    host.appendChild(el);
  }
  el.textContent = text; el.style.display = '';
  clearTimeout(S.toastTimer); S.toastTimer = setTimeout(() => { el.style.display = 'none'; }, 1800);
}

// ---- 描画 ----
function hide() { doSave(); removeListUi(); if (typeof liftRow === 'function') liftRow(null); if (S.top) { S.top.remove(); S.top = null; } if (S.el) { S.el.remove(); S.el = null; S.sig = ''; } }

function ensureEl(seek) {
  const parent = seek.parentElement;
  if (!parent) return null;
  if (S.el && S.el.isConnected && S.el.parentElement === parent) return S.el;
  hide();
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const el = document.createElement('div');
  el.id = 'tw-chat-heatmap';
  el.style.cssText = `position:absolute;pointer-events:none;height:${H}px;z-index:1;`;
  // 0.17.0: 旧ヒートマップ (山・印・クリップ) はなくした。山はシークバーに埋め込んだ拡大表示だけ
  el.innerHTML = `<span class="lbl" style="position:absolute;left:0;top:-34px;display:none;font:11px/1 sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000;white-space:nowrap;pointer-events:none;z-index:2"></span>`
    + `<div class="prog" style="position:absolute;left:0;bottom:-1px;width:100%;height:2px;background:rgba(255,255,255,.18);display:none"><div class="bar" style="height:100%;width:0;background:#9147ff;transition:width .4s"></div></div>`
    + `<span class="hov" style="position:absolute;top:${H - 5}px;display:none;font:10px/1 sans-serif;color:#fff;background:rgba(0,0,0,.6);padding:2px 4px;border-radius:3px;white-space:nowrap"></span>`;
  parent.appendChild(el);
  // 0.3.3: 「毎分 N 件」は、Twitch のプレビュー (z-index 2000) より手前に出すため、プレーヤーの一番上の層に置く
  const hovEl = el.querySelector('.hov'), vp = seek.closest('.video-player');
  if (vp) { const layer = document.createElement('div'); layer.id = 'tw-chat-heatmap-top'; layer.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2001;'; layer.appendChild(hovEl); vp.appendChild(layer); S.top = layer; } else S.top = null;
  S.hovEl = hovEl;
  S.el = el; S.sig = '';
  return el;
}

function showTip(el, p, x, inZoom) {
  const tip = el.querySelector('.tip');
  tip.textContent = '';
  const head = document.createElement('span');
  head.textContent = tr('peakHead', p.rank, fmt(p.top), p.rate, p.exact); // 0.20.1: 山の頂上の時刻
  tip.appendChild(head);
  if (p.words && p.words.length) { // 0.12.0: 「最多コメント」の見出しと、上位 3 つまで
    const w = document.createElement('div'); w.style.cssText = 'margin-top:2px;color:#dedee3';
    w.appendChild(Object.assign(document.createElement('span'), { textContent: tr('topCmt') + ' ' })).style.color = '#adadb8';
    p.words.forEach((x, k) => { if (k) w.appendChild(document.createTextNode(' · ')); w.appendChild(wordCount(x, 18)); });
    tip.appendChild(w);
  }
  // 0.2.1: 印の真上に出すが、プレイヤーの端からはみ出さないようにずらす (全画面で左端の印が見切れていた)
  // 0.4.0: その盛り上がりの間に作られたクリップの数
  const nc = clipsNear(p.from, p.t + 60).length;
  if (nc) { const c = document.createElement('span'); c.style.cssText = 'margin-left:8px;color:#5ff0dc'; c.textContent = tr('clipsN', nc); head.after(c); } // 0.12.0: 1 行目 (最多コメントの行の前) に出す
  // 0.9.0: どこから再生されるか (盛り上がり始めの S.lead 秒前)。山の上り坂も塗る
  const pf = document.createElement('div'); pf.style.cssText = 'color:#ffd24d;margin-top:2px'; pf.textContent = tr('playFrom', fmt(p.jump), S.lead, (p.fine ? '' : tr('approxT')) + fmt(p.edge)); tip.appendChild(pf);
  tip.appendChild(Object.assign(document.createElement('div'), { textContent: tr('copyTip') })).style.cssText = 'color:#8a8a95;font-size:11px;margin-top:2px';
  placeTip(el, tip, x);
}
function placeTip(el, tip, x) {
  tip.style.display = '';
  const w = tip.offsetWidth, er = el.getBoundingClientRect();
  const pr = (document.querySelector('.video-player') || document.body).getBoundingClientRect();
  const minL = pr.left - er.left + 4, maxL = pr.right - er.left - w - 4;
  tip.style.left = Math.max(minL, Math.min(maxL, x - w / 2)) + 'px';
}
function stop(e) { e.stopPropagation(); e.preventDefault(); }

function render(seek, dur) {
  const d = S.data; if (!d) return;
  const el = ensureEl(seek); if (!el) return;
  attachHover(seek);
  updateLabel(el, d);
  const pr = seek.parentElement.getBoundingClientRect();
  const bar = seek.querySelector('.seekbar-bar') || seek;
  const sr = seek.getBoundingClientRect(), br = bar.getBoundingClientRect();
  const W = Math.round(sr.width);
  const sig = [S.version, W, Math.round(dur), Math.round(sr.left - pr.left), Math.round(br.top - pr.top)].join('|');
  if (sig === S.sig) return;
  S.sig = sig;
  el.style.left = (sr.left - pr.left) + 'px';
  el.style.width = W + 'px';
  el.style.top = (br.top - pr.top - H - 2) + 'px';

  const n = d.dens.length;
  const known = d.dens.reduce((c, x) => c + (x != null ? 1 : 0), 0);
  const loading = known < n && !(d.recording && known >= n - 1), pg = el.querySelector('.prog'); // 0.5.0: 取得中は山の下に細い線
  pg.style.display = loading ? '' : 'none'; pg.firstChild.style.width = Math.floor((known / n) * 100) + '%';
}

// ---- シークバーにマウスを乗せた場所の「毎分 N 件」 ----
// 区間ごとの値は「その区間の最初の約 60 件が何秒に収まったか」からの見積もり。0.3.0 から、マウスを止めた区間は
// 全部数え直して実数にする (数え直すまでは「約」を付ける)
function binRange(d, i) { const start = i * d.binSec; return { start, end: Math.min((i + 1) * d.binSec, d.length) }; }
function canCount(d, i) { const { start, end } = binRange(d, i); return end - start >= 10 && !(d.recording && end > d.length - RECENT_SEC); }
async function countBin(d, i, why) {
  if (S.counting || !d.exact || d.exact[i] != null || !canCount(d, i) || Date.now() < S.pauseUntil) return;
  const { start, end } = binRange(d, i);
  S.counting = true; S.countingBin = i; if (why !== 'screen' && why !== 'detail') updateHover();
  try {
    const r = await send({ type: 'count', videoId: d.id, start, end, edge: d.length, maxPages: 300 });
    S.requests += r.pages || 0;
    if (S.data !== d) return;
    if (r.error) { S.pauseUntil = Math.max(S.pauseUntil, Date.now() + 10000); log(`count error at ${fmt(start)}: ${r.error}`); return; }
    if (r.stale) { S.pauseUntil = Math.max(S.pauseUntil, Date.now() + 30000); log(`count postponed at ${fmt(start)}: Twitch returned an old answer`); return; }
    if (r.complete) {
      const before = Math.round((d.dens[i] || 0) * 60);
      d.exact[i] = r.count; d.dens[i] = r.count / (end - start); d.at[i] = d.length;
      if (r.hist && d.fine) d.fine[i] = r.hist;
      S.version++; scheduleSave();
      if (why !== 'screen' && why !== 'detail') log(`counted ${fmt(start)}-${fmt(end)}: ${r.count} comments, ${Math.round(d.dens[i] * 60)}/min (estimate was ${before}/min, ${r.pages} requests)`);
      else S.screened = (S.screened || 0) + 1;
    } else {
      // 0.11.0: 数え切れなかったら、最初の 1 ページの見積もりではなく、途中まで数えた分から出す
      d.exact[i] = -1;
      if (r.covered - start >= 30) { d.dens[i] = r.count / (r.covered - start); d.at[i] = d.length; S.version++; scheduleSave(); }
      log(`count gave up at ${fmt(start)}: more than ${r.pages} pages; using ${r.count} comments in the first ${Math.round(r.covered - start)}s`);
    }
  } finally { S.counting = false; S.countingBin = -1; updateHover(); }
}
// 0.9.0: マウスのある山の「盛り上がり始め」と頂点。印の盛り上がり (細かく測ったもの) はその値、ほかは大まかな区間から見積もる
function hillAt(d, i) {
  if (S.hillVer !== S.version || S.hillData !== d) {
    const raw = fillGaps(d.dens.slice()); S.hillRaw = raw; S.hillSm = raw ? smooth3(raw) : null; S.hillTops = raw ? hillTops(S.hillSm) : [];
    S.hillVer = S.version; S.hillData = d;
  }
  const sm = S.hillSm, tops = S.hillTops; if (!sm || !(i >= 0 && i < sm.length) || !tops.length) return null;
  // 0.11.0: マウスのある区間が入っている山 (隣の山との境目は、間の一番低い所)。頂点から 15 分より離れていたら出さない
  let j = 0; while (j < tops.length - 1 && i > tops[j].hi) j++;
  const k = tops[j].k; if (i < tops[j].lo || i > tops[j].hi || Math.abs(i - k) * d.binSec > 900) return null;
  // 印の盛り上がりは、印の説明・飛び先と同じ値を使う (細かく測る前は大まかな値)
  const p = peaksOf(d).find((q) => Math.abs(q.i - k) <= 1);
  if (p) return { edge: p.edge, peak: p.top, approx: !p.fine, k: p.i }; // 0.20.1: 「頂点まで」は山の頂上 (印と同じ)
  const f = d.refined && d.refined[k]; // 0.9.1: マウスを止めて細かく測った山
  if (f && !f.failed && f.v === REFINED_V) return { edge: f.jump + LEAD, peak: f.t, approx: false, k };
  const ar = approxRise(S.hillRaw, k, d.binSec);
  return { edge: ar.edge, peak: ar.peak, approx: true, k };
}
// 0.11.0: 山として扱う頂点。全体の中央値の 1.3 倍以上で、隣の谷 (どちらか高い方) より 15% 以上高いもの。
// それより低い出っ張りは山にせず、隣の山の一部にする。返すのは頂点と、その山の範囲 (隣の山との間の一番低い所まで)
function hillTops(sm) {
  const n = sm.length, pos = sm.filter((x) => x > 0).sort((a, b) => a - b), med = pos.length ? pos[pos.length >> 1] : 0;
  const ks = [];
  for (let k = 0; k < n; k++) {
    const v = sm[k]; if (!(v > 0) || v < med * 1.3 || (k > 0 && sm[k - 1] > v) || (k < n - 1 && sm[k + 1] >= v)) continue;
    let lm = v, rm = v;
    for (let j = k - 1; j >= 0 && k - j <= 10 && sm[j] <= v; j--) lm = Math.min(lm, sm[j]);
    for (let j = k + 1; j < n && j - k <= 10 && sm[j] <= v; j++) rm = Math.min(rm, sm[j]);
    const ref = k === 0 ? rm : k === n - 1 ? lm : Math.max(lm, rm);
    if (v >= 1.15 * ref) ks.push(k);
  }
  const lowest = (from, to) => { let m = from + 1; for (let j = from + 1; j < to; j++) if (sm[j] < sm[m]) m = j; return Math.min(m, to - 1); };
  return ks.map((k, x) => ({ k, lo: x ? lowest(ks[x - 1], k) + 1 : 0, hi: x < ks.length - 1 ? lowest(k, ks[x + 1]) : n - 1 }));
}
// 0.11.0: まだ細かく測っていない山の盛り上がり始め (区間単位の見積もり)。細かく測るときと同じ考え方で、
// 頂点の区間から前へ、頂点の半分以上の区間が続く所まで (最大 RISE_BACK 秒)
function approxRise(raw, k, B) {
  let kk = k; for (const j of [k - 1, k + 1]) if (j >= 0 && j < raw.length && raw[j] > raw[kk]) kk = j;
  const half = raw[kk] * 0.5; let e = kk, run = 0;
  for (let j = kk - 1; j >= 0 && (kk - j) * B <= RISE_BACK; j--) { if (raw[j] >= half) { e = j; run = 0; } else if ((run += B) >= RISE_GAP) break; }
  return { edge: e * B, peak: (kk + 0.5) * B };
}
function drawRise(h) { // 0.17.0: Twitch のシークバーに乗せた山の上り坂を、埋め込みの山に塗る
  const p = document.getElementById('tw-chat-heatmap-zoom'), z = S.zoom; if (!p || !z) return;
  const hl = p.querySelector('.zhl'); if (!hl) return;
  if (!h || !S.show.rise) { if (!S.zoomHit) hl.style.display = 'none'; return; }
  const W = p.querySelector('.zg').getBoundingClientRect().width, X = (t) => ((t - (z.center - z.span / 2)) / z.span) * W;
  const x0 = X(h.edge), x1 = X(Math.max(h.edge, h.peak)); // 0.20.1: 頂上が黄色の線より前でも、範囲を逆向きに塗らない
  hl.setAttribute('x', Math.min(x0, x1).toFixed(1)); hl.setAttribute('width', Math.max(2, Math.abs(x1 - x0)).toFixed(1)); hl.style.display = '';
}
// 追っかけ再生は Twitch の時刻に合わせて「-」。0.21.0: 山の下の時刻を押すと、配信開始から・時計の時刻に切り替わる
// 0.21.1: 配信のアーカイブなら、追っかけ再生でなくても「配信開始から ⇔ 時計の時刻」を切り替えられる。day: 時計の時刻に日付も付ける (札用)
const canClock = () => !!(S.data && Date.parse(S.data.createdAt || '') && (S.data.btype === 'ARCHIVE' || S.data.recording));
const canSwitch = () => !!S.negTime || canClock();
const tMode = () => S.negTime ? S.timeMode : (S.timeMode === 'clock' && canClock() ? 'clock' : 'start');
const fmtAt = (t, day) => {
  const m = tMode();
  if (m === 'clock') {
    const c = S.data && Date.parse(S.data.createdAt || ''); if (!c) return fmt(t);
    const dt = new Date(c + t * 1000), hms = dt.toLocaleTimeString('en-GB', { hour12: false });
    return day ? `${dt.getMonth() + 1}/${dt.getDate()} ${hms}` : hms;
  }
  return m === 'live' ? '-' + fmt(S.dur - t) : fmt(t);
};
function cycleTime() {
  if (!canSwitch()) return;
  if (S.negTime) S.timeMode = TIME_MODES[(TIME_MODES.indexOf(S.timeMode) + 1) % TIME_MODES.length];
  else S.timeMode = tMode() === 'clock' ? 'start' : 'clock';
  chrome.storage.local.set({ timeMode: S.timeMode }); log('time mode ' + S.timeMode);
  const zp = document.getElementById('tw-chat-heatmap-zoom'); if (zp) drawZoom(zp);
}
function riseText(h, t) {
  const st = (h.approx ? tr('approxT') : '') + fmtAt(h.edge, true);
  const dt = h.peak - t;
  return tr('riseInfo', st, Math.abs(dt) < 5 ? 0 : dt > 0 ? 1 : -1, fmt(Math.abs(dt))) + (h.measuring ? tr('measuring') : '') + tr('shiftHint');
}
function updateHover() {
  const el = S.el, d = S.data, seek = S.seekEl; if (!el || !d || !seek || S.hoverX == null || !(S.dur > 0)) return;
  const hov = S.hovEl; if (!hov) return;
  const r = seek.getBoundingClientRect(); const x = S.hoverX;
  const t = (x / r.width) * S.dur, i = Math.floor(t / d.binSec); const v = d.dens[i];
  let h = null;
  if (v != null && S.show.rise) {
    const keep = S.hill && S.hill.d === d ? S.hill : null, pad = (6 / r.width) * S.dur;
    if (keep && t >= keep.edge - pad && t <= Math.max(keep.edge, keep.peak) + pad) h = keep.ver === S.version ? keep : (hillAt(d, keep.k) || keep);
    else h = hillAt(d, i);
  }
  if (h) { h.d = d; h.ver = S.version; h.measuring = S.riseBusy === h.k; }
  S.hill = h;
  drawRise(h);
  if (!S.show.hover || v == null) { hov.style.display = 'none'; return; }
  const pt = previewTime(); if (pt && S.negTime !== pt.neg) { S.negTime = pt.neg; const zp = document.getElementById('tw-chat-heatmap-zoom'); if (zp) zp.dataset.ver = ''; } // 0.21.0: 「-」かどうかが分かったら、山の時刻も描き直す
  const ex = d.exact && d.exact[i];
  const mr = minuteAt(d, t) || { n: Math.round(v * 60), exact: ex != null && ex >= 0 }; // 0.20.0
  hov.textContent = tr('perMin', mr.n, mr.exact) + partOf(d, t, mr.n) + (S.counting && S.countingBin === i ? tr('counting') : '') + (h ? riseText(h, t) : '');
  hov.style.display = '';
  placeHov(hov, x, r.width);
  // Twitch のプレビューは、マウスの動きのあとで描き直されるので、次の描画でもう一度合わせる
  cancelAnimationFrame(S.hovRaf); S.hovRaf = requestAnimationFrame(() => { if (S.hoverX === x) placeHov(hov, x, r.width); });
  return i;
}
// 0.3.3: 「毎分 N 件」は、Twitch のプレビュー (サムネイルの下の時刻) の右横に出す。プレビューが見つからないとき (作りが変わったときなど) は、0.2.1 と同じくシークバーの高さでカーソルの横
function previewTime() {
  const seek = S.seekEl; if (!seek) return null;
  const st = seek.getBoundingClientRect();
  const root = seek.closest('.video-player') || document;
  // アーカイブ: サムネイル付きのカード (ScBalloonWrapper)。追っかけ再生: 時刻だけの小さな札 (pill--)
  for (const b of root.querySelectorAll('[class*="ScBalloonWrapper"], [class*="pill--"]')) {
    let lift = Number(b.dataset.twHmLift || 0); for (let q = b; q && q !== root; q = q.parentElement) lift += Number((q.dataset && q.dataset.twHmRow) || 0); // 0.21.0: 時刻の行と一緒にずらした分も戻して判定 (山を高くすると見つからなくなっていた)
    const br = b.getBoundingClientRect(); if (br.width < 30 || br.bottom + lift < st.top - 80 || br.bottom + lift > st.bottom + 4) continue;
    for (const p of b.querySelectorAll('p')) { if (/^-?\d{1,2}:\d{2}(:\d{2})?$/.test(p.textContent.trim())) { const pr = p.getBoundingClientRect(); if (pr.width > 0) return { pr, br, b, neg: p.textContent.trim().startsWith('-') }; } }
  }
  return null;
}
// 0.3.3: Twitch のプレビューの下の段 (時刻) は山に重なっていて、マウスの位置の縦線と点が隠れる。
// プレビューを山の上の端まで持ち上げる (YouTube と同じ並び: サムネイル → 時刻 → 山 → シークバー)。Twitch の位置合わせ (transform) とは別の translate を使う
function liftCard(t) {
  const b = t.b, el = S.el; if (!b || !el) return t;
  const cur = Number(b.dataset.twHmLift || 0), zp = document.getElementById('tw-chat-heatmap-zoom'), heatTop = (zp && zp.dataset.mode === 'dock' && zp.getBoundingClientRect().height ? zp : el).getBoundingClientRect().top - 19; // 盛り上がりの印 (山の上 17px) も隠さない
  const need = Math.max(0, Math.ceil(t.br.bottom + cur - heatTop));
  if (need === cur) return t;
  b.style.translate = need ? `0 -${need}px` : ''; b.dataset.twHmLift = String(need); S.lifted = b;
  return previewTime() || t;
}
function dropLift() { const b = S.lifted; if (b) { b.style.translate = ''; delete b.dataset.twHmLift; S.lifted = null; } }
function placeHov(hov, x, W) {
  const el = S.el; if (!el) return;
  let t = previewTime();
  if (t) t = liftCard(t);
  const er = (S.top || el).getBoundingClientRect();
  if (t) {
    hov.style.font = '600 12px/1 sans-serif'; hov.style.padding = '3px 5px';
    const w = hov.offsetWidth, hh = hov.offsetHeight;
    // 時刻の右横。プレビューの右端からはみ出すなら、プレビューの右端に寄せる (時刻と重なるならプレビューの上の端)
    let left = t.pr.right - er.left + 8, top = t.pr.top - er.top + (t.pr.height - hh) / 2;
    // 0.3.4: 高さは時刻の段に固定する (0.3.3 は幅が足りないとカードの上へ動き、山をなぞるとちらついた)。
    // 横は時刻の右横。カードの右端を越えてもそのまま (手前の層なので隠れない)。シークバーの右端を越えるときだけ時刻の左横
    if (t.br.width < 150) left = t.br.right - er.left + 6; // サムネイルのない小さな時刻だけのとき: その右外
    const maxL = (S.seekEl ? S.seekEl.getBoundingClientRect().right : t.br.right + w) - er.left - w;
    if (left > maxL) left = (t.br.width < 150 ? t.br.left : t.pr.left) - er.left - 8 - w;
    hov.style.left = left + 'px'; hov.style.top = top + 'px';
    return;
  }
  // プレビューが見つからないとき: 0.2.1 と同じく、シークバーの高さでカーソルの横
  hov.style.font = '10px/1 sans-serif'; hov.style.padding = '2px 4px';
  const elr = el.getBoundingClientRect(); hov.style.top = (elr.top - er.top + H - 5) + 'px';
  const w = hov.offsetWidth;
  hov.style.left = (elr.left - er.left + (x + 16 + w > W ? x - 16 - w : x + 16)) + 'px';
}
const measured = (d, k) => { const f = d.refined && d.refined[k]; return !!(f && (f.failed || f.v === REFINED_V)); };
async function measureHill(d, k, tries) {
  if (S.data !== d || !S.hill || S.hill.k !== k || measured(d, k)) return;
  if (S.refining) { if (tries < 20) S.riseTimer = setTimeout(() => measureHill(d, k, tries + 1), 1000); return; } // 印を測っている途中なら待つ
  S.refining = true; S.riseBusy = k; updateHover();
  try { await refine(d, k, S.key); } finally { S.refining = false; S.riseBusy = -1; }
  updateHover();
}
// 0.9.1: Shift を押しながらシークバーを押すと、マウスのある山の「盛り上がり始めの N 秒前」から再生する (普通のクリックは Twitch のまま)
function hookShiftClick() {
  if (S.shiftHooked) return; S.shiftHooked = true;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) window.addEventListener(type, (e) => {
    const h = S.hill; if (!e.shiftKey || !h || !S.seekEl || !S.seekEl.contains(e.target) || !S.show.rise) return;
    e.stopPropagation(); e.stopImmediatePropagation(); e.preventDefault();
    if (type !== 'pointerdown') return;
    const j = Math.max(0, h.edge - S.lead);
    seekTo(j, 'shift-click rise ' + fmt(h.edge)); toast(tr('toRise', fmtAt(j)));
  }, true);
}
function attachHover(seek) {
  if (S.seekEl === seek) return;
  S.seekEl = seek; hookShiftClick();
  seek.addEventListener('mousemove', (e) => {
    const d = S.data; if (!S.el || !d) return;
    S.hoverX = e.clientX - seek.getBoundingClientRect().left;
    const i = updateHover();
    clearTimeout(S.hoverTimer);
    if (i != null && d.exact && d.exact[i] == null) S.hoverTimer = setTimeout(() => { if (S.data !== d) return; if (S.counting) S.hoverWant = i; else countBin(d, i); }, 500); // 止めたところだけ数える
    clearTimeout(S.riseTimer);
    const h = S.hill; // 0.9.1: 止めた山が見積もりのままなら、印と同じように細かく測る
    if (h && h.approx && h.k != null && !measured(d, h.k) && !S.refineFail.has(h.k)) S.riseTimer = setTimeout(() => measureHill(d, h.k, 0), 500);
  }, { passive: true });
  seek.addEventListener('mouseleave', () => { S.hoverX = null; clearTimeout(S.hoverTimer); clearTimeout(S.riseTimer); S.hill = null; const h = S.hovEl; if (h) h.style.display = 'none'; dropLift(); drawRise(null); });
}
