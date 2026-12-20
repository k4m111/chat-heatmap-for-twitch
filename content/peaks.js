// Chat Heatmap for Twitch: 盛り上がりの上位を選び、細かく特定する。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。

// ---- 盛り上がりの上位を選ぶ ----
function smooth3(a) { return a.map((v, k) => ((a[k - 1] ?? v) + 2 * v + (a[k + 1] ?? v)) / 4); }
function peaksOf(d) {
  if (S.peaksVer === S.version && S.data === d) return S.peaks;
  const n = d.dens.length;
  let out = [];
  if (n >= 3 && coarseDone(d)) {
    const sm = smooth3(d.dens);
    const pos = sm.filter((x) => x > 0).sort((a, b) => a - b);
    const med = pos.length ? pos[pos.length >> 1] : 0;
    const K = d.length < 1800 ? CANDIDATES_SHORT : CANDIDATES;
    const sep = Math.min(900, Math.max(180, d.length / 40)); // 印どうしの最低間隔
    const freshFrom = d.recording ? d.length - RECENT_SEC : Infinity; // 録画中の最新 5 分は、まだ選ばない
    const ex = (k) => d.exact && d.exact[k] != null && d.exact[k] >= 0;
    const chosen = chooseCandidates(d, sm, med, K, sep, freshFrom);
    const raw = fillGaps(d.dens.slice()) || d.dens.map((v) => v || 0);
    out = chosen.map((k) => {
      const f = d.refined[k];
      // 0.3.0: 「毎分 N 件」はその区間を数え直した実数 (exact)。細かい特定は飛び先と言葉に使う
      const bm = d.fine && d.fine[k] ? bestMinute(d, k) : null; // 0.20.0
      const rate = bm ? bm.n : Math.round(d.dens[k] * 60), counted = ex(k), exact = bm ? bm.exact : counted && d.binSec <= 60, best = bm ? bm.t : null;
      // 0.8.0: 飛び先は設定 (S.lead) で決める。from は盛り上がりの範囲の始まり (クリップの数え方・今見ている行に使う。設定に左右されない)
      // 1.0.2: 盛り上がり始めは頂上より後ろにしない (頂上は 1 分間の件数、始まりは細かい特定と、別の数え方で決めるので、なだらかな山ではずれることがあった)
      if (f && !f.failed && f.v === REFINED_V) { const top = best != null ? best : f.t, edge = Math.min(f.jump + LEAD, top); return { i: k, t: f.t, top, edge, from: Math.max(0, edge - LEAD), jump: Math.max(0, edge - S.lead), rate, exact, counted, best, word: f.word || null, words: f.words || (f.word ? [f.word] : []), refined: true, fine: true }; }
      const ar = approxRise(raw, k, d.binSec), e0 = Math.min(ar.edge, k * d.binSec);
      return { i: k, t: (k + 0.5) * d.binSec, top: best != null ? best : (k + 0.5) * d.binSec, edge: e0, from: Math.max(0, e0 - LEAD), jump: Math.max(0, e0 - S.lead), rate, exact, counted, best, word: null, words: [], refined: false, failed: S.refineFail.has(k) };
    });
    // 数え直した実数の多い順 (見積もりのままの候補は後ろ)
    out.sort((a, b) => (b.counted - a.counted) || (b.rate - a.rate));
    out.forEach((p, r) => { p.rank = r + 1; });
  }
  S.peaks = out; S.peaksVer = S.version;
  return out;
}
// 0.3.2: 一覧に出す候補を選ぶ (数え直した区間は実数、まだの区間は見積もりを前後と均した値で比べる)
function chooseCandidates(d, sm, med, K, sep, freshFrom) {
  const ex = (k) => d.exact && d.exact[k] != null && d.exact[k] >= 0;
  const val = sm.map((v, k) => { if (d.fine && d.fine[k]) { const b = bestMinute(d, k); if (b) return b.n / 60; } return ex(k) ? d.dens[k] : v; }); // 0.20.0: 細かい件数がある区間は、いちばん多かった 1 分間
  const order = val.map((_, k) => k).sort((a, b) => val[b] - val[a] || (d.dens[b] || 0) - (d.dens[a] || 0));
  const chosen = [];
  for (const k of order) {
    if (chosen.length >= K || !(val[k] > 0) || val[k] < med * 1.3) break;
    if ((k + 1) * d.binSec > freshFrom) continue;
    if (chosen.some((c) => Math.abs(c - k) * d.binSec < sep)) continue;
    chosen.push(k);
  }
  return chosen;
}
function candidatesOf(d) {
  const n = d.dens.length; if (n < 3 || !coarseDone(d)) return [];
  const sm = smooth3(d.dens);
  const pos = sm.filter((x) => x > 0).sort((a, b) => a - b);
  const med = pos.length ? pos[pos.length >> 1] : 0;
  const K = d.length < 1800 ? CANDIDATES_SHORT : CANDIDATES;
  const sep = Math.min(900, Math.max(180, d.length / 40));
  const freshFrom = d.recording ? d.length - RECENT_SEC : Infinity;
  return chooseCandidates(d, sm, med, K, sep, freshFrom);
}
// シークバーの印と、次・前へ飛ぶキーに使う上位
function marksOf(d) { return peaksOf(d).slice(0, d.length < 1800 ? Math.min(MARKS_SHORT, S.markCount) : S.markCount); }

// ---- 盛り上がりの細かい特定 (山の周りを 15 秒おきに取り直す) ----
function fillGaps(vals) {
  const n = vals.length; let prev = -1;
  for (let i = 0; i < n; i++) {
    if (vals[i] == null) continue;
    if (prev < 0) for (let k = 0; k < i; k++) vals[k] = vals[i];
    else for (let k = prev + 1; k < i; k++) vals[k] = vals[prev] + (vals[i] - vals[prev]) * (k - prev) / (i - prev);
    prev = i;
  }
  if (prev < 0) return null;
  for (let k = prev + 1; k < n; k++) vals[k] = vals[prev];
  return vals;
}
async function refine(d, i, id) {
  const center = (i + 0.5) * d.binSec, half = Math.max(d.binSec, 60);
  const ws0 = Math.max(0, center - half), ws = Math.max(0, ws0 - RISE_BACK), we = Math.min(d.length, center + half); // 0.11.0: 盛り上がり始めを探すため、前に RISE_BACK 秒多く取る
  const items = new Map(), cov = [];
  let s = ws, errs = 0, reqs = 0;
  while (s < we && S.key === id && reqs < 300) { // 0.11.0: 間を飛ばさず全部拾う (前は 15 秒おきに数秒ぶんだけ拾っていて、多い所ほど粗かった)
    const r = await send({ type: 'detail', videoId: id, offset: s, edge: d.length });
    reqs++; S.requests++;
    if (r.error) { if (++errs >= 3) break; await sleep(1000); continue; }
    for (const c of r.items) items.set(c.id, c);
    if (r.count) cov.push([Math.min(s, r.first), r.hasNext ? r.last : Math.max(r.last, s + REFINE_STEP)]);
    else cov.push([s, s + REFINE_STEP]);
    if (!r.hasNext) break;
    s = Math.max(s + 1, Math.floor(r.last || 0));
  }
  if (S.key !== id) return;
  const nb = Math.max(1, Math.ceil((we - ws) / BUCKET));
  const cnt = new Array(nb).fill(0);
  for (const c of items.values()) { const k = Math.floor((c.o - ws) / BUCKET); if (k >= 0 && k < nb) cnt[k]++; }
  const dens = cnt.map((c, k) => { const mid = ws + (k + 0.5) * BUCKET; return cov.some(([a, b]) => mid >= a && mid <= b) ? c / BUCKET : null; });
  const filled = fillGaps(dens);
  if (errs >= 3 || !filled) {
    // 0.22.3: 失敗は保存しない (前は保存して、開き直しても測り直さなかった)。1 回だけ、休みが明けてからやり直す。それでもだめなら、次に開いたときに測り直す
    S.refineRetry.delete(i);
    if (!S.refineTried.has(i) && peaksOf(d).some((p) => p.i === i)) { /* やり直すのは上位の盛り上がりだけ (マウスで測った山は、そのときだけ) */ S.refineTried.add(i); S.refineRetry.set(i, Math.max(Date.now() + 60000, S.twitchWaitUntil + 1000)); log(`refine failed around ${fmt(center)} (errors ${errs}); retry in 60s`); }
    else { S.refineFail.add(i); log(`refine failed again around ${fmt(center)} (errors ${errs}); will retry next time`); }
    S.version++;
    return;
  }
  // 0.11.0: 30 秒ならし (前後 3 つずつ)。一瞬の書き込みの山ではなく、目で見える盛り上がりの形で頂点と始まりを決める
  const sm = filled.map((v, k, a) => { let t = 0, n = 0; for (let j = k - 3; j <= k + 3; j++) if (j >= 0 && j < a.length) { t += a[j]; n++; } return t / n; });
  // 1.0.2: 頂点は、その区間 (i) の中だけで探す。頂上 (bestMinute) と同じ範囲にそろえる (前は前後の区間にはみ出して探し、頂上より後ろの山を選ぶことがあった)
  const lo = Math.max(0, Math.min(nb - 1, Math.floor((i * d.binSec - ws) / BUCKET))), hi = Math.max(lo, Math.min(nb - 1, Math.ceil(((i + 1) * d.binSec - ws) / BUCKET) - 1));
  let km = lo; for (let k = lo + 1; k <= hi; k++) if (sm[k] > sm[km]) km = k;
  // 0.11.0: 頂点から前へ。一瞬の落ち込みでは止めず、頂点の半分を RISE_GAP 秒続けて下回ったら、その手前を盛り上がり始めにする (最大 RISE_BACK 秒)
  let ke = km, run = 0;
  for (let k = km - 1; k >= 0 && (km - k) * BUCKET <= RISE_BACK; k--) { if (sm[k] >= sm[km] * 0.5) { ke = k; run = 0; } else if ((run += BUCKET) >= RISE_GAP) break; }
  const edge = ws + ke * BUCKET, t = ws + (km + 0.5) * BUCKET;
  // その盛り上がりで一番多かった言葉・スタンプ (1 人 1 回で数える)
  const tally = new Map(), shown = new Map();
  for (const c of items.values()) if (c.o >= edge && c.o <= t + 30) for (const tok of c.k) {
    const p = tok.split("|"), key = p[0] + "|" + p[1], disp = p[0] === "e" ? tok : key + "|" + (p[2] || p[1]);
    tally.set(key, (tally.get(key) || 0) + 1);
    const m = shown.get(key) || new Map(); m.set(disp, (m.get(disp) || 0) + 1); shown.set(key, m);
  }
  // 0.12.0: 上位 3 つまで (3 人以上が書いたもの)。表示は一番多かった書き方
  const words = [...tally].filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ k: [...shown.get(k)].sort((a, b) => b[1] - a[1])[0][0], n }));
  const word = words.length ? words[0].k : null, best = words.length ? words[0].n : 0;
  d.refined[i] = { t, jump: Math.max(0, edge - LEAD), rate: Math.round(sm[km] * 60), word: words[0] || null, words, v: REFINED_V }; S.refineRetry.delete(i); S.refineFail.delete(i);
  S.version++; scheduleSave();
  log(`refined peak ${fmt(t)}: start ${fmt(edge)}, ${d.refined[i].rate}/min, ${word ? wordText(d.refined[i].word) + ' x' + best : 'no word'} (${reqs} requests)`);
}
function wordText(w) { if (!w) return ''; const p = w.k.split('|'); return p[0] === 'e' ? p[2] || '' : p[2] || p[1] || ''; }

// 0.8.0: 取得中は 30 秒ごとにまとめて保存。閉じる・別のアーカイブへ切り替える・取得完了のときはすぐ保存
function scheduleSave() {
  if (S.data) S.data.dirty = true;
  if (!S.saveTimer) S.saveTimer = setTimeout(doSave, SAVE_MS);
}
function doSave(viaBg) {
  clearTimeout(S.saveTimer); S.saveTimer = 0;
  const d = S.data; if (!d || !d.dirty) return; d.dirty = false;
  const key = 'hm:' + d.id;
  const write = (idx0) => {
    let idx = (idx0 || []).filter((x) => x.id !== d.id);
    idx.unshift({ id: d.id, savedAt: Date.now() });
    const drop = idx.slice(KEEP_VIDEOS).map((x) => 'hm:' + x.id);
    idx = idx.slice(0, KEEP_VIDEOS); S.idx = idx;
    const dens = d.dens.map((x) => (x == null ? null : Math.round(x * 1000) / 1000));
    const rec = { binSec: d.binSec, dens, at: d.at, refined: d.refined, exact: d.exact, fine: d.fine || {}, seen: d.seen || [], length: d.length, savedAt: Date.now() };
    if (viaBg) { try { chrome.runtime.sendMessage({ type: 'save', set: { [key]: rec, 'hm:index': idx }, remove: drop }); } catch (e) { /* 拡張機能が再読み込みされた後など */ } return; }
    chrome.storage.local.set({ [key]: rec, 'hm:index': idx }).catch((e) => log(`save failed for ${d.id}: ${e.message} (${JSON.stringify(rec).length} bytes; ` + Object.entries(rec).map(([k, v]) => k + ' ' + JSON.stringify(v).length).join(', ') + ')'));
    if (drop.length) chrome.storage.local.remove(drop);
  };
  if (S.idx) write(S.idx); else chrome.storage.local.get('hm:index', (o) => write(o['hm:index']));
}
addEventListener('pagehide', () => doSave(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) doSave(true); });
