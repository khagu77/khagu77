// 데일리 DB 웹 보관 (담당자 요청 2027-01-02: "확장으로 진행하는 동안 쌓이는 DB 는 웹에도 바로바로 밀리지 않게")
//  이 PC 크롬에 저장되는 기록을 온라인 이슈 모니터링 시스템의 비공개 저장소에 그대로 모아 둔다 → 나중에 웹 일일동향 화면이 씀
//   · 크롬 저장소(chrome.storage.local): 수집 기록(dailyDb, 수집 한 번마다 파일 하나) · 학습 규칙 · 설정(키·비밀값은 빼고) 등
//   · PPT·엑셀 저장소(IndexedDB report-extension): 그날 PPT 최종본 · 누적 일일동향 엑셀 · RAW · 주간·월간 보고 자료
//  언제: 무엇이든 저장되면 30초 뒤(몰아서 한 번) · 10분마다 한 번 더 확인 · 설치·업데이트·크롬 켤 때 (크롬 알람으로 깨움) · 수집 중에는 미뤘다가 끝나면 바로
//  바뀐 것만 올림(내용 지문 sha-256 비교) · 실패하면 다음 차례에 다시 → 빠지는 날이 없게 · 큰 PPT 는 8MB 씩 나눠 올림
//  웹에서는 지우지 않음 (이 PC 에서 지운 기록도 웹 보관에는 남음)
//  설정은 '모니터링 시스템 맞춤'(hdSync) 의 켜기·주소·전용 토큰을 같이 씀
const HdBackup = (() => {
  const STATE = "hdBackupState";
  const SKIP = new Set(["hdSync", STATE, "promptPack", "promptPackAt", "kakaoAuth", "runHeartbeat", "runCheckpoint", "watchdogNudgedAt", "webEditsAt", "webSettingsAt", "liveRun", "webActResult", "webLearnDelete"]);
  const SECRET_FIELDS = ["apiKey", "kakaoRestKey", "kakaoSecret"]; // settings 안의 키·비밀값은 올리지 않음
  const CHUNK = 8 * 1024 * 1024;
  const ALARM = "hd-backup";
  let timer = null, running = false, again = false;

  const enc = new TextEncoder();
  const keyPath = (k) => encodeURIComponent(k).replace(/%3A/gi, ":");
  async function sha(bytes) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function b64(u8) {
    let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  // 파일(바이트)·날짜가 섞인 값을 JSON 으로: {"$u8": base64} · {"$blob": base64, type} · {"$date": ms}
  async function pack(v) {
    if (v instanceof Blob) return { $blob: b64(new Uint8Array(await v.arrayBuffer())), type: v.type };
    if (ArrayBuffer.isView(v)) return { $u8: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    if (v instanceof ArrayBuffer) return { $u8: b64(new Uint8Array(v)) };
    if (v instanceof Date) return { $date: +v };
    if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await pack(x)); return a; }
    if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = await pack(v[k]); return o; }
    return v;
  }
  const rawBytes = async (v) => (v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : v instanceof ArrayBuffer ? new Uint8Array(v) : null);

  async function conf() {
    const { hdSync = {} } = await chrome.storage.local.get("hdSync");
    return { endpoint: hdSync.endpoint || "https://hd-issue-monitor.web.app/api/ingest", token: hdSync.token || "", on: !!hdSync.on, webCmd: !!hdSync.webCmd };
  }
  async function api(c, body) {
    const res = await fetch(c.endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` }, body: JSON.stringify({ client: `daily ${chrome.runtime.getManifest().version}`, dailyBackup: body }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    return j.dailyBackup || {};
  }
  // 한 파일 올리기: 지문이 지난번과 같으면 건너뜀 → 서버에 업로드 주소 받기 → 8MB 씩 저장소로 바로
  // 한 파일이 실패해도 나머지는 계속 올림 (실패한 것은 다음 차례에 다시) · 토큰이 틀리면 바로 멈춤
  async function put(c, st, path, bytes, type) {
    try {
      return await putOne(c, st, path, bytes, type);
    } catch (e) {
      const msg = String(e.message || e);
      st.fail++;
      if (!st.err) st.err = `${path.split("/").pop().slice(0, 40)}: ${msg}`.slice(0, 200);
      if (/토큰|HTTP 401|HTTP 403|Failed to fetch|NetworkError/i.test(msg)) throw e;
      return false;
    }
  }
  async function putOne(c, st, path, bytes, type) {
    await chrome.storage.local.get(STATE); // 오래 걸리는 확인 중에도 백그라운드가 잠들지 않게
    const h = await sha(bytes);
    if (st.done[path] === h) return false;
    const r = await api(c, { op: "begin", path, size: bytes.length, sha: h, type });
    if (!r.same) {
      if (!bytes.length) {
        const res = await fetch(r.uri, { method: "PUT", body: bytes });
        if (!res.ok) throw new Error(`저장소 HTTP ${res.status}`);
      }
      for (let off = 0; off < bytes.length; off += CHUNK) {
        const part = bytes.subarray(off, Math.min(off + CHUNK, bytes.length));
        const res = await fetch(r.uri, { method: "PUT", headers: { "Content-Range": `bytes ${off}-${off + part.length - 1}/${bytes.length}` }, body: part });
        if (!(res.ok || res.status === 308)) throw new Error(`저장소 HTTP ${res.status}`);
        await chrome.storage.local.get(STATE); // 큰 파일을 올리는 동안 백그라운드가 잠들지 않게
      }
    }
    st.done[path] = h;
    st.sent++;
    return true;
  }
  const json = (v) => enc.encode(JSON.stringify(v));

  // 크롬 저장소: keys 가 있으면 그 키만, 없으면 전부 · full 이면 오래된 수집 기록까지 모두 다시 확인
  async function syncLocal(c, st, keys, full) {
    const all = keys || (chrome.storage.local.getKeys ? await chrome.storage.local.getKeys() : Object.keys(await chrome.storage.local.get(null)));
    for (const k of all) {
      if (SKIP.has(k)) continue;
      const v = (await chrome.storage.local.get(k))[k];
      if (v === undefined) continue; // 지운 키: 웹 보관에는 남겨 둠
      if (k === "dailyDb" && Array.isArray(v)) {
        // 수집 한 번 = 파일 하나 · 최근 14회(결과 표에서 고칠 수 있는 것)는 매번, 그 전 기록은 처음 한 번과 하루 한 번 전체 확인 때만
        for (let i = 0; i < v.length; i++) {
          const e = v[i];
          if (!e || e.id == null) continue;
          const path = `local/dailyDb/${keyPath(String(e.id))}.json`;
          if (i >= 14 && st.done[path] && !full) continue;
          await put(c, st, path, json(await pack(e)), "application/json");
        }
        // 데일리 DB 에서 지운 기록은 웹 보관함에서도 지움 (1.10.194~) · 이 PC 가 올렸던 것만, 한 번에 5개까지 (목록이 통째로 비는 사고가 번지지 않게)
        if (v.length) {
          const have = new Set(v.filter((e) => e && e.id != null).map((e) => `local/dailyDb/${keyPath(String(e.id))}.json`));
          const gone = Object.keys(st.done).filter((p) => p.startsWith("local/dailyDb/") && !have.has(p)).slice(0, 5);
          for (const p of gone) {
            const r = await api(c, { op: "dropRun", path: p }).catch(() => null);
            if (r && r.ok) delete st.done[p];
          }
        }
        continue;
      }
      let val = v;
      if (k === "settings" && v && typeof v === "object") { val = { ...v }; for (const f of SECRET_FIELDS) delete val[f]; }
      await put(c, st, `local/${keyPath(k)}.json`, json(await pack(val)), "application/json");
    }
  }

  // PPT·엑셀 저장소 (IndexedDB "report-extension" / kv): 파일은 그대로, 나머지는 JSON 으로
  function idb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("report-extension", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  const idbReq = (db, fn) => new Promise((resolve, reject) => { const r = fn(db.transaction("kv").objectStore("kv")); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  // 한 번 저장하면 바뀌지 않는 파일들 (고치면 새 아이디로 저장됨): 그날 PPT · RAW · 일일동향 엑셀 · 월간 보고
  const FIXED = /^(dailyPpt|rawFile|dtFile|moFile):/;
  const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  async function syncIdb(c, st) {
    const db = await idb();
    try {
      for (const k of await idbReq(db, (s) => s.getAllKeys())) {
        const key = String(k);
        const base = `idb/${keyPath(key)}`;
        if (FIXED.test(key) && st.done[base]) continue;
        const v = await idbReq(db, (s) => s.get(k));
        if (v == null) continue;
        const raw = await rawBytes(v);
        if (raw) { await put(c, st, base, raw, /^(dailyPpt|moFile):/.test(key) ? PPTX : /^(rawFile|dtFile):/.test(key) ? XLSX : "application/octet-stream"); continue; }
        // 파일이 든 목록(주간 보고서 이력 등): 파일은 따로 한 번씩, 목록은 파일 내용 없이
        if (Array.isArray(v) && v.some((x) => x && x.bytes)) {
          const list = [];
          for (const x of v) {
            if (!x || !x.bytes) { list.push(x); continue; }
            const { bytes, ...meta } = x;
            const fp = `${base}/${keyPath(String(x.id ?? x.at ?? list.length))}`;
            if (!st.done[fp]) { const b = await rawBytes(bytes); if (b) await put(c, st, fp, b, /\.pptx$/i.test(x.name || "") ? PPTX : /\.xlsx$/i.test(x.name || "") ? XLSX : "application/octet-stream"); }
            list.push({ ...meta, file: fp });
          }
          await put(c, st, `${base}.json`, json(await pack(list)), "application/json");
          continue;
        }
        await put(c, st, `${base}.json`, json(await pack(v)), "application/json");
      }
    } finally {
      db.close();
    }
  }

  async function busyCollecting() {
    const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat");
    return !!(hb && Date.now() - hb.at < 3 * 60 * 1000);
  }

  // keys: 바뀐 크롬 저장소 키들 (없으면 전부) · PPT·엑셀 저장소는 무엇이든 저장된 뒤와 한 시간마다 · 하루 한 번은 전부 다시 확인
  async function run(keys) {
    if (running) { again = true; return; }
    const c = await conf();
    if (!c.on || !c.token) return;
    if (await busyCollecting()) { schedule(5 * 60 * 1000, keys); return; } // 수집 중에는 네이버 읽기를 방해하지 않게 미룸
    if (await needRestore(c).catch(() => true)) return; // 새 PC: 웹 보관함에서 가져오기 전에는 올리지 않음
    running = true;
    const prev = (await chrome.storage.local.get(STATE))[STATE] || {};
    const st = { done: prev.done || {}, sent: 0, fail: 0, err: "" };
    const now = Date.now();
    const full = !keys && now - (prev.fullAt || 0) > 24 * 3600 * 1000;
    const withIdb = !!keys || full || now - (prev.idbAt || 0) > 3600 * 1000;
    try {
      await syncLocal(c, st, full ? undefined : keys, full);
      if (withIdb) await syncIdb(c, st);
    } catch (e) {
      if (!st.err) st.err = String(e.message || e).slice(0, 200);
    }
    const err = st.err;
    await chrome.storage.local.set({ [STATE]: {
      done: st.done, at: Date.now(), err, sent: st.sent, fail: st.fail,
      okAt: err ? prev.okAt || 0 : Date.now(),
      fullAt: full && !err ? now : prev.fullAt || 0,
      idbAt: withIdb && !err ? now : prev.idbAt || 0,
    } });
    running = false;
    if (err) schedule(2 * 60 * 1000); // 실패: 2분 뒤 다시 (전부 확인)
    if (again) { again = false; schedule(0); }
  }

  // 웹(수집·결과 화면)에서 고친 노란색 · 보고 필요 가져오기 (담당자 요청 2027-01-02, 1분마다)
  //  그 수집의 데일리 DB 항목 · 지금 결과 표(lastResult)에 넣고, 넣은 만큼 서버에 알려 지우게 함 → 열린 화면은 'webEditsAt' 을 보고 다시 그림
  //  수집 중에는 결과 표가 계속 저장되므로 끝날 때까지 미룸
  const EDITS = "hd-edits";
  let pulling = false;
  async function pullEdits() {
    if (pulling) return;
    const c = await conf();
    if (!c.on || !c.token || (await busyCollecting()) || (await needRestore(c).catch(() => true))) return;
    pulling = true;
    try {
      const { edits = [] } = await api(c, { op: "edits" });
      if (!edits.length) return;
      const { dailyDb = [], lastResult } = await chrome.storage.local.get(["dailyDb", "lastResult"]);
      let dbChanged = false, lrChanged = false;
      const acks = [], learnQ = [], learnE = [];
      for (const { id, edits: byUrl } of edits) {
        const entry = dailyDb.find((e) => e && e.id == id);
        const lr = lastResult && lastResult.dbEntryId != null && String(lastResult.dbEntryId) === String(id) ? lastResult : null;
        const done = {};
        for (const [url, e] of Object.entries(byUrl || {})) {
          done[url] = {};
          // 웹에서 '빼기'(1.10.195~): 그 기록·결과 표에서 지우고, 학습('이런 글은 넣지 않는다')은 수집 화면이 열릴 때 넣음
          if (e.del && e.del.v) {
            for (const holder of [entry, lr]) {
              if (!holder || !Array.isArray(holder.rows)) continue;
              const gone = holder.rows.filter((r) => r && r.url === url);
              if (!gone.length) continue;
              holder.rows = holder.rows.filter((r) => !(r && r.url === url));
              if (holder === entry) { dbChanged = true; if (typeof entry.count === "number") entry.count = entry.rows.length; learnQ.push(...gone); } else lrChanged = true;
            }
            done[url].del = e.del.at;
            continue;
          }
          for (const rows of [entry && entry.rows, lr && lr.rows]) {
            for (const r of rows || []) {
              if (!r || r.url !== url) continue;
              if (e.highlight) { r.highlight = !!e.highlight.v; if (r.highlight) delete r.highlightOff; else r.highlightOff = true; }
              if (e.report) r.report = !!e.report.v;
              if (rows === (entry && entry.rows)) { dbChanged = true; if (e.highlight || e.report) learnE.push(r); } else lrChanged = true;
            }
          }
          for (const k of ["highlight", "report"]) if (e[k]) done[url][k] = e[k].at; // 그 기록에 없는 글(지운 글)도 다 받은 것으로
        }
        if (entry) entry.editedAt = Date.now();
        acks.push({ id, done });
      }
      const set = {};
      if (dbChanged) set.dailyDb = dailyDb;
      if (learnQ.length) { const { webLearnDelete: q = [] } = await chrome.storage.local.get("webLearnDelete"); set.webLearnDelete = [...q, ...learnQ].slice(-200); }
      if (learnE.length) { const { webLearnEdit: q = [] } = await chrome.storage.local.get("webLearnEdit"); set.webLearnEdit = [...q, ...learnE].slice(-200); } // 웹에서 고친 노란색·보고 필요도 학습 (1.10.204~)
      if (lrChanged) { set.lastResult = lastResult; set.webEditsAt = { at: Date.now(), id: lastResult.dbEntryId }; }
      if (Object.keys(set).length) await chrome.storage.local.set(set);
      for (const a of acks) await api(c, { op: "editsDone", id: a.id, done: a.done }).catch(() => {});
    } catch (e) {
      console.warn("웹에서 고친 내용 가져오기 실패", e);
    } finally {
      pulling = false;
    }
  }


  // 웹(PPT·RAW 작성 화면)에서 만들어 저장한 PPT·RAW 가져오기 (담당자 요청 2027-01-02, 1분마다 · 1.10.177~)
  //  PPT 작성 화면이 저장하는 것과 똑같이 넣음: 그날 시스템 작성본(DailyPpt) · 학습용 원본(pptSnapshots)
  //   · RAW 이력(rawFile·rawHistory) · 다음 날 이어 붙일 RAW(rawLatest, 가장 최근 날짜일 때만) · 안전 우려용 최근 행(rawRecent)
  //  넣은 뒤 서버에 알려 지우게 함 → 평소처럼 보관함에 올라감
  let pullingSaves = false;
  const kvGet = (db, k) => idbReq(db, (s) => s.get(k));
  const kvPut = (db, k, v) => new Promise((resolve, reject) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  const kvDel = (db, k) => new Promise((resolve) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").delete(k); tx.oncomplete = () => resolve(); tx.onerror = () => resolve(); });
  async function fetchSave(c, id, file, parts) {
    const bufs = [];
    for (let n = 0; n < parts; n++) {
      const { b64: s } = await api(c, { op: "webSaveFile", id, file, n });
      bufs.push(Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)));
    }
    const out = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
    let o = 0;
    for (const b of bufs) { out.set(b, o); o += b.length; }
    return out;
  }

  // 웹에서 올린 수정본 학습 (PPT 작성 화면 '수정한 PPT 올리기'와 똑같이): 그날 담당자 수정본으로 보관 + 새로 배운 것을 학습 기록 앞에 합침
  //  같은 글(key)은 새것으로 · 한도는 확장과 같게 (학습 메모 150 · 확정 예시 60 · 배치 견본 200) · 배치 규칙(layoutPrefs)은 합친 견본으로 다시 계산
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
  function layoutPrefsFrom(samples) {
    const p = { crop: {}, n: samples.length };
    const toStack = samples.filter((s) => s.comments === "toStack").length;
    const toRow = samples.filter((s) => s.comments === "toRow").length;
    if (toStack >= 1 && toStack > toRow) p.stackComments = true;
    const recent = samples.slice(0, 30);
    const tr = recent.flatMap((s) => s.textScale || []);
    if (tr.length >= 3) { const m = median(tr); if (Math.abs(m - 1) >= 0.04) p.textScale = Math.max(0.8, Math.min(1.2, m)); }
    const hr = recent.map((s) => s.headerScale).filter((v) => v);
    if (hr.length >= 3) { const m = median(hr); if (Math.abs(m - 1) >= 0.04) p.headerScale = Math.max(0.8, Math.min(1.2, m)); }
    for (const kind of ["header", "image"]) {
      const cs = recent.flatMap((s) => (s.crops || []).filter((c) => c.kind === kind).map((c) => c.crop));
      if (cs.length < 3) continue;
      const c = {};
      for (const side of ["l", "t", "r", "b"]) { const cut = cs.filter((x) => x[side] > 0.02); c[side] = cut.length >= cs.length / 2 ? Math.min(0.3, median(cut.map((x) => x[side]))) : 0; }
      if (c.l || c.t || c.r || c.b) p.crop[kind] = c;
    }
    p.deleted = {};
    for (const s of recent) for (const k of s.deleted || []) p.deleted[k] = (p.deleted[k] || 0) + 1;
    return p;
  }
  const mergeByKey = (news, old, max) => { const keys = new Set(news.map((x) => x.key)); return [...news, ...(old || []).filter((x) => x && !keys.has(x.key))].slice(0, max); };
  async function importEdit(c, db, m) {
    const e = m.edit;
    const bytes = await fetchSave(c, m.id, "edit", e.parts);
    if (bytes.length !== e.size) throw new Error("수정본 크기가 맞지 않음");
    const list = (await kvGet(db, "dailyPpts")) || [];
    const entry = { id: `${m.date}-edited-${Date.now()}`, at: Date.now(), partial: !!e.partial, count: e.count || 0, date: m.date, kind: "edited", name: e.name, size: bytes.length, web: m.by || true };
    await kvPut(db, `dailyPpt:${entry.id}`, bytes);
    for (const x of list.filter((x) => x.date === entry.date && x.kind === entry.kind)) await kvDel(db, `dailyPpt:${x.id}`);
    await kvPut(db, "dailyPpts", [entry, ...list.filter((x) => !(x.date === entry.date && x.kind === entry.kind))]);
    const cur = await chrome.storage.local.get(["pptLearned", "pptExamples", "layoutSamples"]);
    const set = {};
    if ((e.learned || []).length) set.pptLearned = mergeByKey(e.learned, cur.pptLearned, 150);
    if ((e.examples || []).length) set.pptExamples = mergeByKey(e.examples, cur.pptExamples, 60);
    if (set.pptLearned || set.pptExamples) set.pptLearnedUpdatedAt = Date.now();
    if ((e.samples || []).length) { set.layoutSamples = mergeByKey(e.samples, cur.layoutSamples, 200); set.layoutPrefs = layoutPrefsFrom(set.layoutSamples); }
    if (Object.keys(set).length) await chrome.storage.local.set(set);
  }
  async function pullSaves() {
    if (pullingSaves) return;
    const c = await conf();
    if (!c.on || !c.token || (await busyCollecting()) || (await needRestore(c).catch(() => true))) return;
    pullingSaves = true;
    try {
      const { saves = [] } = await api(c, { op: "webSaves" });
      for (const m of saves) {
        const db = await idb();
        try {
          if (m.ppt) {
            const bytes = await fetchSave(c, m.id, "ppt", m.ppt.parts);
            if (bytes.length !== m.ppt.size) throw new Error("PPT 크기가 맞지 않음");
            // DailyPpt.add 와 같게: 같은 날짜·같은 종류는 새것으로
            const list = (await kvGet(db, "dailyPpts")) || [];
            const e = { id: `${m.date}-system-${Date.now()}`, at: Date.now(), partial: !!m.ppt.partial, count: m.ppt.count || 0, date: m.date, kind: "system", name: m.ppt.name, size: bytes.length, web: m.by || true };
            await kvPut(db, `dailyPpt:${e.id}`, bytes);
            for (const x of list.filter((x) => x.date === e.date && x.kind === e.kind)) await kvDel(db, `dailyPpt:${x.id}`);
            await kvPut(db, "dailyPpts", [e, ...list.filter((x) => !(x.date === e.date && x.kind === e.kind))]);
            if (m.ppt.snapshot) {
              const { pptSnapshots = [] } = await chrome.storage.local.get("pptSnapshots");
              if (!pptSnapshots.some((x) => x && x.webId === m.id)) await chrome.storage.local.set({ pptSnapshots: [{ ...m.ppt.snapshot, webId: m.id }, ...pptSnapshots].slice(0, 30) });
            }
          }
          if (m.raw) {
            const bytes = await fetchSave(c, m.id, "raw", m.raw.parts);
            if (bytes.length !== m.raw.size) throw new Error("RAW 크기가 맞지 않음");
            const id = `raw-${Date.now()}`;
            await kvPut(db, `rawFile:${id}`, bytes);
            const old = (await kvGet(db, "rawHistory")) || [];
            const hist = old.filter((x) => x.name !== m.raw.name);
            hist.unshift({ id, at: Date.now(), name: m.raw.name, size: bytes.length, date: m.date, where: "웹에서 저장", detail: m.raw.detail || "", rows: m.raw.rows || 0, web: m.by || true });
            await kvPut(db, "rawHistory", hist);
            // 다음 날 이어 붙일 바탕: 이 날짜가 가장 최근일 때만 (지난 날짜를 다시 만든 것이면 그대로 둠)
            if (!old.some((x) => x && x.date > m.date)) await kvPut(db, "rawLatest", { name: m.raw.name, bytes, savedAt: new Date().toLocaleString("ko-KR") });
            if (Array.isArray(m.raw.recent)) { const all = (await kvGet(db, "rawRecent")) || {}; all[m.date] = m.raw.recent; await kvPut(db, "rawRecent", all); }
          }
          if (m.dt) {
            // 웹에서 PPT 를 다시 만들 때 같이 만든 일일동향 엑셀 (1.10.200~): 확장 일일동향 '만들기'와 같게 보관함 + 다음 날 이어 쓸 바탕
            const bytes = await fetchSave(c, m.id, "dt", m.dt.parts);
            if (bytes.length !== m.dt.size) throw new Error("일일동향 엑셀 크기가 맞지 않음");
            const id = `dt-${Date.now()}`;
            await kvPut(db, `dtFile:${id}`, bytes);
            const old = (await kvGet(db, "dtHistory")) || [];
            for (const x of old.filter((x) => x && x.date === m.date)) await kvDel(db, `dtFile:${x.id}`); // 같은 보고 날짜는 새 파일로 바꿈
            await kvPut(db, "dtHistory", [{ id, at: Date.now(), date: m.date, name: m.dt.name, added: m.dt.added || 0, skipped: m.dt.skipped || 0, web: m.by || true }, ...old.filter((x) => !(x && x.date === m.date))]);
            chrome.storage.local.set({ dtUpdatedAt: Date.now() }).catch(() => {});
            const cur = await kvGet(db, "dtBase");
            const curDate = cur && /^(\d{2})(\d{2})(\d{2})/.test(cur.name || "") ? `20${cur.name.slice(0, 2)}-${cur.name.slice(2, 4)}-${cur.name.slice(4, 6)}` : "";
            if (!cur || !curDate || curDate <= m.date) await kvPut(db, "dtBase", { name: m.dt.name, bytes, at: Date.now() });
          }
          if (m.wkfinal) {
            // 웹에서 올린 주간 보고서 담당자 수정본 (1.10.201~): 확장 '주간 보고서 올리기 (최종본)'와 같게 그 주 기록의 최종본으로
            const bytes = await fetchSave(c, m.id, "wkfinal", m.wkfinal.parts);
            if (bytes.length !== m.wkfinal.size) throw new Error("주간 보고서 크기가 맞지 않음");
            const hist = (await kvGet(db, "weeklyHistory")) || [];
            let h = hist.find((x) => x.start === m.wkfinal.start && x.end === m.wkfinal.end);
            if (!h) { h = { at: Date.now(), start: m.wkfinal.start, end: m.wkfinal.end, name: m.wkfinal.name, bytes, count: m.wkfinal.count || 0, where: "", uploaded: true }; hist.unshift(h); }
            h.final = { name: m.wkfinal.name, bytes, at: Date.now(), count: m.wkfinal.count || 0, web: m.by || true };
            await kvPut(db, "weeklyHistory", hist);
            chrome.storage.local.set({ weeklyUpdatedAt: Date.now() }).catch(() => {});
          }
          if (m.wktpl) {
            const bytes = await fetchSave(c, m.id, "wktpl", m.wktpl.parts);
            if (bytes.length !== m.wktpl.size) throw new Error("주간 양식 크기가 맞지 않음");
            await kvPut(db, "weeklyTemplate", { name: m.wktpl.name, bytes, at: Date.now(), web: m.by || true });
          }
          if (m.rules) {
            // 웹 '명령 프롬프트' (1.10.204~): 규칙·캡처 제외 추가 · 규칙·학습 메모 지우기 (지울 것은 만든 때 at 로 찾음)
            const st = await chrome.storage.local.get(["pptRules", "captureExcludes", "learned", "pptLearned", "pptPickLearned"]);
            const list = { rule: st.pptRules || [], exclude: st.captureExcludes || [], learned: st.learned || [], pptLearned: st.pptLearned || [], pptPick: st.pptPickLearned || [] };
            for (const a of m.rules.add || []) {
              if (a.kind === "exclude") { for (const t of a.text.split(/\n+/).map((x) => x.trim()).filter(Boolean)) if (!list.exclude.some((x) => (x.text || x) === t)) list.exclude.unshift({ at: Date.now(), text: t, url: "", manual: true, web: m.by || true }); }
              else list.rule.unshift({ at: Date.now(), rule: a.text, request: "웹에서 직접 입력", car: "", cafe: "", url: "", manual: true, web: m.by || true });
            }
            for (const d of m.rules.del || []) list[d.kind] = list[d.kind].filter((x) => !(x && Number(x.at) === d.at));
            if (m.rules.clearLearned) { list.learned = []; list.pptLearned = []; list.pptPick = []; }
            await chrome.storage.local.set({ pptRules: list.rule, captureExcludes: list.exclude, learned: list.learned, pptLearned: list.pptLearned, pptPickLearned: list.pptPick, learnedUpdatedAt: Date.now(), pptLearnedUpdatedAt: Date.now() });
          }
          if (m.wkset) {
            const set = {};
            if (m.wkset.auto) set.weeklyAuto = { on: !!m.wkset.auto.on, time: m.wkset.auto.time || "16:00" }; // background 가 바뀐 것을 보고 알람을 다시 맞춤
            if (m.wkset.name) set.weeklyFileName = m.wkset.name;
            await chrome.storage.local.set(set);
          }
          if (m.edit) await importEdit(c, db, m);
        } finally {
          db.close();
        }
        await api(c, { op: "webSaveDone", id: m.id });
        await chrome.storage.local.set({ idbChangedAt: Date.now(), dailyPptUpdatedAt: Date.now() }); // 열린 화면 다시 읽기 · 30초 뒤 보관함에 올림
      }
    } catch (e) {
      console.warn("웹에서 저장한 PPT·RAW 가져오기 실패", e);
    } finally {
      pullingSaves = false;
    }
  }


  // 웹 수집 화면과 연결 (1.10.187~ · 1.10.188~ 는 그 설정을 켠 PC 만): 1분마다 웹에서 보낸 '수집 시작·중지'를 가져오고(이 PC 가 켜져 있다는 신호도 같이)
  //  수집 중에는 진행 신호(runHeartbeat)를 20초에 한 번 서버에 알려 웹에서 진행을 보게 함
  let pullingCmd = false;
  async function pullCmd() {
    if (pullingCmd) return;
    const c = await conf();
    if (!c.on || !c.token || !c.webCmd || (await needRestore(c).catch(() => true))) return; // '이 PC 에서 웹 수집 요청 받기'를 켠 PC 만
    pullingCmd = true;
    try {
      const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat");
      const { liveRun: lr } = await chrome.storage.local.get("liveRun");
      const pptBusy = !!(lr && (lr.kind === "ppt" || lr.kind === "weekly" || lr.kind === "monthly") && lr.running && Date.now() - lr.at < 2 * 60e3); // 웹 요청 PPT 작성 중 (1.10.197~)
      const busy = !!(hb && Date.now() - hb.at < 10 * 60 * 1000) || pptBusy;
      const { cmd, fast } = await api(c, { op: "cmd", busy });
      fastUntil = fast ? Date.now() + 30e3 : 0; // 웹 수집 화면을 누가 보고 있으면 4초마다 (1.10.194~)
      if (!cmd) return;
      let result = "";
      if (cmd.op === "start") {
        if (busy) result = "이미 수집 중이라 시작하지 않음";
        else {
          const url = `${chrome.runtime.getURL("app.html")}?webrun=${encodeURIComponent(cmd.id)}&ws=${Number(cmd.start)}&we=${Number(cmd.end)}&wb=${encodeURIComponent(cmd.base || "")}&wai=${cmd.ai === false ? 0 : 1}`;
          await chrome.tabs.create({ url, active: false });
          result = "수집 화면을 열어 시작함";
        }
      } else if (cmd.op === "pick" || cmd.op === "addUrl" || cmd.op === "ppt" || cmd.op === "weekly" || cmd.op === "monthly") {
        // 웹에서 '보고 필요 다시 고르기' · '글 추가' (1.10.195~): 수집 화면을 열어 그 기록으로 하고, 끝나면 결과를 알림
        if (busy) result = "수집 중이라 하지 않음 (끝난 뒤 다시 눌러 주세요)";
        else {
          if (cmd.op === "monthly") await chrome.storage.local.set({ webMoReq: { id: cmd.id, ym: String(cmd.ym || ""), draft: cmd.draft || null, ai: !!cmd.ai, sites: !!cmd.sites, only: cmd.only || "" } }); // 월간 초안은 길어서 주소 대신 저장소로 (1.10.202~)
          const q = new URLSearchParams({ webact: cmd.id, wop: cmd.op, run: String(cmd.runId || ""), url: String(cmd.url || ""), wk: String(cmd.week || ""), keys: (Array.isArray(cmd.keys) ? cmd.keys : []).join(","), off: (Array.isArray(cmd.off) ? cmd.off : []).join(",") });
          await chrome.tabs.create({ url: `${chrome.runtime.getURL("app.html")}?${q}`, active: false });
          result = "수집 PC 에서 하는 중…";
        }
      } else if (cmd.op === "stop") {
        await chrome.runtime.sendMessage({ type: "webStop" }).catch(() => {});
        result = busy ? "중지를 전함" : "수집 중이 아님";
      }
      await api(c, { op: "cmdDone", id: cmd.id, result });
    } catch (e) {
      console.warn("웹 수집 요청 가져오기 실패", e);
    } finally {
      pullingCmd = false;
      clearTimeout(fastTimer);
      if (Date.now() < fastUntil) fastTimer = setTimeout(() => { chrome.runtime.getPlatformInfo().catch(() => {}); pullCmd(); }, 4000); // 크롬 API 를 불러 백그라운드가 잠들지 않게
    }
  }
  // 웹 요청 처리 결과: 바뀐 기록을 먼저 웹 보관함에 올린 뒤 알림 (웹이 바로 새 기록을 읽게)
  async function onActResult(v) {
    const c = await conf();
    if (!c.on || !c.token || !v || !v.id) return;
    for (let i = 0; i < 30 && running; i++) await new Promise((r) => setTimeout(r, 2000));
    await run(["dailyDb", "lastResult"]).catch(() => {});
    await api(c, { op: "actDone", id: v.id, result: String(v.result || "").slice(0, 80) }).catch(() => {});
  }
  let fastUntil = 0, fastTimer = null;
  let liveAt = 0, liveTimer = null;
  async function sendLive(hb) {
    const c = await conf();
    if (!c.on || !c.token || !c.webCmd) return;
    liveAt = Date.now();
    await api(c, { op: "live", live: hb ? { running: true, at: hb.at, msg: hb.msg || "", n: hb.n || 0, done: hb.done || 0, total: hb.total || 0, range: hb.range || null } : { running: false, at: Date.now() } }).catch(() => {});
  }
  // 수집 중 동호회별 진행·모은 글 (1.10.193~): 8초에 한 번 · 끝나면 바로
  let lrAt = 0, lrTimer = null, lrLast = null;
  async function sendLiveRun() {
    const c = await conf();
    if (!c.on || !c.token || !c.webCmd || !lrLast) return;
    lrAt = Date.now();
    await api(c, { op: "liveRun", run: lrLast }).catch(() => {});
  }
  function onLiveRun(v) {
    lrLast = v;
    clearTimeout(lrTimer);
    lrTimer = setTimeout(sendLiveRun, v.running ? Math.max(0, 8000 - (Date.now() - lrAt)) : 0);
  }
  function onBeat(hb) {
    clearTimeout(liveTimer);
    const wait = hb ? Math.max(0, 8000 - (Date.now() - liveAt)) : 0;
    liveTimer = setTimeout(() => sendLive(hb), wait);
  }

  // 미뤄 둔 차례: 백그라운드는 30초 쉬면 잠들기 때문에 일반 타이머 대신 크롬 알람으로 깨움 · 올릴 키는 세션 저장소에 적어 둠
  const NOW = "hd-backup-now", PEND = "hdBackupPending";
  async function schedule(ms, keys) {
    const p = (await chrome.storage.session.get(PEND))[PEND] || { all: false, keys: [] };
    if (keys) p.keys = [...new Set([...p.keys, ...keys])];
    else p.all = true;
    await chrome.storage.session.set({ [PEND]: p });
    const old = await chrome.alarms.get(NOW);
    const when = Date.now() + Math.max(ms, 30 * 1000);
    if (!old || old.scheduledTime > when) chrome.alarms.create(NOW, { when });
  }
  async function fire() {
    const p = (await chrome.storage.session.get(PEND))[PEND];
    await chrome.storage.session.remove(PEND);
    await run(p && !p.all ? p.keys : undefined).catch(() => { running = false; });
  }

  function start() {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.runHeartbeat) onBeat(ch.runHeartbeat.newValue || null);
      if (ch.liveRun && ch.liveRun.newValue) onLiveRun(ch.liveRun.newValue);
      if (ch.webActResult && ch.webActResult.newValue) onActResult(ch.webActResult.newValue);
      const keys = Object.keys(ch).filter((k) => !SKIP.has(k));
      if (keys.length) schedule(30 * 1000, keys); // 몰아서 30초 뒤 한 번 (PPT·엑셀 저장소도 그때 같이 확인)
      const t = ch.hdSync && ch.hdSync.newValue;
      if (t && t.on && t.token && !(ch.hdSync.oldValue && ch.hdSync.oldValue.on && ch.hdSync.oldValue.token === t.token)) schedule(0); // 켜거나 토큰을 넣으면 바로 처음부터
    });
    chrome.alarms.get(ALARM).then((a) => { if (!a) chrome.alarms.create(ALARM, { periodInMinutes: 10 }); });
    chrome.alarms.get(EDITS).then((a) => { if (!a) chrome.alarms.create(EDITS, { periodInMinutes: 1 }); });
    chrome.alarms.onAlarm.addListener((a) => {
      if (a.name === ALARM) { run().catch(() => { running = false; }); pullPack(); pullShared(); }
      if (a.name === NOW) fire();
      if (a.name === EDITS) { pullEdits(); pullSaves(); pullCmd(); pullSettings(); }
    });
  }
  chrome.runtime.onInstalled.addListener(() => { schedule(0); pullPack(true); }); // 설치·업데이트하면 30초 뒤 처음부터 · 프롬프트 묶음도 바로
  chrome.runtime.onStartup.addListener(() => schedule(0)); // 크롬을 켤 때


  // ── 새 PC 로 옮기기 (담당자 요청 2027-01-02: 일일동향 수집을 윈도우 PC 로, 1.10.189~) ──
  //  이 PC 에 수집 기록이 하나도 없는데 웹 보관함에는 있으면 '새 PC' → 가져오기 전에는 아무것도 올리지 않음
  //  (빈 설정이 다른 PC 의 보관본을 덮어쓰지 않게) · 웹 수정·웹 저장·웹 수집 요청도 가져오기 뒤에
  let freshChecked = false;
  async function needRestore(c) {
    const st = (await chrome.storage.local.get(STATE))[STATE] || {};
    if (st.needRestore) return true;
    if (freshChecked || st.restoredAt || Object.keys(st.done || {}).length) return false;
    const { dailyDb } = await chrome.storage.local.get("dailyDb");
    if (Array.isArray(dailyDb) && dailyDb.length) { freshChecked = true; return false; }
    const { files = [] } = await api(c, { op: "restoreList" });
    freshChecked = true;
    if (!files.some((f) => f.path.startsWith("local/dailyDb/"))) return false;
    await chrome.storage.local.set({ [STATE]: { ...st, done: {}, needRestore: true, at: Date.now() } });
    return true;
  }
  const RESTORE_SKIP = new Set([...SKIP, "autoTokens", "lastAutoStartAt", "runHeartbeat"]);
  function unb64(s) {
    const bin = atob(s || "");
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function unpack(v) {
    if (Array.isArray(v)) return v.map(unpack);
    if (v && typeof v === "object") {
      if (typeof v.$u8 === "string") return unb64(v.$u8);
      if (typeof v.$blob === "string") return new Blob([unb64(v.$blob)], { type: v.type || "" });
      if (typeof v.$date === "number" && Object.keys(v).length === 1) return new Date(v.$date);
      const o = {};
      for (const k of Object.keys(v)) o[k] = unpack(v[k]);
      return o;
    }
    return v;
  }
  async function fetchFile(c, path) {
    const parts = [];
    let off = 0, size = 1;
    while (off < size) {
      const r = await api(c, { op: "restoreFile", path, off });
      size = r.size || 0;
      const u8 = unb64(r.b64);
      if (!u8.length) break;
      parts.push(u8);
      off += u8.length;
    }
    const out = new Uint8Array(off);
    let p = 0;
    for (const x of parts) { out.set(x, p); p += x.length; }
    return out;
  }
  const dec = new TextDecoder();
  // 웹 보관함 → 이 PC 크롬 (크롬 저장소 · PPT·엑셀 저장소). 키·비밀값(AI 키·카카오)·카카오 연결·저장 폴더는 옮기지 않음 → 새 PC 에서 다시 넣기
  async function restore(progress = () => {}) {
    const c = await conf();
    if (!c.on || !c.token) throw new Error("먼저 '모니터링 시스템 맞춤'을 켜고 수집 토큰을 넣어 주세요");
    const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat");
    if (hb && Date.now() - hb.at < 10 * 60 * 1000) throw new Error("수집 중에는 가져올 수 없어요");
    const { files = [] } = await api(c, { op: "restoreList" });
    const total = files.length;
    let n = 0;
    const tick = (what) => progress(`${++n}/${total} ${what}`);
    // 1) 크롬 저장소
    const runs = [];
    for (const f of files.filter((x) => x.path.startsWith("local/"))) {
      const name = f.path.slice(6);
      if (name.startsWith("dailyDb/")) { runs.push(unpack(JSON.parse(dec.decode(await fetchFile(c, f.path))))); tick("수집 기록"); continue; }
      if (!name.endsWith(".json") || name.includes("/")) { tick("건너뜀"); continue; }
      const key = decodeURIComponent(name.slice(0, -5));
      if (RESTORE_SKIP.has(key)) { tick("건너뜀"); continue; }
      let val = unpack(JSON.parse(dec.decode(await fetchFile(c, f.path))));
      if (key === "settings" && val && typeof val === "object") {
        const mine = (await chrome.storage.local.get("settings")).settings || {};
        for (const k of SECRET_FIELDS) if (mine[k]) val[k] = mine[k]; // 이 PC 에 넣어 둔 키는 그대로
      }
      await chrome.storage.local.set({ [key]: val });
      tick(key);
    }
    runs.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
    if (runs.length) await chrome.storage.local.set({ dailyDb: runs });
    // 2) PPT·엑셀 저장소
    const db = await idb();
    const putKv = (k, v) => new Promise((resolve, reject) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = resolve; t.onerror = () => reject(t.error); });
    try {
      for (const f of files.filter((x) => x.path.startsWith("idb/"))) {
        const name = f.path.slice(4);
        if (name.includes("/")) { tick("파일(목록에서 같이)"); continue; } // 목록 안 파일: 아래에서 목록과 같이
        if (name.endsWith(".json")) {
          const key = decodeURIComponent(name.slice(0, -5));
          let v = unpack(JSON.parse(dec.decode(await fetchFile(c, f.path))));
          if (Array.isArray(v)) {
            for (const x of v) {
              if (x && typeof x.file === "string" && x.file.startsWith("idb/")) {
                x.bytes = await fetchFile(c, x.file);
                delete x.file;
              }
            }
          }
          await putKv(key, v);
          tick(key);
        } else {
          const key = decodeURIComponent(name);
          await putKv(key, await fetchFile(c, f.path));
          tick(key);
        }
      }
    } finally {
      db.close();
    }
    await chrome.storage.local.set({ [STATE]: { done: {}, restoredAt: Date.now(), at: Date.now() }, idbChangedAt: Date.now(), dailyPptUpdatedAt: Date.now() });
    freshChecked = true;
    return { runs: runs.length, files: total };
  }


  // 서버 프롬프트 묶음 (1.10.190~): 한 시간마다 최신 기본 프롬프트 글을 받아 'promptPack' 에 둠 (화면의 promptpack.js 가 씀)
  async function pullPack(force) {
    const c = await conf();
    if (!c.on || !c.token) return;
    const { promptPack: have, promptPackAt = 0 } = await chrome.storage.local.get(["promptPack", "promptPackAt"]);
    if (!force && Date.now() - promptPackAt < 3600 * 1000) return;
    await chrome.storage.local.set({ promptPackAt: Date.now() });
    try {
      const r = await api(c, { op: "promptPack", have: have ? have.at || 0 : 0 });
      if (r.pack && r.pack.texts) await chrome.storage.local.set({ promptPack: r.pack });
    } catch (e) {
      console.warn("프롬프트 묶음 받기 실패", e);
    }
  }


  // 담당자 내용 맞추기 (1.10.190~): 추가 지시사항 · 자동 학습 메모 · PPT 학습·규칙을 다른 PC(또는 웹)가 더 최근에 고쳤으면 10분 안에 이 PC 에도
  //  (웹 보관함의 '최종 업데이트 시각'이 이 PC 것보다 늦을 때만 가져옴 · 이 PC 에서 고친 것은 평소처럼 올라감)
  let pullingShared = false;
  async function remoteJson(c, key) {
    try { return unpack(JSON.parse(dec.decode(await fetchFile(c, `local/${keyPath(key)}.json`)))); } catch { return undefined; }
  }
  async function pullShared() {
    if (pullingShared) return;
    const c = await conf();
    if (!c.on || !c.token || (await busyCollecting()) || (await needRestore(c).catch(() => true))) return;
    pullingShared = true;
    try {
      const mine = await chrome.storage.local.get(["settings", "learnedUpdatedAt", "pptLearnedUpdatedAt"]);
      const rs = await remoteJson(c, "settings");
      const ms = mine.settings || {};
      if (rs && (rs.customPromptUpdatedAt || 0) > (ms.customPromptUpdatedAt || 0)) {
        await chrome.storage.local.set({ settings: { ...ms, customPrompt: rs.customPrompt || "", customPromptUpdatedAt: rs.customPromptUpdatedAt, promptHistory: rs.promptHistory || ms.promptHistory || [] } });
      }
      const rl = await remoteJson(c, "learnedUpdatedAt");
      if ((rl || 0) > (mine.learnedUpdatedAt || 0)) {
        const v = await remoteJson(c, "learned");
        if (Array.isArray(v)) await chrome.storage.local.set({ learned: v, learnedUpdatedAt: rl });
      }
      const rp = await remoteJson(c, "pptLearnedUpdatedAt");
      if ((rp || 0) > (mine.pptLearnedUpdatedAt || 0)) {
        const o = { pptLearnedUpdatedAt: rp };
        for (const k of ["pptLearned", "pptPickLearned", "pptExamples", "pptRules"]) { const v = await remoteJson(c, k); if (Array.isArray(v)) o[k] = v; }
        await chrome.storage.local.set(o);
      }
    } catch (e) {
      console.warn("담당자 내용 맞추기 실패", e);
    } finally {
      pullingShared = false;
    }
  }


  // 웹 일일동향 설정에서 고친 칸 가져오기 (1.10.191~, 1분마다): 그 칸만 이 PC 설정에 넣음 · 키·카카오 키·저장 폴더는 웹에서 안 옴
  //  카페·커뮤니티는 같은 아이디·주소의 다른 칸(이 PC 만 아는 것)을 지키며 합침 · 수집 중에는 끝날 때까지 미룸
  const WEB_SET = ["model", "autoRun", "autoRunTime", "rangeStartTime", "cutoffTime", "workdayReport", "collectOnHolidays", "workdays", "holidays", "speed",
    "cafes", "communities", "highlights", "keywords", "terms", "carCodes", "priorityCars", "fileName", "customPrompt", "kakaoOn", "kakaoManual"];
  let pullingSet = false;
  async function pullSettings() {
    if (pullingSet) return;
    const c = await conf();
    if (!c.on || !c.token || (await busyCollecting()) || (await needRestore(c).catch(() => true))) return;
    pullingSet = true;
    try {
      const { edit } = await api(c, { op: "settingsEdit" });
      if (!edit || !edit.patch) return;
      const { settings = {} } = await chrome.storage.local.get("settings");
      const s = { ...settings };
      const keys = [];
      for (const k of WEB_SET) {
        if (!(k in edit.patch)) continue;
        const v = edit.patch[k];
        if (k === "customPrompt") {
          if (String(v || "").trim() === String(s.customPrompt || "").trim()) continue;
          s.customPrompt = String(v || "").trim();
          s.customPromptUpdatedAt = Date.now();
          s.promptHistory = [{ at: s.customPromptUpdatedAt, text: s.customPrompt, by: `웹 ${edit.by || ""}`.trim() }, ...(s.promptHistory || [])].slice(0, 50);
        } else if (k === "cafes" && Array.isArray(v)) {
          const old = new Map((s.cafes || []).map((x) => [x.id, x]));
          s.cafes = v.map((x) => ({ ...(old.get(x.id) || {}), ...x }));
        } else if (k === "communities" && Array.isArray(v)) {
          const old = new Map((s.communities || []).map((x) => [x.url, x]));
          s.communities = v.map((x) => ({ ...(old.get(x.url) || {}), ...x }));
        } else s[k] = v;
        keys.push(k);
      }
      if (keys.length) await chrome.storage.local.set({ settings: s, webSettingsAt: { at: Date.now(), keys, by: edit.by || "" } });
      await api(c, { op: "settingsEditDone", at: edit.at, keys });
    } catch (e) {
      console.warn("웹 설정 가져오기 실패", e);
    } finally {
      pullingSet = false;
    }
  }

  // 설정 화면에 보일 한 줄
  async function statusText() {
    const s = (await chrome.storage.local.get(STATE))[STATE];
    if (!s) return "아직 올리지 않음";
    const n = Object.keys(s.done || {}).length;
    return `${s.okAt ? `마지막 완료 ${new Date(s.okAt).toLocaleString("ko-KR")}` : "아직 완료 전"} · 보관 파일 ${n.toLocaleString()}개${s.err ? ` · 지난 시도 실패(다시 올리는 중): ${s.err}` : ""}`;
  }

  return { start, run, statusText, pack, pullEdits, pullSaves, restore, pullShared, pullPack, pullSettings };
})();
