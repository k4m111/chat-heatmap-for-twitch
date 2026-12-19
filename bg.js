// Chat Heatmap for Twitch の裏側。Twitch への問い合わせはここだけで行う。
// - 'archive': チャンネルの配信中アーカイブ (番号・開始時刻・状態)
// - 'video':   アーカイブの長さと状態
// - 'comments': アーカイブの「何秒目」から約 60 件のコメントを取り、件数と時刻の範囲だけを返す (本文は扱わない)
// - 'detail':   同じ問い合わせで、コメントごとの時刻と数えるための言葉を返す (0.2.0、盛り上がりの細かい特定用)
// Twitch に負担をかけないよう、問い合わせは同時に 2 件まで・間を 150 ms 空ける。弾かれたら 60 秒休む。
const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const COMMENTS_HASH = 'b70a3591ff0f4e0313d126c6a1502d79a1c02baebb288227c582044aa76adf6a';
const MAX_PARALLEL = 2;
const GAP_MS = 150;

let running = 0;
let lastStart = 0;
let pausedUntil = 0;
const queue = [];


async function pump() {
  while (queue.length && running < MAX_PARALLEL) {
    const wait = Math.max(pausedUntil - Date.now(), lastStart + GAP_MS - Date.now());
    if (wait > 0) { setTimeout(pump, wait); return; }
    const job = queue.shift();
    running++; lastStart = Date.now();
    // 0.22.3: Twitch に断られて休んでいるときは、いつまで休むか (waitUntil) を付けて返す (ページ側の「待っています」の表示に使う)
    const w = (r) => (r && r.error && pausedUntil > Date.now() ? Object.assign(r, { waitUntil: pausedUntil }) : r);
    job.run().then((r) => job.resolve(w(r)), (e) => job.resolve(w({ error: String(e && e.message || e) }))).finally(() => { running--; pump(); });
  }
}
const enqueue = (run) => new Promise((resolve) => { queue.push({ run, resolve }); pump(); });

async function gql(body) {
  const r = await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': CLIENT_ID }, body: JSON.stringify(body) });
  if (r.status === 429 || r.status >= 500) { pausedUntil = Date.now() + 60000; throw new Error('HTTP ' + r.status); }
  return r.json();
}

async function getArchive(login) {
  const j = await gql({ query: `query{user(login:${JSON.stringify(login)}){stream{archiveVideo{id status createdAt lengthSeconds}}}}` });
  const v = j && j.data && j.data.user && j.data.user.stream && j.data.user.stream.archiveVideo;
  return v ? { id: v.id, status: v.status, createdAt: v.createdAt, lengthSeconds: v.lengthSeconds } : { id: null };
}

// 0.14.0: シーク用のプレビュー画像の一覧 (ストーリーボード)。Twitch のシークバーのプレビューと同じもの
// 1.0.0: プレビュー画像の一覧の住所だけを返す。一覧そのものはページ側で読む (Twitch が twitch.tv からの読み取りを許しているので、cloudfront の権限が要らない)
async function getStoryboard(id) {
  const j = await gql({ query: `query{video(id:${JSON.stringify(String(id))}){seekPreviewsURL}}` });
  const u = j && j.data && j.data.video && j.data.video.seekPreviewsURL;
  return u ? { url: u } : { error: 'no previews' };
}

async function getVideo(id) {
  const j = await gql({ query: `query{video(id:${JSON.stringify(String(id))}){id status lengthSeconds createdAt broadcastType}}` }); // 0.21.1: broadcastType (配信のアーカイブか)
  const v = j && j.data && j.data.video;
  return v ? { id: v.id, status: v.status, lengthSeconds: v.lengthSeconds, createdAt: v.createdAt, broadcastType: v.broadcastType || null } : { id: null };
}

// 0.3.1: Twitch は最新近くで聞かれた「何秒目から」の答えを数分間使い回す。そのため録画中のアーカイブでは、
// 「続きなし」なのに本当の端よりずっと前で終わっている古い答えが返ることがある (2026-12-14 に録画中の配信で確認。
// 同じ秒数や 1〜2 秒違いで聞き直しても同じ古い答えで、数秒先で聞くと新しい答えになる)。
// edge (アーカイブの今の長さ) より STALE_GAP 秒以上前で「続きなし」なら古い答えとみなし、STALE_STEP 秒先で聞き直す (3 回まで)
const STALE_GAP = 30, STALE_STEP = 3, STALE_TRIES = 3;
async function pageAt(videoId, offset, edge) {
  let off = Math.max(0, Math.floor(offset)), tries = 0;
  for (;;) {
    const j = await gql({ operationName: 'VideoCommentsByOffsetOrCursor', variables: { videoID: String(videoId), contentOffsetSeconds: off }, extensions: { persistedQuery: { version: 1, sha256Hash: COMMENTS_HASH } } });
    const errs = j && j.errors;
    if (errs && errs.length) {
      const code = (errs[0].extensions && errs[0].extensions.code) || errs[0].message || 'error';
      if (/integrity|rate/i.test(code)) pausedUntil = Date.now() + 60000;
      return { error: String(code), tries };
    }
    const c = j && j.data && j.data.video && j.data.video.comments;
    if (!c) return { error: 'no comments field', tries };
    let last = -1; for (const e of c.edges) { const o = e && e.node && e.node.contentOffsetSeconds; if (typeof o === 'number' && o > last) last = o; }
    const stale = !(c.pageInfo && c.pageInfo.hasNextPage) && edge > 0 && edge - Math.max(last, off) > STALE_GAP;
    if (!stale || tries >= STALE_TRIES) return { c, off, stale, tries };
    tries++; off += STALE_STEP;
    await new Promise((r) => setTimeout(r, GAP_MS));
  }
}

async function getComments(videoId, offset, edge) {
  const p = await pageAt(videoId, offset, edge);
  if (p.error) return { error: p.error };
  const c = p.c;
  const offs = c.edges.map((e) => e && e.node && e.node.contentOffsetSeconds).filter((x) => typeof x === 'number');
  return { count: offs.length, offs, first: offs.length ? Math.min(...offs) : null, last: offs.length ? Math.max(...offs) : null, hasNext: !!(c.pageInfo && c.pageInfo.hasNextPage), stale: p.stale, tries: p.tries };
}

// 盛り上がりの細かい特定用: コメントごとの時刻と、数えるための言葉 (スタンプ名・短い反応) を返す。本文そのものは返さない
function tokens(fragments) {
  const out = new Set();
  for (const f of fragments || []) {
    if (!f) continue;
    if (f.emote && f.emote.emoteID) { out.add("e|" + f.emote.emoteID + "|" + String(f.text || "").trim().replace(/\|/g, "｜").slice(0, 40)); continue; }
    for (const raw of String(f.text || "").normalize("NFKC").toLowerCase().replace(/\|/g, "｜").split(/\s+/)) {
      // 数えるときは繰り返しを縮める (www → w、!?!? → !?)。表示には元の書き方を使う
      const w = raw.replace(/(.)\1+/gu, "$1").replace(/(..)\1+/gu, "$1");
      if (!w || [...w].length > 8) continue;
      out.add("t|" + w + "|" + [...raw].slice(0, 10).join(""));
    }
  }
  return [...out];
}

async function getDetail(videoId, offset, edge) {
  const p = await pageAt(videoId, offset, edge);
  if (p.error) return { error: p.error };
  const c = p.c;
  const items = c.edges.map((e) => e && e.node).filter((n) => n && typeof n.contentOffsetSeconds === "number").map((n) => ({ id: n.id, o: n.contentOffsetSeconds, k: tokens(n.message && n.message.fragments) }));
  const offs = items.map((x) => x.o);
  return { items, count: items.length, first: offs.length ? Math.min(...offs) : null, last: offs.length ? Math.max(...offs) : null, hasNext: !!(c.pageInfo && c.pageInfo.hasNextPage), stale: p.stale };
}

// 0.3.0: ある区間 [start, end) のコメントを全部数える (シークバーにマウスを乗せた 1 分の数え直し用)。
// 「何秒目から」で頼み直しながら進む。重なりは id で除く。多すぎる区間は 30 回で打ち切り (毎分 500 件の 1 分で 18 回ほど)、complete:false で返す
async function getCount(videoId, start, end, edge, maxPages) {
  const ids = new Map(); let off = Math.max(0, Math.floor(start)), pages = 0, complete = false, seen = start; // id → 秒 (0.13.0: 30 秒ごとの件数に使う)
  const cap = Math.max(30, Math.min(400, Number(maxPages) || 30)); // 0.11.0: 呼ぶ側が上限を決める (詳細生成は 300)
  while (pages < cap) {
    const p = await pageAt(videoId, off, edge);
    pages += 1 + (p.tries || 0);
    if (p.error) return { error: p.error, pages };
    if (p.stale) return { count: ids.size, complete: false, stale: true, pages }; // 古い答えしか返らない: 数え直しは後回し (0.3.1)
    const c = p.c;
    let last = -1;
    for (const e of c.edges) { const n = e && e.node; if (!n || typeof n.contentOffsetSeconds !== "number") continue; last = Math.max(last, n.contentOffsetSeconds); if (n.contentOffsetSeconds >= start && n.contentOffsetSeconds < end) ids.set(n.id, n.contentOffsetSeconds); }
    seen = Math.max(seen, last);
    if (last >= end || !(c.pageInfo && c.pageInfo.hasNextPage)) { complete = true; break; }
    off = Math.max(off + 1, Math.floor(last));
  }
  // 0.13.0: 数え切れたら 30 秒ごとの件数も返す (拡大表示用。問い合わせは増えない)
  let hist = null;
  if (complete) { hist = new Array(Math.max(1, Math.ceil((end - start) / 30))).fill(0); for (const o of ids.values()) { const k = Math.floor((o - start) / 30); if (k >= 0 && k < hist.length) hist[k]++; } }
  return { count: ids.size, complete, pages, covered: Math.min(seen, end), hist }; // covered: どこまで数えたか (数え切れなかったときに使う)
}

// 0.4.0: そのアーカイブから作られたクリップ (何秒目から・再生数・題名)。100 本ずつ、最大 5 回
async function getClips(videoId) {
  const list = []; let after = null;
  for (let page = 0; page < 5; page++) {
    const j = await gql({ query: `query{video(id:${JSON.stringify(String(videoId))}){clips(first:100${after ? ',after:' + JSON.stringify(after) : ''}){edges{cursor node{id slug title viewCount videoOffsetSeconds durationSeconds thumbnailURL}} pageInfo{hasNextPage}}}}` });
    const c = j && j.data && j.data.video && j.data.video.clips;
    if (!c) return list.length ? { clips: list } : { error: (j && j.errors && j.errors[0] && j.errors[0].message) || 'no clips field' };
    for (const e of c.edges || []) { const n = e && e.node; if (n && typeof n.videoOffsetSeconds === 'number') list.push({ id: n.id, slug: n.slug, title: n.title || '', views: n.viewCount || 0, o: n.videoOffsetSeconds, len: n.durationSeconds || 0, thumb: n.thumbnailURL || '' }); }
    const last = c.edges && c.edges.length ? c.edges[c.edges.length - 1].cursor : null;
    if (!c.pageInfo || !c.pageInfo.hasNextPage || !last) break;
    after = last;
  }
  return { clips: list };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  let p;
  // 0.8.0: ページを離れる瞬間の保存はページ側だと届かないことがあるので、こちらで書く
  if (msg && msg.type === 'save') { chrome.storage.local.set(msg.set).then(() => (msg.remove && msg.remove.length ? chrome.storage.local.remove(msg.remove) : null)).catch(() => {}); return false; }
  if (msg && msg.type === 'archive') p = enqueue(() => getArchive(msg.login));
  else if (msg && msg.type === 'video') p = enqueue(() => getVideo(msg.id));
  else if (msg && msg.type === 'storyboard') p = enqueue(() => getStoryboard(msg.id));
  else if (msg && msg.type === 'comments') p = enqueue(() => getComments(msg.videoId, msg.offset, msg.edge));
  else if (msg && msg.type === 'detail') p = enqueue(() => getDetail(msg.videoId, msg.offset, msg.edge));
  else if (msg && msg.type === 'clips') p = enqueue(() => getClips(msg.videoId));
  else if (msg && msg.type === 'count') p = enqueue(() => getCount(msg.videoId, msg.start, msg.end, msg.edge, msg.maxPages));
  else return false;
  p.then(sendResponse);
  return true;
});
