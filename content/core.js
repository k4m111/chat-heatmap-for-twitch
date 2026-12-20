// Chat Heatmap for Twitch: 共通の定数・状態・小さな道具。設定の反映 (applyOpts) もここ。
// content/ のファイルは同じ隔離環境 (拡張機能だけの世界) で順に読み込まれ、上の方で宣言したものを共有する。
// アーカイブ (twitch.tv/videos/番号) と、Twitch の巻き戻しで追っかけ再生しているライブのシークバーの上に、
// チャットの量の山を描く。コメントは bg.js が Twitch から「何秒目から約 60 件」の形で取ってくる。

const TAG = '[ChatHeatmap]';
const log = (...a) => {
  try { console.log(TAG, ...a); } catch {}
  const sink = globalThis.CHM_LOG_SINK; if (!sink) return; // 開発用のログの送り先 (ふだんは無い)
  try {
    const text = a.map((v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch { return String(v); } }).join(' ').slice(0, 1500);
    sink('info', text);
  } catch {}
};

const RESERVED = ['videos', 'directory', 'settings', 'search', 'downloads', 'p', 'u', 'subscriptions', 'inventory', 'wallet', 'drops', 'friends', 'messages', 'turbo', 'prime', 'jobs', 'store', 'clips'];
const RECORDING_BIN = 60;          // 録画中のアーカイブは 60 秒ごと
const BIN_MIN = 30, BIN_MAX = 180; // 録画が終わったアーカイブは 200 区間前後になるように 30〜180 秒
const RECENT_SEC = 300;            // 録画中、最新から 5 分以内の区間はあとで取り直す
const REFETCH_MS = 120000;         // その取り直しの間隔
const WORKERS = 2;
const SAVE_MS = 30000;             // 0.8.0: 取得中の保存は 30 秒ごと (閉じる・切り替える・取得完了のときはすぐ)
const LEADS = [5, 15, 30, 45];     // 0.8.0: 飛び先 (盛り上がり始めの何秒前) の選択肢。既定は LEAD
const FONT = { s: 0.9, m: 1, l: 1.15 }; // 0.8.0: 一覧の文字の大きさ
const KEEP_VIDEOS = 60;            // 保存しておくアーカイブの数
const H = 28;                      // 山の高さ (px)
const REFINE_STEP = 15;            // 盛り上がりを細かく特定するときの問い合わせ間隔 (秒)
const RISE_BACK = 180, RISE_GAP = 25; // 0.11.0: 盛り上がり始めをさかのぼる最大秒数と、半分を続けて下回ったとみなす秒数
const BUCKET = 5;                  // そのときの集計の細かさ (秒)
const REFINED_V = 4;              // 1.0.2: 細かい特定の保存の版。決め方を変えたら上げて、保存済みのものを測り直す (3: 0.11.0〜、4: 頂点を区間の中で探す)
const LEAD = 15;                   // 盛り上がり始めの何秒前へ飛ぶか (チャットは出来事より遅れて盛り上がる)
const CANDIDATES = 10, CANDIDATES_SHORT = 6; // 細かく測る候補の数 (30 分未満のアーカイブは 6)。0.3.0
const MARKS = 5, MARKS_SHORT = 3;            // そのうちシークバーに印を出す数
const SCREEN_CAP = 150;                     // 1 本あたりの数え直しの上限 (区間数の 1/3 の方が多ければそちら)。0.3.2
const TIME_MODES = ['live', 'start', 'clock']; // 0.21.0: 追っかけ再生の時刻の出し方 (ライブから・配信開始から・時計の時刻)
const DEFAULT_KEYS = { next: { code: 'KeyN', shift: false, ctrl: false, alt: false }, prev: { code: 'KeyN', shift: true, ctrl: false, alt: false } };
const FINE = 30; // 0.13.0: 拡大表示用に残す件数の刻み (秒)

const S = { enabled: true, busy: false, key: null, data: null, version: 0, workers: 0, refining: false, refineFail: new Set(), refineRetry: new Map(), refineTried: new Set(), twitchWaitUntil: 0, archive: new Map(), el: null, sig: '', errors: 0, pauseUntil: 0, saveTimer: 0, startedAt: 0, requests: 0, doneLogged: false, peaks: [], peaksVer: -1, keys: DEFAULT_KEYS, seekEl: null, dur: 0, toastTimer: 0, counting: false, countingBin: -1, hoverX: null, hoverTimer: 0, listVer: -1 };

const send = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; if (r && r.waitUntil > S.twitchWaitUntil) { S.twitchWaitUntil = r.waitUntil; S.version++; } res(r || { error: 'no response' }); }); } catch (e) { res({ error: String(e) }); } });
const twitchWaiting = () => Date.now() < S.twitchWaitUntil; // 0.22.3: Twitch に断られて休んでいる間
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0'); };

// 0.5.0: 表示の切り替え (山・盛り上がりの印・クリップの印・マウス位置の毎分)、印の数、言語、初回の案内
const { tr } = globalThis.CHM_I18N;
const DEFAULT_SHOW = { heat: true, marks: true, clips: true, hover: true, rise: true, seen: true };
S.show = DEFAULT_SHOW; S.markCount = MARKS; S.hintShown = true; S.heatAlpha = 100; S.listAlpha = 95; S.lead = LEAD; S.listFont = 'm'; S.detailMode = 'auto'; S.hillColor = '#9147ff'; S.hillH = {}; S.timeMode = 'live'; S.idx = null;
const clampN = (v, lo, hi, def) => (typeof v === 'number' && v >= lo && v <= hi ? v : def);
const applyOpts = (o) => {
  if ('show' in o) S.show = Object.assign({}, DEFAULT_SHOW, o.show || {});
  if ('markCount' in o) S.markCount = [3, 5, 10].includes(o.markCount) ? o.markCount : MARKS;
  if ('lang' in o) globalThis.CHM_I18N.setLang(o.lang || 'auto');
  if ('heatAlpha' in o) { S.heatAlpha = clampN(o.heatAlpha, 20, 100, 100); applyHeatAlpha(); }
  if ('lead' in o) S.lead = Math.round(clampN(o.lead, 0, 60, LEAD));
  if ('listFont' in o) S.listFont = FONT[o.listFont] ? o.listFont : 'm';
  if ('detailMode' in o) S.detailMode = o.detailMode === 'button' ? 'button' : 'auto';
  if ('hillColor' in o) { S.hillColor = /^#[0-9a-f]{6}$/i.test(o.hillColor || '') ? o.hillColor.toLowerCase() : '#9147ff'; const zp = document.getElementById('tw-chat-heatmap-zoom'); if (zp) zp.dataset.ver = ''; }
  S.version++; S.peaksVer = -1;
  const lp = document.getElementById(LIST_ID); if (lp) { applyFont(lp); updateCols(lp); if (S.data) fillList(lp, S.data); }
};
