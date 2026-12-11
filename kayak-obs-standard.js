// kayak-obs-standard.js - Standard-Anbindung OBS Studio (obs-websocket v5) fuer kayak-softframe.
// Andere Anbindung: eigene Datei kayak-obs-NAME.js daneben legen und mit $env:KAYAK_OBS_MODULE="NAME" starten.
// kayak-obs.js – OBS-Anbindung fuer das Kayak Soft-Frame (obs-websocket v5, ab OBS 28)
//
// - Beim Verbinden: Szenenliste aus OBS holen; die ersten 30 (Reihenfolge wie in der OBS-Szenenliste,
//   oben = 1) liegen auf den Eingaengen 1..30 (PGM, PST, Key-Bus).
// - OBS laeuft im Studio-Modus: PST = Vorschau, PGM = Programm.
// - CUT / AUTO -> Studio-Modus-Uebergang (Cut / Fade); Blendenhebel -> Ueberblendung nach Hebel-Tempo (KAYAK_OBS_LEVER).
// - Blendzeit vom Panel (Trans Rate, AUTO) -> Uebergangsdauer in OBS (50..20000 ms).
// - Key 1..4 -> Downstream-Keyer-Plugin (exeldro): Key-Bus-Quelle wird als Szene im DSK eingetragen,
//   Key CUT/MIX schaltet sie im DSK ein/aus. DSK 1..4 = die ersten 4 Tabs im DSK-Dock.
//
// Einstellungen (PowerShell, vor dem Start):
//   $env:KAYAK_OBS_URL  = "ws://192.168.5.100:4455" (Standard, Testaufbau; Studio spaeter 10.89.64.x)
//   $env:KAYAK_OBS_PASS = "passwort"             (falls in OBS Authentifizierung aktiv)
//   $env:KAYAK_OBS      = "0"                    (OBS-Anbindung aus)
//   $env:KAYAK_DSK1..4  = "Name"                 (DSK-Name statt Tab-Reihenfolge)
//   $env:KAYAK_OBS_FADE = "Name"                 (Uebergang fuer AUTO/Hebel/MIX, sonst erster "Fade"-Uebergang)

const crypto = require('crypto');

const URL = process.env.KAYAK_OBS_URL || 'ws://192.168.5.100:4455';
const PASS = process.env.KAYAK_OBS_PASS || '';
const ENABLED = process.env.KAYAK_OBS !== '0';
const MAX_SCENES = parseInt(process.env.KAYAK_OBS_SCENES || '30', 10);   // 15 Tasten x 2 (mit Shift)

let log = (...a) => console.log(...a);
let ws = null, ready = false, reqId = 0;
const pending = new Map();
const st = {
  scenes: [], allScenes: [],          // Index 0 = Eingang 1
  cutName: null, fadeName: null,
  dsk: [null, null, null, null],
  keySrc: [0, 0, 0, 0], keyOn: [false, false, false, false],
  durationMs: 1000, tbarActive: false, pendingPreview: null,
};

function getWS() {
  if (typeof WebSocket !== 'undefined') return WebSocket;   // Node 22+
  try { return require('ws'); } catch (e) { return null; }
}

function sha256b64(s) { return crypto.createHash('sha256').update(s).digest('base64'); }

function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

function request(type, data) {
  return new Promise((resolve) => {
    if (!ready) return resolve(null);
    const id = 'r' + (++reqId);
    pending.set(id, resolve);
    send({ op: 6, d: { requestType: type, requestId: id, requestData: data || {} } });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve(null); } }, 3000);
  });
}
// mehrere Anfragen garantiert in Reihenfolge
function batch(reqs) {
  return new Promise((resolve) => {
    if (!ready) return resolve(null);
    const id = 'b' + (++reqId);
    pending.set(id, resolve);
    send({ op: 8, d: { requestId: id, haltOnFailure: false, executionType: 0,
      requests: reqs.map(([t, d]) => ({ requestType: t, requestData: d || {} })) } });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve(null); } }, 3000);
  });
}
// wie request(), liefert aber {ok, comment, data} und loggt keinen Fehler
function requestRaw(type, data) {
  return new Promise((resolve) => {
    if (!ready) return resolve({ ok: false, comment: 'nicht verbunden', data: {} });
    const id = 'q' + (++reqId);
    const cb = (r) => resolve(r); cb.raw = true;
    pending.set(id, cb);
    send({ op: 6, d: { requestType: type, requestId: id, requestData: data || {} } });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ ok: false, comment: 'Zeitueberschreitung', data: {} }); } }, 3000);
  });
}
function vendor(type, data) {
  return request('CallVendorRequest', { vendorName: 'downstream-keyer', requestType: type,
    requestData: Object.assign({ view_name: '' }, data) });
}

// Panel-Tasten Shift+10..15 liegen auf internen Quellen (Frame-Lizenz nur 24 Eingaenge).
// Deren Codes (ShiftPST, 06.10.) werden auf die OBS-Szenen 25..30 gelegt.
// Aendern: $env:KAYAK_OBS_EXTRA = "00=25,90=26,91=27,92=28,99=29,f0=30" (Code hex = Szene)
const EXTRA = {};
(process.env.KAYAK_OBS_EXTRA || '00=25,90=26,91=27,92=28,99=29,f0=30').split(',').forEach(p => {
  const [c, n] = p.split('='); if (c && n) EXTRA[parseInt(c, 16)] = parseInt(n, 10);
});
function sceneNo(code) {
  if (code in EXTRA) return EXTRA[code];
  return (code >= 1 && code <= 24) ? code : 0;
}
function sceneOf(code) { const n = sceneNo(code); return (n >= 1 && n <= st.scenes.length) ? st.scenes[n - 1] : null; }
// v6a: Rueckmeldung OBS -> Panel (nur P/P): Szenenname -> Tastencode und aktuelle Programm-/Vorschau-Szene lesen
function codeOf(name) {
  if (!name) return -1;
  for (let c = 1; c <= 24; c++) if (sceneOf(c) === name) return c;
  for (const c of Object.keys(EXTRA)) if (sceneOf(parseInt(c, 10)) === name) return parseInt(c, 10);
  return -1;
}
async function readMix() {
  const p = await requestRaw('GetCurrentProgramScene');
  const v = await requestRaw('GetCurrentPreviewScene');
  const nm = (r) => r.ok ? (r.data.currentProgramSceneName || r.data.currentPreviewSceneName || r.data.sceneName || null) : null;
  return { pgm: nm(p), pst: nm(v) };
}
function clampMs(ms) { return Math.max(50, Math.min(20000, Math.round(ms))); }

async function setup() {
  const r = await request('GetSceneList');
  if (r && r.scenes) {
    // OBS liefert unten->oben; Anzeige in OBS ist oben->unten
    const list = r.scenes.slice().sort((a, b) => b.sceneIndex - a.sceneIndex).map(s => s.sceneName);
    st.allScenes = list;
    st.scenes = list.slice(0, MAX_SCENES);
    log(`[OBS] ${list.length} Szenen, Eingang 1..${st.scenes.length}:`);
    st.scenes.forEach((n, i) => {
      const c = Object.keys(EXTRA).find(k => EXTRA[k] === i + 1);
      log(`[OBS]   ${String(i + 1).padStart(2, '0')} = ${n}${c !== undefined ? `  (Panel-Code ${Number(c).toString(16).padStart(2, '0')})` : ''}`);
    });
  }
  const t = await request('GetSceneTransitionList');
  if (t && t.transitions) {
    const cut = t.transitions.find(x => x.transitionKind === 'cut_transition');
    const fade = process.env.KAYAK_OBS_FADE
      ? t.transitions.find(x => x.transitionName === process.env.KAYAK_OBS_FADE)
      : t.transitions.find(x => x.transitionKind === 'fade_transition');
    st.cutName = cut ? cut.transitionName : null;
    st.fadeName = fade ? fade.transitionName : (t.currentSceneTransitionName || null);
    const wipe = WIPES.transition ? t.transitions.find(x => x.transitionName === WIPES.transition)
                                  : t.transitions.find(x => x.transitionKind === 'wipe_transition');
    st.wipeName = wipe ? wipe.transitionName : null;
    log(`[OBS] Uebergaenge: CUT = "${st.cutName}", AUTO/MIX = "${st.fadeName}", WIPE = "${st.wipeName || '-'}"`);
    if (!st.wipeName) log('[OBS] Kein Wipe-Uebergang in OBS - fuer Panel-Wipes im Uebergangs-Dock "+" -> "Wischen" (Luma Wipe) anlegen');
  }
  await request('SetStudioModeEnabled', { studioModeEnabled: true });
  const d = await vendor('get_downstream_keyers', {});
  const keyers = d && d.responseData && d.responseData.downstream_keyers;
  for (let i = 0; i < 4; i++) {
    st.dsk[i] = process.env['KAYAK_DSK' + (i + 1)] || (keyers && keyers[i] ? keyers[i].name : null);
  }
  if (keyers) log(`[OBS] Downstream Keyer: ${st.dsk.map((n, i) => `Key${i + 1}=${n || '-'}`).join(', ')}`);
  else log('[OBS] Downstream-Keyer-Plugin nicht gefunden (Keys 1-4 ohne OBS)');
  // ASS erkennen: Version abfragen. Manche Versionen kennen die Versions-Anfrage nicht
  // ("No request was found by that name") - dann ist der Vendor trotzdem da.
  st.ass = false;
  if (ASS_ON) {
    const a = await requestRaw('CallVendorRequest', { vendorName: 'AdvancedSceneSwitcher',
      requestType: 'AdvancedSceneSwitcherVersion', requestData: {} });
    const vendorMissing = !a.ok && /vendor/i.test(a.comment);
    st.ass = a.ok || (!vendorMissing && /request/i.test(a.comment));
    const ver = a.ok && a.data.responseData ? a.data.responseData.version : '';
    log(st.ass ? `[ASS] Advanced Scene Switcher gefunden${ver ? ' (Version ' + ver + ')' : ''}`
               : `[ASS] Advanced Scene Switcher nicht gefunden (${a.comment || 'keine Antwort'}) – Meldungen aus`);
  }
  if (hooks.onReady) hooks.onReady();
}

function connect() {
  const WS = getWS();
  if (!WS) { log('[OBS] Kein WebSocket verfuegbar (Node 22+ oder "npm install ws") – OBS-Anbindung aus'); return; }
  try { ws = new WS(URL); } catch (e) { log('[OBS] Verbindung fehlgeschlagen:', e.message); return retry(); }
  const on = (ev, fn) => ws.addEventListener ? ws.addEventListener(ev, fn) : ws.on(ev, fn);
  on('message', (ev) => {
    const msg = JSON.parse(typeof ev === 'string' ? ev : (ev.data !== undefined ? ev.data : ev).toString());
    const d = msg.d || {};
    if (msg.op === 0) {                       // Hello
      const ident = { rpcVersion: 1 };
      if (d.authentication) {
        if (!PASS) log('[OBS] OBS verlangt ein Passwort: $env:KAYAK_OBS_PASS setzen');
        const secret = sha256b64(PASS + d.authentication.salt);
        ident.authentication = sha256b64(secret + d.authentication.challenge);
      }
      send({ op: 1, d: ident });
    } else if (msg.op === 2) {                // Identified
      ready = true; log(`[OBS] verbunden mit ${URL}`);
      setup().catch(e => log('[OBS] Setup-Fehler:', e.message));
    } else if (msg.op === 7 || msg.op === 9) {
      const fn = pending.get(d.requestId);
      if (!fn) return;
      pending.delete(d.requestId);
      if (msg.op === 7) {
        if (fn.raw) return fn({ ok: !!d.requestStatus.result, comment: d.requestStatus.comment || '', data: d.responseData || {} });
        if (!d.requestStatus.result) log(`[OBS] Fehler ${d.requestType}: ${d.requestStatus.comment || d.requestStatus.code}`);
        fn(d.requestStatus.result ? (d.responseData || {}) : null);
      } else {
        for (const r of d.results || []) if (!r.requestStatus.result) log(`[OBS] Fehler ${r.requestType}: ${r.requestStatus.comment || r.requestStatus.code}`);
        fn(d.results);
      }
    } else if (msg.op === 5) {                // Event
      if (d.eventType === 'SceneTransitionVideoEnded' || d.eventType === 'SceneTransitionEnded') {
        if (process.env.KAYAK_OBS_DEBUG === '1') log(`[OBS-EV] ${d.eventType}`);
        if (hooks.onObsMix) hooks.onObsMix(d.eventType);
        if (st.pendingPreview) { const p = st.pendingPreview; st.pendingPreview = null;
          setTimeout(() => request('SetCurrentPreviewScene', { sceneName: p }), 50); }
      } else if (d.eventType === 'VendorEvent' && d.eventData && d.eventData.vendorName === 'AdvancedSceneSwitcher') {
        const m = d.eventData.eventData && d.eventData.eventData.message;
        if (m !== undefined) { log(`[ASS] Meldung von OBS: ${m}`); if (hooks.onAssMessage) hooks.onAssMessage(String(m)); }
      } else if (d.eventType === 'CurrentProgramSceneChanged' || d.eventType === 'CurrentPreviewSceneChanged') {
        if (process.env.KAYAK_OBS_DEBUG === '1') log(`[OBS-EV] ${d.eventType}: "${(d.eventData && d.eventData.sceneName) || '?'}"`);
        if (hooks.onObsMix) hooks.onObsMix(d.eventType);
      } else if (d.eventType === 'SceneListChanged') {
        log('[OBS] Szenenliste geaendert – neu einlesen'); setup();
      }
    }
  });
  on('close', () => { if (ready) log('[OBS] Verbindung getrennt'); ready = false; retry(); });
  on('error', () => {});
}
let retryTimer = null;
function retry() { if (retryTimer) return; retryTimer = setTimeout(() => { retryTimer = null; connect(); }, 5000); }

// ---------------- Schnittstelle fuer das Soft-Frame ----------------
const hooks = {};
function nameFor(code) { const s = sceneOf(code); return s ? `"${s}"` : '(keine Szene)'; }

function preview(code) {
  const s = sceneOf(code); if (!s) return;
  request('SetCurrentPreviewScene', { sceneName: s });
}
function program(code) {
  const s = sceneOf(code); if (!s) return;
  const r = []; if (st.cutName) r.push(['SetCurrentSceneTransition', { transitionName: st.cutName }]);
  r.push(['SetCurrentProgramScene', { sceneName: s }]);
  batch(r);
}
// nach dem Tausch: newPgm = bisherige PST, newPst = bisheriges PGM
function cut(newPgm, newPst) {
  const p = sceneOf(newPgm); if (!p) return;
  const r = [['SetCurrentPreviewScene', { sceneName: p }]];
  if (st.cutName) r.push(['SetCurrentSceneTransition', { transitionName: st.cutName }]);
  r.push(['TriggerStudioModeTransition']);
  st.pendingPreview = sceneOf(newPst);
  batch(r);
}
function auto(newPgm, newPst, ms) {
  const p = sceneOf(newPgm); if (!p) return;
  const r = [['SetCurrentPreviewScene', { sceneName: p }]];
  const w = wipeRequests();
  if (w) r.push(...w);
  else if (st.fadeName) r.push(['SetCurrentSceneTransition', { transitionName: st.fadeName }]);
  r.push(['SetCurrentSceneTransitionDuration', { transitionDuration: clampMs(ms) }]);
  r.push(['TriggerStudioModeTransition']);
  st.pendingPreview = sceneOf(newPst);
  batch(r);
  if (w) wipeDone();
}
function setDuration(ms) {
  st.durationMs = clampMs(ms);
  request('SetCurrentSceneTransitionDuration', { transitionDuration: st.durationMs });
  log(`[OBS] Uebergangsdauer ${st.durationMs} ms`);
}
// Blendenhebel.
// OBS-Fehler: SetTBarPosition bewegt nur die Blende, nicht den T-Bar-Regler in OBS. Beim Loslassen
// liest OBS den Regler (0) und bricht ab -> Programm springt zurueck ("Manual transition cancelled").
// Darum Standard KAYAK_OBS_LEVER=speed: ab 10 % Hebelweg startet eine normale Ueberblendung, deren Dauer
// aus dem Hebel-Tempo geschaetzt wird. Hebel ganz zurueck -> OBS schneidet zurueck.
//   end  = erst am Anschlag schneiden     tbar = alte T-Bar-Steuerung (mit OBS-Fehler)
const LEVER_MODE = (process.env.KAYAK_OBS_LEVER || 'speed').toLowerCase();
const LEVER_TRIGGER = 0.10;
const lever = { active: false, started: false, t0: 0, p0: 0 };
function tbar(pos, newPgm, newPst) {
  if (!ready) return;
  if (!lever.active) { lever.active = true; lever.started = false; lever.t0 = Date.now(); lever.p0 = pos;
    if (LEVER_MODE === 'tbar' && st.fadeName) request('SetCurrentSceneTransition', { transitionName: st.fadeName }); }
  if (LEVER_MODE === 'tbar') { request('SetTBarPosition', { position: Math.max(0, Math.min(0.999, pos)), release: false }); return; }
  if (LEVER_MODE !== 'speed' || lever.started || pos < LEVER_TRIGGER) return;
  const dt = Math.max(1, Date.now() - lever.t0), dp = Math.max(0.01, pos - lever.p0);
  const est = Math.max(150, Math.min(5000, Math.round(dt / dp)));
  lever.started = true;
  auto(newPgm, newPst, est);
  setTimeout(() => request('SetCurrentSceneTransitionDuration', { transitionDuration: st.durationMs }), est + 300);
  log(`[OBS] Hebel -> Ueberblendung ${est} ms (aus Hebel-Tempo)`);
}
// am Anschlag; newPgm/newPst = Zustand NACH dem Tausch
function tbarEnd(newPgm, newPst) {
  if (!lever.active) return;
  const started = lever.started; lever.active = false; lever.started = false;
  if (LEVER_MODE === 'tbar') { st.pendingPreview = sceneOf(newPst); request('SetTBarPosition', { position: 1, release: true }); return; }
  if (!started) cut(newPgm, newPst);           // Hebel schneller als die Schwelle bzw. Modus "end"
}
// Hebel zurueck an den Start; pgm/pst = unveraenderter Zustand
function tbarAbort(pgm, pst) {
  if (!lever.active) return;
  const started = lever.started; lever.active = false; lever.started = false;
  if (LEVER_MODE === 'tbar') { request('SetTBarPosition', { position: 0, release: true }); return; }
  if (started) { cut(pgm, pst); log('[OBS] Hebel zurueck -> zurueckgeschnitten'); }
}

// ---------------- Advanced Scene Switcher (WarmUpTill) ----------------
// Panel-Ereignisse gehen als Websocket-Meldung an ASS. In ASS: Makro mit Bedingung
// "Websocket" -> "Meldung empfangen" (Text z. B. "EMEM 12", Regex moeglich: "EMEM (\d+)").
// Zusaetzlich bei E-MEM: Makro mit genau diesem Namen ("EMEM 12") wird direkt gestartet, falls vorhanden.
// Meldungen: EMEM n | PGM n | PST n | CUT | AUTO | LEVER | KEYk ON/OFF   (n = Szenen-Nr. 1..30)
// Abschalten: $env:KAYAK_ASS = "0"
const ASS_ON = process.env.KAYAK_ASS !== '0';
function assMessage(text) {
  if (!ASS_ON || !ready || !st.ass) return;
  request('CallVendorRequest', { vendorName: 'AdvancedSceneSwitcher', requestType: 'AdvancedSceneSwitcherMessage',
    requestData: { message: text } });
}
function assRunMacro(name) {
  if (!ASS_ON || !ready || !st.ass || st.assNoRun) return;
  requestRaw('CallVendorRequest', { vendorName: 'AdvancedSceneSwitcher', requestType: 'AdvancedSceneSwitcherRunMacro',
    requestData: { name } }).then(r => {
      if (!r.ok && /request/i.test(r.comment)) { st.assNoRun = true; log('[ASS] Diese ASS-Version kann Makros nicht direkt starten – nur Meldungen'); }
    });
}
function emem(n) { assMessage(`EMEM ${n}`); assRunMacro(`EMEM ${n}`); log(`[ASS] EMEM ${n}`); }

// ---------------- Joystick (Positionier) -> Bild-im-Bild ----------------
// Panel: 06 00 c5 00 [Gruppe] [Achse 14=X, 15=Y, 17=Z/Twist] [int16 Schritt], ca. alle 25 ms solange bewegt.
// Schritte 1:1 uebernehmen (Beschleunigung macht das Panel selbst). Twist -5..+5 (im Uhrzeigersinn +).
// Pixel pro Schritt: $env:KAYAK_JOY_PX (Standard 8).
// Ziel: Quelle in der aktuellen VORSCHAU-Szene (PST). Name per $env:KAYAK_JOY_ITEM, sonst die oberste Quelle.
// X/Y verschieben, Twist im Uhrzeigersinn = groesser. Abschalten: $env:KAYAK_JOY="0"
const JOY_ON = process.env.KAYAK_JOY !== '0';
const JOY_ITEM = process.env.KAYAK_JOY_ITEM || '';
const JOY_PX = parseFloat(process.env.KAYAK_JOY_PX || '8'), JOY_SCALE_STEP = 0.004;
// TFT-Regler (v5b): Size = Groesse, Crop = Beschnitt in Pixel der Quelle (im Uhrzeigersinn = mehr)
const JOY_SIZE_STEP = parseFloat(process.env.KAYAK_SIZE_STEP || '0.01');
const JOY_CROP_PX = parseFloat(process.env.KAYAK_CROP_PX || '4');
const JOY_CROP_AXES = { 0x41: 'cropRight', 0x42: 'cropLeft', 0x43: 'cropTop', 0x44: 'cropBottom' };
const joyState = { scene: null, id: null, name: '', tf: null, loading: false, last: 0,
  dx: 0, dy: 0, ds: 0, crop: { cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 }, dcrop: false,
  timer: null, group: null };
async function joyTarget(scene, idx) {
  if (idx === undefined) idx = joySel.idx;
  const r = await request('GetSceneItemList', { sceneName: scene });
  if (!r || !r.sceneItems || !r.sceneItems.length) return null;
  const items = r.sceneItems.slice().sort((a, b) => b.sceneItemIndex - a.sceneItemIndex);   // oben -> unten
  let it;
  if (JOY_ITEM) it = items.find(x => x.sourceName === JOY_ITEM);
  else if (idx != null) it = items.slice().reverse()[idx];                       // Key n = n-te von unten
  else it = items[0];
  if (!it) return null;
  const t = await request('GetSceneItemTransform', { sceneName: scene, sceneItemId: it.sceneItemId });
  if (!t || !t.sceneItemTransform) return null;
  return { id: it.sceneItemId, name: it.sourceName, tf: t.sceneItemTransform };
}
function joyFlush() {
  joyState.timer = null;
  const j = joyState;
  if (!j.tf || (!j.dx && !j.dy && !j.ds && !j.dcrop)) return;
  j.tf.positionX += j.dx; j.tf.positionY += j.dy;
  if (j.ds) { const f = Math.max(0.05, j.tf.scaleX * (1 + j.ds)); const k = f / j.tf.scaleX;
    j.tf.scaleX = f; j.tf.scaleY = Math.max(0.05, j.tf.scaleY * k); }
  const tfOut = { positionX: j.tf.positionX, positionY: j.tf.positionY, scaleX: j.tf.scaleX, scaleY: j.tf.scaleY };
  if (j.dcrop) {
    const sw = j.tf.sourceWidth || 1920, sh = j.tf.sourceHeight || 1080;
    for (const k of ['cropLeft', 'cropRight', 'cropTop', 'cropBottom']) {
      const max = (k === 'cropLeft' || k === 'cropRight') ? sw - 2 : sh - 2;
      j.tf[k] = Math.max(0, Math.min(max, Math.round((j.tf[k] || 0) + j.crop[k])));
      j.crop[k] = 0; tfOut[k] = j.tf[k];
    }
  }
  j.dx = j.dy = j.ds = 0; j.dcrop = false;
  request('SetSceneItemTransform', { sceneName: j.scene, sceneItemId: j.id, sceneItemTransform: tfOut });
}
async function joy(group, axis, val, pstCode) {
  if (!JOY_ON || !ready || !val) return;
  const now = Date.now(), j = joyState;
  const scene = sceneOf(pstCode);
  if (!scene) return;
  if (j.group !== group) { j.group = group; log(`[JOY] Joystick-Gruppe ${hex2(group)} -> Bild-im-Bild in der Vorschau`); }
  // nach 1 s Pause (oder neuer Szene) Ziel neu lesen, falls in OBS von Hand verschoben
  if (j.scene !== scene || now - j.last > 1000 || !j.tf) {
    if (j.loading) return;
    j.loading = true;
    const t = await joyTarget(scene);
    j.loading = false;
    if (!t) { if (j.scene !== scene) log(`[JOY] keine Quelle in "${scene}" gefunden`); j.scene = scene; j.tf = null; return; }
    if (j.scene !== scene || j.name !== t.name) log(`[JOY] bewegt "${t.name}" in "${scene}"`);
    Object.assign(j, { scene, id: t.id, name: t.name, tf: t.tf });
    const key = scene + '|' + t.id;
    if (!joySnap.has(key)) joySnap.set(key, Object.assign({}, t.tf));   // Ausgangslage fuer "Reset" merken
  }
  j.last = now;
  if (axis === 0x14) j.dx += val * JOY_PX;
  else if (axis === 0x15) j.dy -= val * JOY_PX;   // hoch = positiv, OBS-Y zaehlt nach unten
  else if (axis === 0x17) j.ds += val * JOY_SCALE_STEP;
  else if (axis === 0x30) j.ds += val * JOY_SIZE_STEP;                       // TFT Size
  else if (JOY_CROP_AXES[axis]) { j.crop[JOY_CROP_AXES[axis]] += val * JOY_CROP_PX; j.dcrop = true; }   // TFT Crop
  else return;
  if (!j.timer) j.timer = setTimeout(joyFlush, 50);
}
function hex2(n) { return (n & 0xff).toString(16).padStart(2, '0'); }

// Joystick-Reset (Panel-Taste im Joystick-Feld, Log 07.10.):
// 1. Druck: Quelle auf die Lage vor der ersten Joystick-Bewegung zuruecksetzen ("rueckgaengig").
// Weiterer Druck (oder nichts zum Zuruecksetzen): "An Bildschirm anpassen" (Seitenverhaeltnis bleibt, zentriert).
const joySnap = new Map();
// Delegate Key 1..4 (Delegate- und Keyer-Panel) waehlt die 1..4. Quelle von UNTEN in der Vorschau-Szene
// als Ziel fuer Joystick, Reset und TFT-Regler (v5).
const joySel = { idx: null };
async function selectItem(i, pstCode) {
  joySel.idx = i; joyState.last = 0; joyState.tf = null;
  const scene = sceneOf(pstCode);
  if (!ready || !scene) { log(`[JOY] Ziel: ${i + 1}. Quelle von unten`); return; }
  const t = await joyTarget(scene);
  log(t ? `[JOY] Ziel Key${i + 1}: "${t.name}" (${i + 1}. von unten in "${scene}")`
        : `[JOY] Ziel Key${i + 1}: in "${scene}" gibt es keine ${i + 1}. Quelle`);
}
async function joyReset(pstCode) {
  if (!JOY_ON || !ready) return;
  const scene = sceneOf(pstCode); if (!scene) return;
  const t = await joyTarget(scene);
  if (!t) { log(`[JOY] Reset: keine Quelle in "${scene}"`); return; }
  const key = scene + '|' + t.id, snap = joySnap.get(key), tf = t.tf;
  const same = snap && Math.abs(snap.positionX - tf.positionX) < 0.5 && Math.abs(snap.positionY - tf.positionY) < 0.5
    && Math.abs(snap.scaleX - tf.scaleX) < 1e-4;
  let set, what;
  if (snap && !same) {
    set = { positionX: snap.positionX, positionY: snap.positionY, scaleX: snap.scaleX, scaleY: snap.scaleY };
    what = 'zurueck auf Ausgangslage';
  } else {
    const v = await request('GetVideoSettings');
    const cw = v ? v.baseWidth : 1920, ch = v ? v.baseHeight : 1080;
    const sw = tf.sourceWidth || cw, sh = tf.sourceHeight || ch;
    const k = Math.min(cw / sw, ch / sh), w = sw * k, h = sh * k;
    const al = tf.alignment || 0;                       // 1 links, 2 rechts, 4 oben, 8 unten, 0 Mitte
    const x0 = (cw - w) / 2, y0 = (ch - h) / 2;
    const px = (al & 1) ? x0 : (al & 2) ? x0 + w : x0 + w / 2;
    const py = (al & 4) ? y0 : (al & 8) ? y0 + h : y0 + h / 2;
    set = { positionX: px, positionY: py, scaleX: k, scaleY: k };
    what = 'an Bildschirm angepasst';
  }
  joySnap.delete(key);
  await request('SetSceneItemTransform', { sceneName: scene, sceneItemId: t.id, sceneItemTransform: set });
  Object.assign(joyState, { scene, id: t.id, name: t.name, tf: Object.assign({}, tf, set), last: 0 });
  log(`[JOY] Reset "${t.name}" in "${scene}": ${what}`);
}


// ---------------- TFT-Werte (v5z): absolut + proportional, mit Rueckmeldung OBS -> TFT ----------------
// Das Modell im Soft-Frame (Size, X, Y, Twist, Crop) ist in "Panel-Einheiten"; hier wird es auf die OBS-Transformation abgebildet:
//   Size  : 100 = Quelle fuellt die Leinwand (An Bildschirm angepasst, z. B. 1920x1080), 50 = halb (960x540) ...  [1..400]
//   X / Y : -100..+100 = -Leinwandbreite..+Leinwandbreite bzw. -Leinwandhoehe..+Leinwandhoehe (1920 / 1080 px), 0 = Mitte, Y hoch = +
//   Crop  : rechts/links +-16 = ganze Quellbreite, oben/unten +-9 = ganze Quellhoehe (negativ = in OBS 0)
//   Twist : Grad, Panel gegen den Uhrzeiger = + (OBS dreht im Uhrzeigersinn = +)
// Der Bezugspunkt (Alignment: oben links, Mitte ...) der Quelle in OBS ist egal: die Lage wird ueber das Bildzentrum gerechnet.
// Aenderungen: $env:KAYAK_XY_RANGE (Einheiten fuer volle Leinwand, Standard 100).
const XY_RANGE = parseFloat(process.env.KAYAK_XY_RANGE || '100');
const SIZE_MIN = 1, SIZE_MAX = 400;
const CROP_UNITS = [16, 16, 9, 9];          // rechts, links, oben, unten
let canvasCache = null;
async function getCanvas() {
  if (canvasCache) return canvasCache;
  const v = await request('GetVideoSettings');
  if (v && v.baseWidth) canvasCache = { cw: v.baseWidth, ch: v.baseHeight };
  return canvasCache || { cw: 1920, ch: 1080 };
}
function anchorOff(al, w, h) {              // Ankerpunkt relativ zur Bildmitte (unrotiert)
  return [(al & 1) ? -w / 2 : (al & 2) ? w / 2 : 0, (al & 4) ? -h / 2 : (al & 8) ? h / 2 : 0];
}
function rotate(x, y, deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}
function srcDims(tf, cv) { return [tf.sourceWidth || cv.cw, tf.sourceHeight || cv.ch]; }
function fitScale(tf, cv) { const [sw, sh] = srcDims(tf, cv); return Math.min(cv.cw / sw, cv.ch / sh); }
function mapToObs(m, tf, cv) {
  const [sw, sh] = srcDims(tf, cv), al = tf.alignment || 0;
  const k0 = fitScale(tf, cv);
  const size = Math.max(SIZE_MIN, Math.min(SIZE_MAX, m.size));
  const ratio = (tf.scaleX && tf.scaleY) ? Math.abs(tf.scaleY / tf.scaleX) : 1;
  const sx = size / 100 * k0, sy = sx * ratio;
  const cr = [0, 1, 2, 3].map(n => Math.max(0, Math.round(m.crop[n] / CROP_UNITS[n] * (n < 2 ? sw : sh))));
  if (cr[0] + cr[1] > sw - 2) { const f = (sw - 2) / (cr[0] + cr[1]); cr[0] = Math.floor(cr[0] * f); cr[1] = Math.floor(cr[1] * f); }
  if (cr[2] + cr[3] > sh - 2) { const f = (sh - 2) / (cr[2] + cr[3]); cr[2] = Math.floor(cr[2] * f); cr[3] = Math.floor(cr[3] * f); }
  const W = sw * sx, H = sh * sy;            // ganze (unbeschnittene) Quelle
  const w = (sw - cr[0] - cr[1]) * sx, h = (sh - cr[2] - cr[3]) * sy;   // sichtbarer Teil
  const bcx = cv.cw / 2 + m.x / XY_RANGE * cv.cw, bcy = cv.ch / 2 - m.y / XY_RANGE * cv.ch;   // Mitte der ganzen Quelle
  const vcx = bcx + ((cr[1] - cr[0]) * sx) / 2, vcy = bcy + ((cr[2] - cr[3]) * sy) / 2;       // Mitte des sichtbaren Teils
  const rot = (((-m.tw) % 360) + 360) % 360;
  const [ax, ay] = anchorOff(al, w, h), [rx, ry] = rotate(ax, ay, rot);
  return { positionX: vcx + rx, positionY: vcy + ry, scaleX: sx, scaleY: sy, rotation: rot,
    cropRight: cr[0], cropLeft: cr[1], cropTop: cr[2], cropBottom: cr[3], boundsType: 'OBS_BOUNDS_NONE' };
}
function mapFromObs(tf, cv) {
  const [sw, sh] = srcDims(tf, cv), al = tf.alignment || 0;
  const k0 = fitScale(tf, cv);
  let sx = tf.scaleX, sy = tf.scaleY;
  if (tf.boundsType && tf.boundsType !== 'OBS_BOUNDS_NONE' && tf.boundsWidth && tf.boundsHeight) { sx = tf.boundsWidth / sw; sy = tf.boundsHeight / sh; }
  const cl = tf.cropLeft || 0, crr = tf.cropRight || 0, ct = tf.cropTop || 0, cb = tf.cropBottom || 0;
  const w = (sw - cl - crr) * sx, h = (sh - ct - cb) * sy;
  const rot = tf.rotation || 0;
  const [ax, ay] = anchorOff(al, w, h), [rx, ry] = rotate(ax, ay, rot);
  const vcx = tf.positionX - rx, vcy = tf.positionY - ry;
  const bcx = vcx - ((cl - crr) * sx) / 2, bcy = vcy - ((ct - cb) * sy) / 2;
  let tw = -rot; tw = ((tw % 360) + 360) % 360; if (tw > 180) tw -= 360;
  return { size: sx / k0 * 100, x: (bcx - cv.cw / 2) / cv.cw * XY_RANGE, y: (cv.ch / 2 - bcy) / cv.ch * XY_RANGE, tw,
    crop: [crr / sw * CROP_UNITS[0], cl / sw * CROP_UNITS[1], ct / sh * CROP_UNITS[2], cb / sh * CROP_UNITS[3]] };
}
// Modell -> OBS (entprellt, die letzte Vorgabe gewinnt)
const tftApply = { pend: null, timer: null, running: false, warnedBounds: false };
function setKey(i, m, pstCode) {
  if (!JOY_ON || !ready) return;
  tftApply.pend = { i, m: { size: m.size, x: m.x, y: m.y, tw: m.tw, crop: m.crop.slice() }, pst: pstCode };
  if (!tftApply.timer && !tftApply.running) tftApply.timer = setTimeout(tftRun, 50);
}
async function tftRun() {
  tftApply.timer = null;
  const p = tftApply.pend; if (!p) return;
  tftApply.pend = null; tftApply.running = true;
  try {
    const scene = sceneOf(p.pst); if (!scene) return;
    const t = await joyTarget(scene, p.i);
    if (!t) { log(`[TFT] Key${p.i + 1}: in "${scene}" gibt es keine ${p.i + 1}. Quelle`); return; }
    const cv = await getCanvas();
    if (t.tf.boundsType && t.tf.boundsType !== 'OBS_BOUNDS_NONE' && !tftApply.warnedBounds) {
      tftApply.warnedBounds = true; log(`[TFT] "${t.name}" hat eine Begrenzungsbox - wird auf "Keine Begrenzung" gestellt`); }
    const set = mapToObs(p.m, t.tf, cv);
    await request('SetSceneItemTransform', { sceneName: scene, sceneItemId: t.id, sceneItemTransform: set });
    Object.assign(joyState, { scene, id: t.id, name: t.name, tf: null, last: 0 });
    tftApply.lastSet = Date.now();
  } finally {
    tftApply.running = false;
    if (tftApply.pend && !tftApply.timer) tftApply.timer = setTimeout(tftRun, 50);
  }
}
// OBS -> Modell: liefert { size,x,y,tw,crop, opac?, lumaMin?, lumaMax?, name } oder null
async function readKey(i, pstCode) {
  if (!ready) return null;
  const scene = sceneOf(pstCode); if (!scene) return null;
  const t = await joyTarget(scene, i); if (!t) return null;
  const cv = await getCanvas();
  const m = mapFromObs(t.tf, cv); m.name = t.name; m.scene = scene;
  const f = kf.get(t.name);
  if (f && f.opacOk) m.opac = f.opac; else {
    const g = await requestRaw('GetSourceFilter', { sourceName: t.name, filterName: F_OPAC });
    if (g.ok && g.data.filterSettings && g.data.filterSettings.opacity != null) m.opac = g.data.filterSettings.opacity;
  }
  const g2 = (f && f.luma) ? null : await requestRaw('GetSourceFilter', { sourceName: t.name, filterName: F_LUMA });
  if (f && f.luma) { m.lumaMin = f.lumaMin; m.lumaMax = f.lumaMax; }
  else if (g2 && g2.ok && g2.data.filterSettings) { m.lumaMin = g2.data.filterSettings.luma_min || 0; m.lumaMax = g2.data.filterSettings.luma_max != null ? g2.data.filterSettings.luma_max : 1; }
  return m;
}

// ---------------- Wipes (Panel) -> OBS-Uebergang "Wischen" (Luma Wipe) ----------------
// Panel-Transitions-Typ (Bkgd): 01 = Mix -> Ueberblenden, 02 = Wipe 1, 03 = Wipe 2 -> Luma Wipe.
// Panel-Pattern-Nummer -> Luma-Bild ueber Tabelle in kayak-wipes.json (gleicher Ordner), sonst Standardtabelle.
// Luma-Bilder in OBS: barndoor-botleft/-h/-topleft/-v, blinds-h, box-botleft/-botright/-topleft/-topright, burst,
// checkerboard-small, circles, clock, cloud, curtain, fan, fractal, iris, linear-h/-topleft/-topright/-v,
// parallel-zigzag-h/-v, sinus9, spiral, square, squares, stripes, strips-h/-v, watercolor, zigzag-h/-v (.png)
const WIPES = (() => {
  const def = { transition: '', softness: 0.03, invert: false, fallback: 'linear-h.png',
    patterns: { 1: 'linear-h.png', 2: 'linear-v.png', 3: 'box-topleft.png', 4: 'box-topright.png',
      5: 'box-botright.png', 6: 'box-botleft.png', 7: 'barndoor-v.png', 9: 'barndoor-h.png',
      20: 'iris.png', 21: 'circles.png', 22: 'square.png', 47: 'clock.png' } };
  try {
    const f = require('path').join(__dirname, 'kayak-wipes.json');
    const j = JSON.parse(require('fs').readFileSync(f, 'utf8'));
    return Object.assign(def, j, { patterns: Object.assign({}, j.patterns || def.patterns) });
  } catch (e) { return def; }
})();
const wipeState = { type: 1, pattern: { 1: 1, 2: 1 }, rev: false };
// Normal/Reverse (v5e): nach jedem Wipe wird "Umkehren" automatisch umgeschaltet -> der naechste Wipe laeuft
// als Rueckweg (z. B. Iris auf -> Iris zu). Wechsel von Muster oder Typ beginnt wieder "normal".
// Aus: "nr": false in kayak-wipes.json oder $env:KAYAK_WIPE_NR="0".
const WIPE_NR = process.env.KAYAK_WIPE_NR !== '0' && WIPES.nr !== false;
function lumaFor(pat) { return WIPES.patterns[pat] || WIPES.patterns[String(pat)] || WIPES.fallback; }
function wipeRequests() {
  if (wipeState.type !== 2 && wipeState.type !== 3) return null;
  if (!st.wipeName) return null;
  const pat = wipeState.pattern[wipeState.type - 1];
  return [['SetCurrentSceneTransition', { transitionName: st.wipeName }],
          ['SetCurrentSceneTransitionSettings', { transitionSettings: { luma_image: lumaFor(pat),
            luma_softness: WIPES.softness, luma_invert: !!WIPES.invert !== (WIPE_NR && wipeState.rev) }, overlay: true }]];
}
// nach einem ausgeloesten Wipe fuer den naechsten umschalten
function wipeDone() {
  if (!WIPE_NR || (wipeState.type !== 2 && wipeState.type !== 3) || !st.wipeName) return;
  wipeState.rev = !wipeState.rev;
  log(`[OBS] Naechster Wipe: ${wipeState.rev ? 'umgekehrt (Rueckweg)' : 'normal'}`);
}
function setTransType(typ) {
  if (typ !== wipeState.type) wipeState.rev = false;
  wipeState.type = typ;
  const n = { 1: 'Mix', 2: 'Wipe 1', 3: 'Wipe 2' }[typ] || typ;
  log(`[OBS] Transitions-Typ ${n}${typ >= 2 ? ` -> "${st.wipeName || 'kein Wipe-Uebergang!'}" mit ${lumaFor(wipeState.pattern[typ - 1])}` : ''}`);
}
function setWipePattern(w, pat) {
  if (wipeState.pattern[w] !== pat) wipeState.rev = false;
  wipeState.pattern[w] = pat;
  log(`[OBS] Wipe ${w} Pattern ${pat} -> ${lumaFor(pat)}${WIPES.patterns[pat] ? '' : ' (nicht in Tabelle, Standard)'}`);
}

// ---------------- FTB (Fade to Black) ----------------
// Panel FTB -> OBS-Schnellübergang "Schwarzüberblende" (Studio-Modus). OBS legt die Standard-Schnellübergänge
// mit IDs 1 = Schnitt, 2 = Überblenden, 3 = Schwarzüberblende an; jeder hat ein internes Tastenkürzel
// "OBSBasic.QuickTransition.<ID>", das per TriggerHotkeyByName ausgelöst wird (keine Taste in OBS nötig).
// Andere ID: $env:KAYAK_FTB = "4". Dauer = Dauer des Schnellübergangs in OBS (Standard 300 ms).
const FTB_HOTKEY = 'OBSBasic.QuickTransition.' + (process.env.KAYAK_FTB || '3');
let ftbOn = false;
function ftb() {
  if (!ready) return;
  ftbOn = !ftbOn;
  request('TriggerHotkeyByName', { hotkeyName: FTB_HOTKEY });
  assMessage(ftbOn ? 'FTB ON' : 'FTB OFF');
  log(`[OBS] FTB -> ${ftbOn ? 'Schwarz' : 'zurück'} (${FTB_HOTKEY})`);
}

// ---------------- Keyer-Encoder OPAC / GAIN / CLIP -> OBS-Filter (v5d) ----------------
// Wirkt auf die Quelle des Keys (n-te von unten in PST). Filter haengen an der QUELLE (gilt in allen Szenen).
//   OPAC -> Filter "Kayak Opacity" (Farbkorrektur, opacity 0..1)
//   CLIP -> Filter "Kayak Luma" (Luma Key, luma_min = Schwelle), HI/GAIN -> luma_max (Clip Low = Luma Min, Clip Hi = Luma Max; Glaettung bleibt wie in OBS eingestellt)
// Schritte: $env:KAYAK_OPAC_STEP (0.02), $env:KAYAK_LUMA_STEP (0.005)
const OPAC_STEP = parseFloat(process.env.KAYAK_OPAC_STEP || '0.02');
const LUMA_STEP = parseFloat(process.env.KAYAK_LUMA_STEP || '0.005');
const F_OPAC = 'Kayak Opacity', F_LUMA = 'Kayak Luma';
const kf = new Map();   // sourceName -> { ready: Promise, opac, lumaMin, lumaMax, dirty:Set, timer }
const clamp01 = (v, hi = 1) => Math.max(0, Math.min(hi, v));
async function ensureFilter(src, name, kind, defaults) {
  const g = await requestRaw('GetSourceFilter', { sourceName: src, filterName: name });
  if (g.ok) return Object.assign({}, defaults, g.data.filterSettings || {});
  await request('CreateSourceFilter', { sourceName: src, filterName: name, filterKind: kind, filterSettings: defaults });
  log(`[KEYF] Filter "${name}" an "${src}" angelegt`);
  return Object.assign({}, defaults);
}
function kfFlush(src) {
  const f = kf.get(src); if (!f) return; f.timer = null;
  if (f.dirty.has('opac')) request('SetSourceFilterSettings', { sourceName: src, filterName: F_OPAC, filterSettings: { opacity: f.opac }, overlay: true });
  if (f.dirty.has('luma')) request('SetSourceFilterSettings', { sourceName: src, filterName: F_LUMA,
    filterSettings: { luma_min: f.lumaMin, luma_max: f.lumaMax }, overlay: true });
  f.dirty.clear();
}
async function keyFilter(i, kind, val, pstCode, abs) {
  if (!ready) return;
  const scene = sceneOf(pstCode); if (!scene) return;
  if (joySel.idx !== i) joySel.idx = i;
  const t = await joyTarget(scene);
  if (!t) return;
  const src = t.name;
  let f = kf.get(src);
  if (!f) {
    f = { opac: 1, lumaMin: 0, lumaMax: 1, dirty: new Set(), timer: null, ready: null, luma: false, opacOk: false };
    kf.set(src, f);
  }
  if (kind === 'opac' && !f.opacOk) {
    f.opacOk = true;
    f.readyOpac = ensureFilter(src, F_OPAC, 'color_filter_v2', { opacity: 1.0 }).then(st2 => { f.opac = st2.opacity != null ? st2.opacity : 1; });
  }
  if (kind !== 'opac' && !f.luma) {
    f.luma = true;
    f.readyLuma = ensureFilter(src, F_LUMA, 'luma_key_filter_v2', { luma_max: 1.0, luma_max_smooth: 0.0, luma_min: 0.0, luma_min_smooth: 0.0 })
      .then(st2 => { f.lumaMin = st2.luma_min || 0; f.lumaMax = st2.luma_max != null ? st2.luma_max : 1; });
  }
  await (kind === 'opac' ? f.readyOpac : f.readyLuma);
  // abs (v5z): Absolutwert in OBS-Einheiten (Opacity 0..1, Clip = luma_min 0..1, Hi = luma_max 0..1)
  if (kind === 'opac') { f.opac = clamp01(abs !== undefined ? abs : f.opac + val * OPAC_STEP); f.dirty.add('opac'); }
  else if (kind === 'clip') { f.lumaMin = clamp01(abs !== undefined ? abs : f.lumaMin + val * LUMA_STEP); f.dirty.add('luma'); }
  else if (kind === 'gain') { f.lumaMax = clamp01(abs !== undefined ? abs : f.lumaMax + val * LUMA_STEP); f.dirty.add('luma'); }
  if (!f.timer) f.timer = setTimeout(() => kfFlush(src), 60);
  const now = Date.now();
  if (!f.lastLog || now - f.lastLog > 800) { f.lastLog = now;
    log(`[KEYF] Key${i + 1} "${src}": Opacity ${Math.round(f.opac * 100)} %, Clip ${f.lumaMin.toFixed(3)}, Hi ${f.lumaMax.toFixed(3)}`); }
}

// ---------------- Ebene 7 (CUT/MIX) -> Schwarz ----------------
// Ersetzt die FTB-Taste: Panel-Ebene 7 CUT/MIX schneidet bzw. blendet das Programm auf die Szene "Black"
// (Name: $env:KAYAK_BLACK_SCENE) und beim zweiten Druck zurueck auf die vorherige Programm-Szene.
// Die Vorschau (PST) bleibt danach unveraendert. MIX nutzt die Blendzeit der Ebene 7 vom Panel.
const BLACK_SCENE = process.env.KAYAK_BLACK_SCENE || 'Black';
const blackState = { on: false, prev: null };
async function black(on, ms, pstCode) {
  if (!ready) return;
  if (on && !st.allScenes.includes(BLACK_SCENE)) { log(`[OBS] Szene "${BLACK_SCENE}" fehlt in OBS - bitte anlegen`); return; }
  let target;
  if (on) {
    const r = await request('GetCurrentProgramScene');
    blackState.prev = r ? (r.currentProgramSceneName || r.sceneName) : null;
    if (blackState.prev === BLACK_SCENE) return;
    target = BLACK_SCENE;
  } else {
    target = blackState.prev || sceneOf(pstCode);
    if (!target) return;
  }
  blackState.on = on;
  // Direkt aufs Programm (wie PGM-Bus): im Studio-Modus macht OBS daraus einen Uebergang mit dem aktuellen
  // Uebergang/Dauer, die Vorschau bleibt unangetastet. (v4k nutzte Vorschau+Trigger -> lief nicht.)
  const r = [];
  if (ms > 0 && st.fadeName) r.push(['SetCurrentSceneTransition', { transitionName: st.fadeName }],
    ['SetCurrentSceneTransitionDuration', { transitionDuration: clampMs(ms) }]);
  else if (st.cutName) r.push(['SetCurrentSceneTransition', { transitionName: st.cutName }]);
  r.push(['SetCurrentProgramScene', { sceneName: target }]);
  await batch(r);
  if (ms > 0) setTimeout(() => request('SetCurrentSceneTransitionDuration', { transitionDuration: st.durationMs }), clampMs(ms) + 300);
  assMessage(on ? 'BLACK ON' : 'BLACK OFF');
  log(`[OBS] Ebene 7 ${ms > 0 ? 'MIX' : 'CUT'} -> ${on ? '"' + BLACK_SCENE + '"' : 'zurueck auf "' + target + '"'}`);
}

// Keys 1..4 (i = 0..3)
function keySource(i, code) {
  st.keySrc[i] = code;
  const s = sceneOf(code), dsk = st.dsk[i];
  if (!s || !dsk) return;
  // neue Szene eintragen (ist der Key an: gleich umschalten), danach alle anderen Szenen aus dem DSK entfernen,
  // damit im DSK immer nur die aktuelle Key-Quelle steht
  (async () => {
    await vendor('dsk_add_scene', { dsk_name: dsk, scene: s });
    if (st.keyOn[i]) await vendor('dsk_select_scene', { dsk_name: dsk, scene: s });
    const d = await vendor('get_downstream_keyer', { dsk_name: dsk });
    const list = (d && d.responseData && d.responseData.scenes) || [];
    const old = list.map(x => x.name).filter(n => n && n !== s);
    for (const n of old) await vendor('dsk_remove_scene', { dsk_name: dsk, scene: n });
    log(`[OBS] Key${i + 1} -> DSK "${dsk}" Quelle ${nameFor(code)}${old.length ? ` (entfernt: ${old.join(', ')})` : ''}`);
  })();
}
async function keySwitch(i, on, ms) {
  st.keyOn[i] = on;
  const dsk = st.dsk[i]; if (!dsk || !ready) return;
  const tr = ms > 0 ? st.fadeName : st.cutName;
  // DSK nimmt beim Einschalten den "Show"-, beim Ausschalten den "Hide"-Uebergang, falls im Dock gesetzt,
  // sonst den normalen. Darum alle passenden setzen, damit immer Panel-Typ (CUT/MIX) und -Dauer gelten.
  if (tr) for (const tt of ['match', on ? 'show' : 'hide'])
    await vendor('dsk_set_transition', { dsk_name: dsk, transition: tr, transition_type: tt,
      transition_duration: ms > 0 ? clampMs(ms) : 0 });
  const s = on ? (sceneOf(st.keySrc[i]) || '') : '';
  if (on && !s) { log(`[OBS] Key${i + 1}: keine Quelle gewaehlt`); return; }
  if (on) await vendor('dsk_add_scene', { dsk_name: dsk, scene: s });
  await vendor('dsk_select_scene', { dsk_name: dsk, scene: s });
  log(`[OBS] Key${i + 1} DSK "${dsk}" ${on ? 'EIN ' + s : 'AUS'}${ms > 0 ? ` (${clampMs(ms)} ms)` : ''}`);
}

// ---- M/E1..3 -> Source Switcher (Exeldro) ----
// Je M/E eine Source-Switcher-Quelle (Standard "M_E1_PGM".."M_E3_PGM", Muster $env:KAYAK_ME_SW).
// Taste mit Szenen-Nr. n (wie P/P: 1..24 + Shift-Extras 25..30) -> n-te Quelle in der Liste des Switchers.
// Umgeschaltet wird ueber das Tastenkuerzel, das der Switcher je Quelle anlegt (TriggerHotkeyByName mit contextName).
const ME_SW = process.env.KAYAK_ME_SW || 'M_E{n}_PGM';  // v5s: Namen wie in Thomas' OBS
const ME_BLOCK = parseInt(process.env.KAYAK_ME_BLOCK || '30', 10); // Szenen je M/E
function meSwitcher(me) { return ME_SW.split('{n}').join(String(me)); }
const meTrans = {};      // M/E -> Uebergang, den der Nutzer im Switcher eingestellt hat (fuer AUTO)
const meTransNow = {};   // M/E -> zuletzt von uns gesetzter Uebergang
async function meSources(me) {
  const r = await requestRaw('GetInputSettings', { inputName: meSwitcher(me) });
  if (!r.ok) { log(`[M/E] Source Switcher "${meSwitcher(me)}" nicht gefunden (${r.comment || ''})`); return null; }
  const set = (r.data && r.data.inputSettings) || {};
  if (!(me in meTrans)) {
    const t = set.transition && set.transition !== 'cut_transition' ? set.transition : 'fade_transition';
    meTrans[me] = t; meTransNow[me] = set.transition || '';
    log(`[M/E] ${meSwitcher(me)}: Uebergang fuer AUTO = ${t}`);
  }
  const arr = set.sources || [];
  return arr.map(x => (x && typeof x === 'object') ? x.value : x).filter(Boolean);
}
// n = Tastennummer 1..30 -> Quelle im Switcher (Szene me*30+n, sonst n-te Quelle der Liste)
async function meTarget(me, n) {
  const list = await meSources(me); if (!list) return null;
  // v5t: Taste n -> n-te Quelle in der Liste des Switchers (Reihenfolge in OBS = Tastenbelegung)
  const N = me * ME_BLOCK + n, src = list[n - 1];
  if (!src) { log(`[M/E] M/E${me}: Taste ${n} - "${meSwitcher(me)}" hat nur ${list.length} Quellen`); return null; }
  return { src, N };
}
// mode 'cut' = harter Schnitt, 'auto' = Uebergang des Switchers mit Dauer ms
async function meSwitch(me, n, mode, ms, what) {
  if (!ready) { log(`[M/E] OBS nicht verbunden - M/E${me} nicht geschaltet`); return; }
  if (!n) return;
  const t = await meTarget(me, n); if (!t) return;
  const want = mode === 'auto' ? meTrans[me] : 'cut_transition';
  const settings = { transition: want };
  if (mode === 'auto' && ms) settings.transition_duration = Math.round(ms);
  if (meTransNow[me] !== want || mode === 'auto') {
    await requestRaw('SetInputSettings', { inputName: meSwitcher(me), inputSettings: settings, overlay: true });
    meTransNow[me] = want;
  }
  const r = await requestRaw('TriggerHotkeyByName', { hotkeyName: t.src, contextName: meSwitcher(me) });
  log(r.ok ? `[M/E] M/E${me} ${what} -> "${t.src}"${mode === 'auto' ? ` (${want}, ${Math.round(ms || 0)} ms)` : ''}`
           : `[M/E] M/E${me}: Umschalten auf "${t.src}" fehlgeschlagen (${r.comment || ''})`);
}
// v5p: Vorschau je M/E - zweiter Source Switcher (Standard "M_E1_PVW", Muster $env:KAYAK_ME_PVW).
// Folgt der PST-Wahl immer mit Schnitt. Fehlt er in OBS, wird das einmal gemeldet und dann still uebergangen.
const ME_PVW = (process.env.KAYAK_ME_PVW || 'M_E{n}_PVW,M_E{n}_PST').split(','); // v5s: mehrere Namen erlaubt
const pvwName = {}, pvwMissAt = {}, pvwCutSet = {};
function mePvwNames(me) { return ME_PVW.map(x => x.trim().split('{n}').join(String(me))).filter(Boolean); }
async function mePreview(me, n) {
  if (!ready) { log(`[M/E] OBS nicht verbunden - M/E${me} PVW nicht geschaltet`); return; }
  if (!n) return;
  if (pvwMissAt[me] && Date.now() - pvwMissAt[me] < 10000) return; // fehlt -> alle 10 s neu suchen
  let r = null, name = pvwName[me];
  for (const cand of name ? [name] : mePvwNames(me)) {
    r = await requestRaw('GetInputSettings', { inputName: cand });
    if (r.ok) { name = cand; break; }
  }
  if (!r || !r.ok) {
    if (!pvwMissAt[me]) log(`[M/E] Kein Vorschau-Switcher (${mePvwNames(me).map(x => '"' + x + '"').join(' oder ')}) in OBS - M/E${me} ohne PVW`);
    pvwMissAt[me] = Date.now(); delete pvwName[me]; return;
  }
  if (!pvwName[me]) log(`[M/E] Vorschau-Switcher M/E${me}: "${name}"`);
  pvwName[me] = name; pvwMissAt[me] = 0;
  const list = ((r.data.inputSettings || {}).sources || []).map(x => (x && typeof x === 'object') ? x.value : x).filter(Boolean);
  const N = me * ME_BLOCK + n, src = list[n - 1]; // v5t: n-te Quelle der Liste
  if (!src) { log(`[M/E] M/E${me} PVW: Taste ${n} - "${name}" hat nur ${list.length} Quellen`); return; }
  if (!pvwCutSet[me]) { await requestRaw('SetInputSettings', { inputName: name, inputSettings: { transition: 'cut_transition' }, overlay: true }); pvwCutSet[me] = true; }
  const t = await requestRaw('TriggerHotkeyByName', { hotkeyName: src, contextName: name });
  log(t.ok ? `[M/E] M/E${me} PVW Taste ${n} -> "${src}" (${name})` : `[M/E] M/E${me} PVW: Umschalten auf "${src}" fehlgeschlagen (${t.comment || ''})`);
}

async function meProgram(me, code) { return meSwitch(me, sceneNo(code), 'cut', 0, `PGM Taste ${sceneNo(code)}`); }

function init(logger, h) {
  if (logger) log = logger;
  Object.assign(hooks, h || {});
  if (!ENABLED) { log('[OBS] Anbindung abgeschaltet (KAYAK_OBS=0)'); return; }
  log(`[OBS] verbinde mit ${URL} ...`);
  connect();
}

module.exports = { codeOf, readMix, mePreview, meProgram, meSwitch, meSources, meSwitcher, keyFilter, selectItem, setKey, readKey, mapToObs, mapFromObs, black, joyReset, ftb, setTransType, setWipePattern, joy, assMessage, emem, sceneNo, init, preview, program, cut, auto, setDuration, tbar, tbarEnd, tbarAbort,
  keySource, keySwitch, sceneOf, state: st, isReady: () => ready };
