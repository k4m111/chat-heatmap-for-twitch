// Chat Heatmap for Twitch: どのアーカイブを見ているか、コメントの件数の取得と保存。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

// ---- どのアーカイブを見ているか ----
function context() {
  const seg = location.pathname.split('/').filter(Boolean);
  if (seg[0] === 'videos' && /^\d+$/.test(seg[1] || '')) return { kind: 'vod', videoId: seg[1] };
  if (seg.length >= 1 && !RESERVED.includes(seg[0].toLowerCase())) return { kind: 'live', login: seg[0].toLowerCase() };
  return null;
}
async function archiveFor(login) {
  const c = S.archive.get(login);
  if (c && Date.now() - c.at < 60000) return c.v;
  const v = await send({ type: 'archive', login });
  S.archive.set(login, { at: Date.now(), v });
  return v;
}

// ---- データ ----
const binFor = (length, recording) => recording ? RECORDING_BIN : Math.min(BIN_MAX, Math.max(BIN_MIN, Math.ceil(length / 200 / 10) * 10));

async function openVideo(id, dur) {
  doSave();
  S.key = id; S.data = null; S.version++; S.errors = 0; S.doneLogged = false; S.requests = 0; S.startedAt = Date.now(); S.refineFail = new Set(); S.refineRetry = new Map(); S.refineTried = new Set(); S.twitchWaitUntil = 0; S.peaks = []; S.peaksVer = -1;
  const info = await send({ type: 'video', id });
  if (S.key !== id) return;
  const recording = info && info.status === 'RECORDING';
  const length = Math.max(Number(info && info.lengthSeconds) || 0, dur || 0);
  const stored = await new Promise((r) => chrome.storage.local.get('hm:' + id, (o) => r(o['hm:' + id])));
  if (S.key !== id) return;
  let d;
  if (stored && stored.binSec && Array.isArray(stored.dens)) {
    d = { id, binSec: stored.binSec, dens: stored.dens, at: stored.at || [], refined: stored.refined || {}, exact: stored.exact || {}, fine: stored.fine || {}, seen: Array.isArray(stored.seen) ? stored.seen : [], recording, length: Math.max(length, stored.length || 0), fetchedAt: [] };
    for (const k of Object.keys(d.fine)) if (!(d.exact[k] >= 0)) delete d.fine[k];
    for (const k of Object.keys(d.exact)) if (d.exact[k] < 0) delete d.exact[k]; // 0.11.0: 数え切れなかった区間は、上限を上げて数え直す
    for (const k of Object.keys(d.refined)) if (d.refined[k].v !== REFINED_V) delete d.refined[k]; // 0.11.0: 盛り上がり始めの決め方を変えたので測り直す。0.22.3: 前の版で保存した「失敗」も測り直す
  } else {
    d = { id, binSec: binFor(length, recording), dens: [], at: [], refined: {}, exact: {}, fine: {}, recording, length, fetchedAt: [] };
  }
  grow(d, d.length);
  d.createdAt = (info && info.createdAt) || null; // 0.21.0: 時計の時刻に使う (保存はしない)
  d.btype = (info && info.broadcastType) || null; // 0.21.1: 配信のアーカイブ (ARCHIVE) だけ時計の時刻を出す
  S.data = d; S.version++;
  S.detailRun = false; S.detailPaused = false; S.hoverWant = null;
  S.clips = null; loadClips(id);
  const known = d.dens.filter((x) => x != null).length;
  log(`open video ${id}: ${recording ? 'recording' : 'recorded'}, length ${Math.round(d.length)}s, bin ${d.binSec}s x ${d.dens.length}, saved ${known}, peaks saved ${Object.keys(d.refined).length}`);
  if (known === d.dens.length && !recording && nextScreen(d) < 0 && nextRefine(d) < 0 && nextDetail(d) < 0) S.doneLogged = true;
}
// 0.4.0: クリップの印。開いたときに 1 回取り、録画中は 10 分おきに取り直す
async function loadClips(id) {
  const r = await send({ type: 'clips', videoId: id });
  if (S.key !== id) return;
  if (r.error) { log(`clips: failed (${r.error})`); S.clipsTimer = setTimeout(() => { if (S.key === id) loadClips(id); }, 120000); return; }
  // 0.4.2: Twitch の videoOffsetSeconds は、クリップの始まりではなく終わりの 1〜10 秒前を指していた (12 本を映像で照合)。
  // 始まり = その値 − クリップの長さ (実際の始まりの 1〜10 秒前になり、頭は欠けない)。終わりの目安 = その値 + 5 秒
  S.clips = r.clips.map((c) => Object.assign({}, c, { raw: c.o, o: Math.max(0, c.o - c.len), end: c.o + 5 })); S.version++;
  const top = r.clips.slice().sort((a, b) => b.views - a.views)[0];
  log(`clips: ${r.clips.length}${top ? `, most viewed ${fmt(top.o)} (${top.views} views)` : ''}`);
  clearTimeout(S.clipsTimer);
  if (S.data && S.data.recording) S.clipsTimer = setTimeout(() => { if (S.key === id) loadClips(id); }, 600000);
}
function clipsNear(a, b) { return (S.clips || []).filter((c) => c.o <= b && c.end >= a); } // 範囲が少しでも重なるクリップ
// 近いクリップ (6px 以内) は 1 つの印にまとめる。濃さと高さは再生数 (合計) で決める
function showClipTip(el, g, x) {
  const tip = el.querySelector('.tip'); tip.textContent = '';
  const head = document.createElement('div');
  head.textContent = g.list.length > 1 ? tr('clipGroupHead', g.list.length, fmt(Math.min(...g.list.map((c) => c.o)))) : tr('clipOneHead', fmt(g.list[0].o));
  tip.appendChild(head);
  for (const c of g.list.slice(0, 3)) { const r = document.createElement('div'); r.style.opacity = '.9'; r.textContent = tr('clipViews', c.title.slice(0, 32), c.views.toLocaleString()); tip.appendChild(r); }
  if (g.list.length > 3) { const r = document.createElement('div'); r.style.opacity = '.7'; r.textContent = tr('moreClips', g.list.length - 3); tip.appendChild(r); }
  placeTip(el, tip, x);
}
function grow(d, length) {
  d.length = Math.max(d.length, length);
  const n = Math.max(1, Math.ceil(d.length / d.binSec));
  while (d.dens.length < n) { d.dens.push(null); d.at.push(0); }
}

// 粗く全体 → 細かく、の順で取る (8 区間おき → 4 → 2 → 1)
function nextBin(d) {
  const n = d.dens.length;
  for (const step of [8, 4, 2, 1]) for (let i = 0; i < n; i += step) if (d.dens[i] == null && !d.fetchedAt[i]) return i;
  if (d.recording) {
    const now = Date.now();
    for (let i = n - 1; i >= 0; i--) {
      const fresh = (d.at[i] || 0) - i * d.binSec < RECENT_SEC + d.binSec;
      if (fresh && now - (d.fetchedAt[i] || 0) > REFETCH_MS) return i;
    }
  }
  return -1;
}
// 0.3.0: 見積もりの多い順に上位の区間を全部数え直す (見積もりは最初の数秒からなので、賑やかな配信ほどずれる)。
// 数え直すと値が変わり、別の区間が上位に入ってくるので、上位 SCREEN 区間が数え直し済みになるまで続ける (上限 SCREEN_MAX)
// 録画中は 1 分ごとに末尾へ空の区間が増える。末尾の空きだけなら「粗い取得は済んだ」とみなす (0.3.0。0.2.1 までは毎分、印が一瞬消えていた)
function coarseDone(d) { let n = d.dens.length; if (d.recording) while (n > 0 && d.dens[n - 1] == null && d.dens.length - n < 3) n--; for (let k = 0; k < n; k++) if (d.dens[k] == null) return false; return n >= 3; }
// 0.3.2: 0.3.0 は「見積もりの多い上位 30 区間」を数え直し、1 本あたり 60 区間 (長い配信は区間数の 1/10) で打ち切っていた。
// 賑やかな配信では見積もりが 1.5 倍ほど多めに出るので、上限に届いても一覧の候補が数え直されず、
// 「約 870 件」の見積もりが、数え直した「478 件」の下に並んでいた (2026-12-14 に確認。実数は 578 件)。
// → 一覧に出る候補そのものを数え直し、数え直すと候補が入れ替わるので、候補が全部実数になるまで続ける。上限は区間数の 1/3 (最低 150)
function nextScreen(d) {
  if (!coarseDone(d)) return -1;
  const done = Object.keys(d.exact || {}).length; if (done >= Math.max(SCREEN_CAP, Math.ceil(d.dens.length / 3))) return -1;
  for (const k of candidatesOf(d)) if (d.exact[k] == null && canCount(d, k)) return k;
  return -1;
}
// 0.10.0: 詳細生成。マウスを止めた区間 → 盛り上がりの候補とその前後 → 今の再生位置に近い順
function detailOn() { return !S.detailPaused && (S.detailMode === 'auto' || S.detailRun); }
function nextDetail(d) {
  if (!d.exact || !coarseDone(d) || nextScreen(d) >= 0 || nextRefine(d) >= 0) return -1;
  const n = d.dens.length, todo = (k) => k >= 0 && k < n && d.exact[k] == null && canCount(d, k);
  if (S.hoverWant != null && todo(S.hoverWant)) return S.hoverWant;
  if (!detailOn()) return -1;
  for (const c of candidatesOf(d)) for (const k of [c, c - 1, c + 1]) if (todo(k)) return k;
  const v = document.querySelector('video'), cur = Math.min(n - 1, Math.max(0, Math.floor(((v && v.currentTime) || 0) / d.binSec)));
  for (let r = 0; r < n; r++) { if (todo(cur + r)) return cur + r; if (r && todo(cur - r)) return cur - r; }
  return -1;
}
function detailStats(d) {
  let all = 0, done = 0;
  for (let k = 0; k < d.dens.length; k++) if (canCount(d, k)) { all++; if (d.exact && d.exact[k] != null) done++; }
  return { left: all - done, pct: all ? Math.floor((done / all) * 100) : 100 };
}
// 0.10.0: 山の左上に、今どの段階か (取得中・数え直し・細かく測る・詳細生成) を出す。詳細生成は押すと一時停止・再開
function updateLabel(el, d) {
  const lb = el.querySelector('.lbl'); if (!lb) return;
  if (!lb.dataset.hooked) {
    lb.dataset.hooked = '1';
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick']) lb.addEventListener(t, stop);
    lb.addEventListener('click', (e) => {
      stop(e); const a = lb.dataset.act;
      if (a === 'start') { S.detailRun = true; S.detailPaused = false; } else if (a === 'pause') S.detailPaused = true; else if (a === 'resume') S.detailPaused = false; else return;
      S.doneLogged = false; log('detail ' + a); S.version++; updateLabel(el, d);
    });
  }
  const n = d.dens.length, known = d.dens.reduce((c, x) => c + (x != null ? 1 : 0), 0);
  let text = '', tip = '', act = '';
  if (twitchWaiting()) text = tr('twitchBusy');
  else if (known < n && !(d.recording && known >= n - 1)) text = tr('loading', Math.floor((known / n) * 100));
  else if (!coarseDone(d)) text = '';
  else if (nextScreen(d) >= 0) text = tr('recounting');
  else if (nextRefine(d) >= 0 || S.refineRetry.size) text = tr('refining');
  else {
    const st = detailStats(d);
    if (st.left > 0) {
      if (S.detailMode !== 'auto' && !S.detailRun) { text = tr('detailStart'); tip = tr('tipDetailStart', st.left); act = 'start'; }
      else if (S.detailPaused) { text = tr('detailPaused', st.pct); tip = tr('tipResume'); act = 'resume'; }
      else { text = tr('detailing', st.pct); tip = tr('tipPause'); act = 'pause'; }
    }
  }
  lb.textContent = text; lb.title = tip; lb.dataset.act = act;
  lb.style.display = text ? '' : 'none'; lb.style.cursor = act ? 'pointer' : 'default'; lb.style.pointerEvents = act ? 'auto' : 'none';
  lb.style.textDecoration = act === 'start' ? 'underline' : '';
}
function nextRefine(d) {
  if (!coarseDone(d) || nextScreen(d) >= 0) return -1;
  for (const p of peaksOf(d)) if (!p.refined && !S.refineFail.has(p.i) && !(S.refineRetry.get(p.i) > Date.now())) return p.i; // 0.22.3: やり直し待ちは時間が来てから
  return -1;
}

async function worker(id) {
  S.workers++;
  try {
    while (S.key === id && S.data && S.enabled) {
      const d = S.data;
      if (Date.now() < S.pauseUntil) { await sleep(2000); continue; }
      const i = nextBin(d);
      if (i < 0) {
        const sc = S.counting ? -1 : nextScreen(d);
        if (sc >= 0) { await countBin(d, sc, 'screen'); continue; }
        if (S.counting) { await sleep(500); continue; }
        const r = S.refining ? -1 : nextRefine(d);
        if (r < 0) {
          const k = S.counting ? -1 : nextDetail(d);
          if (k < 0) break;
          if (S.hoverWant === k) S.hoverWant = null;
          await countBin(d, k, 'detail'); continue;
        }
        S.refining = true;
        try { await refine(d, r, id); } finally { S.refining = false; }
        continue;
      }
      d.fetchedAt[i] = Date.now();
      const start = i * d.binSec;
      const r = await send({ type: 'comments', videoId: id, offset: start, edge: d.length });
      S.requests++;
      if (S.key !== id) return;
      if (r.error) {
        d.fetchedAt[i] = 0;
        if (++S.errors === 1 || S.errors % 10 === 0) log(`comments error at ${start}s: ${r.error} (errors ${S.errors})`);
        if (S.errors >= 5) { S.pauseUntil = Date.now() + 60000; S.twitchWaitUntil = Math.max(S.twitchWaitUntil, S.pauseUntil); S.version++; S.errors = 0; log('pausing 60s after repeated errors'); }
        continue;
      }
      S.errors = 0;
      d.dens[i] = density(r, start, d);
      // 0.10.0: 返ってきたコメントが区間の終わりを越えていれば、その区間のコメントは全部そろっている。数えて実数にする (問い合わせは増えない)
      const bEnd = Math.min((i + 1) * d.binSec, d.length);
      if (!r.stale && r.offs && d.exact && d.exact[i] == null && canCount(d, i) && (r.last >= bEnd || (!r.hasNext && !d.recording))) {
        const cnt = r.offs.filter((o) => o >= start && o < bEnd).length;
        d.exact[i] = cnt; d.dens[i] = cnt / (bEnd - start);
        if (d.fine) { const hs = new Array(Math.max(1, Math.ceil((bEnd - start) / FINE))).fill(0); for (const o of r.offs) if (o >= start && o < bEnd) hs[Math.min(hs.length - 1, Math.floor((o - start) / FINE))]++; d.fine[i] = hs; }
      }
      // 0.3.1: 古い答えしか返らなかった区間は、見積もりを仮に入れて、録画中の取り直し (2 分おき) に回す
      d.at[i] = r.stale ? 0 : d.length;
      if (r.stale) log(`stale answer at ${fmt(start)}; will fetch again`);
      S.version++;
      scheduleSave();
    }
  } finally { S.workers--; }
  const d = S.data;
  if (S.key === id && d && !S.doneLogged && coarseDone(d) && nextScreen(d) < 0 && !S.counting && nextRefine(d) < 0 && !S.refineRetry.size && !S.refining && nextDetail(d) < 0) {
    S.doneLogged = true; doSave();
    const ps = peaksOf(d).map((p) => `#${p.rank} ${fmt(p.t)} (jump ${fmt(p.jump)}, ${p.rate}/min${p.word ? ', ' + wordText(p.word) : ''})`).join(' / ');
    log(`done video ${id}: ${d.dens.length} bins, recounted ${Object.keys(d.exact || {}).length}, ${S.requests} requests in ${((Date.now() - S.startedAt) / 1000).toFixed(1)}s; peaks: ${ps || 'none'}`);
  }
}
function density(r, start, d) {
  if (!r.count) return 0;
  const from = Math.min(r.first, start);
  let span = r.last - from;
  if (!r.hasNext) span = Math.max(span, Math.min(start + d.binSec, d.length) - from); // 最新の端: まだ来ていない時間で割らない
  return r.count / Math.max(span, 1);
}
