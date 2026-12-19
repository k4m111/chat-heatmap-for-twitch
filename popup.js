const { tr, setLang } = globalThis.CHM_I18N;
const DEFAULT_KEYS = { next: { code: 'KeyN', shift: false, ctrl: false, alt: false }, prev: { code: 'KeyN', shift: true, ctrl: false, alt: false } };
const $ = (id) => document.getElementById(id), msg = $('msg');
let keys = DEFAULT_KEYS, waiting = null, savedN = 0;
const keyName = (code) => code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5) : code.startsWith('Numpad') ? tr('numpad') + code.slice(6) : ({ Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' })[code] || code;
const label = (k) => [k.ctrl && 'Ctrl', k.alt && 'Alt', k.shift && 'Shift', keyName(k.code)].filter(Boolean).join('+');
const say = (t) => { msg.textContent = t || ''; };
function paintText() {
  document.documentElement.lang = globalThis.CHM_I18N.lang;
  $('name').textContent = chrome.i18n.getMessage('extName') || 'Chat Heatmap for Twitch';
  $('ver').textContent = tr('version', chrome.runtime.getManifest().version);
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });
  $('lang').options[0].textContent = tr('langAuto');
  if (!resetArmed) $('resetAll').textContent = tr('resetAll'); else $('resetAll').textContent = tr('resetAllConfirm');
  $('onWrap').title = tr('on');
  $('saved').textContent = tr('saved', savedN);
  for (const n of ['next', 'prev']) { const el = $('k-' + n); el.textContent = waiting === n ? tr('pressKey') : label(keys[n]); el.className = waiting === n ? 'wait' : ''; }
}
function refresh() {
  chrome.storage.local.get(null, (o) => {
    setLang(o.lang || 'auto');
    $('on').checked = o.enabled !== false;
    document.body.classList.toggle('off', o.enabled === false);
    $('lang').value = o.lang || 'auto';
    keys = (o.keys && o.keys.next && o.keys.prev) ? Object.assign({}, DEFAULT_KEYS, o.keys) : DEFAULT_KEYS;
    savedN = Object.keys(o).filter((k) => k.startsWith('hm:') && k !== 'hm:index').length;
    paintText();
  });
}
$('on').addEventListener('change', (e) => chrome.storage.local.set({ enabled: e.target.checked }, refresh));
$('lang').addEventListener('change', (e) => chrome.storage.local.set({ lang: e.target.value }, refresh));
// 設定を既定に戻す: 押し間違いを防ぐため、4 秒以内にもう一度押したときだけ戻す。保存したデータと言語はそのまま
let resetArmed = false, resetTimer = 0;
$('resetAll').addEventListener('click', () => {
  if (!resetArmed) { resetArmed = true; paintText(); clearTimeout(resetTimer); resetTimer = setTimeout(() => { resetArmed = false; paintText(); }, 4000); return; }
  resetArmed = false; clearTimeout(resetTimer);
  chrome.storage.local.remove(['enabled', 'show', 'markCount', 'keys', 'heatAlpha', 'listAlpha', 'lead', 'listFont', 'detailMode', 'zoomMode', 'hillColor', 'hillH', 'timeMode', 'listGeom', 'listPrefs', 'listBg'], () => { say(tr('resetAllDone')); refresh(); });
});
document.querySelectorAll('button[data-k]').forEach((b) => b.addEventListener('click', () => { waiting = b.dataset.k; say(''); paintText(); }));
document.addEventListener('keydown', (e) => {
  if (!waiting) return;
  e.preventDefault();
  if (e.code === 'Escape') { waiting = null; paintText(); return; }
  if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
  const plain = !e.ctrlKey && !e.altKey && !e.shiftKey; // Twitch のプレイヤーで使われているキーは避ける
  if (plain && ['Space', 'KeyK', 'KeyF', 'KeyM', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(e.code)) { say(tr('keyUsed', label({ code: e.code }))); return; }
  const k = { code: e.code, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey };
  if (['next', 'prev'].some((n) => n !== waiting && keys[n] && label(k) === label(keys[n]))) { say(tr('keySame')); return; }
  keys = { ...keys, [waiting]: k }; waiting = null; say('');
  chrome.storage.local.set({ keys }, refresh);
});
$('reset').addEventListener('click', () => { keys = DEFAULT_KEYS; waiting = null; chrome.storage.local.set({ keys }, refresh); });
$('clear').addEventListener('click', () => chrome.storage.local.get(null, (o) => {
  chrome.storage.local.remove(Object.keys(o).filter((k) => k.startsWith('hm:')), () => { chrome.storage.local.set({ cleared: Date.now() }); say(tr('cleared')); refresh(); });
}));
$('usage').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('help.html#usage') }));
$('privacy').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('help.html#privacy') }));
refresh();
