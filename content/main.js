// Chat Heatmap for Twitch: 起動: 保存した設定の読み込み、キー操作、1 秒ごとの見回り。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

chrome.storage.local.get(['enabled', 'keys', 'show', 'markCount', 'lang', 'hintShown', 'hillH', 'timeMode', 'listGeom', 'listPrefs', 'listBg', 'listSize', 'listAlpha', 'heatAlpha', 'lead', 'listFont', 'detailMode', 'hillColor', 'hm:index'], (o) => { S.listGeom = o.listGeom || {}; const lp = o.listPrefs || {}; S.listTab = lp.tab; S.listSort = lp.sort; S.idx = o['hm:index'] || [];
  // 0.8.0: 一覧の背景 (濃い・普通・薄い) をスライダーの値に引き継ぎ、使わなくなった listBg・listSize を消す
  S.listAlpha = clampN(o.listAlpha, 40, 100, { dark: 100, normal: 95, light: 80 }[o.listBg] || 95);
  if ('listBg' in o && !('listAlpha' in o)) chrome.storage.local.set({ listAlpha: S.listAlpha });
  if ('listBg' in o || 'listSize' in o) chrome.storage.local.remove(['listBg', 'listSize']); S.enabled = o.enabled !== false; if (o.keys && o.keys.next && o.keys.prev) S.keys = o.keys; applyOpts({ show: o.show, markCount: o.markCount, lang: o.lang, heatAlpha: o.heatAlpha, lead: o.lead, listFont: o.listFont, detailMode: o.detailMode, hillColor: o.hillColor }); S.hintShown = !!o.hintShown; S.hillH = o.hillH && typeof o.hillH === 'object' ? o.hillH : {}; S.timeMode = TIME_MODES.includes(o.timeMode) ? o.timeMode : 'live'; });
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.enabled) { S.enabled = ch.enabled.newValue !== false; if (!S.enabled) hide(); }
  if (ch.listGeom) { S.listGeom = ch.listGeom.newValue || {}; const p = document.getElementById(LIST_ID); if (p) placeList(p); }
  if (ch.listAlpha) { S.listAlpha = clampN(ch.listAlpha.newValue, 40, 100, 95); const p = document.getElementById(LIST_ID); if (p) setListBg(p); }
  if (ch['hm:index']) S.idx = ch['hm:index'].newValue || [];
  if (ch.keys) S.keys = (ch.keys.newValue && ch.keys.newValue.next && ch.keys.newValue.prev) ? ch.keys.newValue : DEFAULT_KEYS;
  if (ch.cleared && S.data) { S.idx = []; S.key = null; S.data = null; hide(); }
  const o = {}; for (const k of ['show', 'markCount', 'lang', 'heatAlpha', 'lead', 'listFont', 'detailMode', 'hillColor']) if (ch[k]) o[k] = ch[k].newValue;
  if (Object.keys(o).length) applyOpts(o);
  if (ch.hillH || ch.timeMode) { if (ch.hillH) S.hillH = ch.hillH.newValue || {}; if (ch.timeMode) S.timeMode = TIME_MODES.includes(ch.timeMode.newValue) ? ch.timeMode.newValue : 'live'; const zp = document.getElementById('tw-chat-heatmap-zoom'); if (zp) zp.dataset.ver = ''; } // 0.21.0
});

// ---- 次・前の盛り上がりへ飛ぶキー ----
window.addEventListener('keydown', (e) => {
  if (!S.enabled || !S.el || !S.data || e.repeat || e.metaKey) return;
  const tg = e.target;
  if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
  const match = (k) => k && e.code === k.code && e.shiftKey === !!k.shift && e.ctrlKey === !!k.ctrl && e.altKey === !!k.alt;
  const dir = match(S.keys.next) ? 1 : match(S.keys.prev) ? -1 : 0;
  if (!dir) return;
  const v = document.querySelector('.video-player video') || document.querySelector('video'); if (!v) return;
  stop(e); e.stopImmediatePropagation();
  const list = marksOf(S.data).slice().sort((a, b) => a.jump - b.jump);
  if (!list.length) { toast(tr('noPeaksYet')); return; }
  const cur = v.currentTime;
  const p = dir > 0 ? list.find((x) => x.jump > cur + 3) : list.slice().reverse().find((x) => x.jump < cur - 10);
  if (!p) { toast(tr(dir > 0 ? 'noLater' : 'noEarlier')); return; }
  markSeen(S.data, p); seekTo(p.jump, dir > 0 ? 'next key' : 'prev key');
  toast(tr('keyJump', dir > 0, p.rank, fmt(p.jump)));
}, true);

// ---- 1 秒ごとの見回り ----
async function tick() {
  if (S.busy) return;
  S.busy = true;
  try {
    if (!S.enabled) { hide(); return; }
    if (S.twitchWaitUntil && !twitchWaiting()) { S.twitchWaitUntil = 0; S.version++; } // 0.22.3: 待ち終わったら表示を戻す
    const ctx = context();
    const v = document.querySelector('.video-player video') || document.querySelector('video');
    const seek = document.querySelector('[data-a-target="player-seekbar"]');
    const dur = v ? v.duration : NaN;
    if (!ctx || !v || !seek || !isFinite(dur) || dur <= 0) { hide(); return; }
    let id = ctx.videoId;
    if (ctx.kind === 'live') {
      const a = await archiveFor(ctx.login);
      id = a && a.id;
      if (!id) { hide(); return; }
    }
    if (S.key !== id) { hide(); await openVideo(id, dur); }
    const d = S.data; if (!d || d.id !== id) return;
    S.dur = dur;
    if (dur > d.length + 1) { grow(d, dur); S.version++; }
    if (S.workers === 0 && (nextBin(d) >= 0 || nextScreen(d) >= 0 || nextRefine(d) >= 0 || nextDetail(d) >= 0)) for (let k = 0; k < WORKERS; k++) worker(id);
    if (S.show.marks || S.show.seen) { const ct = v.currentTime; for (const p of marksOf(d)) if (ct >= p.edge && ct <= p.t + 5 && !(d.seen && d.seen.includes(p.i))) { markSeen(d, p); log(`seen #${p.rank} ${fmt(p.t)} (played)`); } }
    render(seek, dur);
    ensureListButton(); tickZoom();
    const lp = document.getElementById(LIST_ID); if (lp && S.listView === 'settings') { /* 設定画面はそのまま */ } else if (lp && S.listVer !== S.version) fillList(lp, d); else if (lp) paintRows();
  } catch (e) {
    log('tick error ' + (e && e.message || e));
  } finally { S.busy = false; }
}
setInterval(tick, 1000);
