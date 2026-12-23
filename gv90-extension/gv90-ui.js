// GV90 화면 공통 도구 (수집 화면 · 데일리 DB · 대시보드)
//  - 👁 조회수 💬 댓글수 🔥 뱃지 (온라인 오전 일일동향과 같은 규칙: 조회 1,000 이상·댓글 20개 이상·강한 비판이면 빨간색)
//  - 채널·성향 뱃지, 저장 폴더(폴더 선택 창 · 다운로드 하위 폴더 · 매번 묻기), 완료 효과(무지개 받기 버튼·'✔ 완료!'·딩동댕)

const CH_NAME = { news: "언론", youtube: "유튜브", cafe: "동호회", community: "자동차 커뮤니티" };
const CH_CLASS = { 언론: "ch-news", 유튜브: "ch-yt", 동호회: "ch-cafe", "자동차 커뮤니티": "ch-comm" };

function chChip(name) {
  return el("span", { class: `ch ${CH_CLASS[name] || "ch-etc"}`, text: name === "자동차 커뮤니티" ? "커뮤니티" : name || "-" });
}

function sentiChip(s) {
  return el("span", { class: `chip senti ${SENTI_CLASS[s] || "neu"}`, text: s || "-" });
}

// 👁 조회 💬 댓글 🔥 (일일동향 countsBadge 와 같음)
function countsBadge(r) {
  const parts = [];
  if (r.views != null) parts.push(`👁 ${Number(r.views).toLocaleString()}`);
  if (r.ccount != null) parts.push(`💬 ${Number(r.ccount).toLocaleString()}`);
  if (r.harsh) parts.push("🔥");
  if (!parts.length) return null;
  const hot = isHot(r);
  return el("span", { class: `counts${hot ? " hot" : ""}`, title: `조회 ${r.views ?? "-"} · 댓글 ${r.ccount ?? "-"}${r.harsh ? " · 강한 비판·욕설 있음" : ""}`, text: parts.join(" ") });
}

function isHot(r) {
  return !!(r.harsh || r.views >= 1000 || r.ccount >= 20);
}

// "1.2천" · "3만" · "1,234" → 숫자
function parseCount(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  const s = String(v).replace(/,/g, "");
  const m = s.match(/([\d.]+)\s*(천|만|억|K|M)?/i);
  if (!m) return null;
  const mul = { 천: 1e3, 만: 1e4, 억: 1e8, k: 1e3, m: 1e6 }[(m[2] || "").toLowerCase()] || 1;
  return Math.round(parseFloat(m[1]) * mul);
}

function fmtDay(ms) {
  if (!ms) return "-";
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

// ---------------------------------------------------------------------------
// 완료 효과: 받기 버튼 무지개 반짝임(.ready, 누르면 멈춤) + '✔ 완료!' + 딩동댕
// ---------------------------------------------------------------------------

function readyButton(btn, on) {
  if (!btn) return;
  btn.classList.toggle("ready", !!on);
  if (on) btn.disabled = false;
}

// 저장 버튼: 저장이 끝나면 '✔ 엑셀 저장 완료!'(무지개) — '받기'로 보여 또 누르면 파일이 여러 개 생기던 것 막음
//  저장된 상태에서 다시 누르면 한 번 더 저장할지 묻고, [취소]면 아무 파일도 만들지 않음
function markSaved(btn, label, where = "") {
  if (!btn) return;
  btn.textContent = label;
  btn.dataset.saved = where || "1";
  btn.title = where ? `${where} 저장됨 (다시 누르면 한 번 더 저장할지 물어봅니다)` : "";
  readyButton(btn, true);
}

function resetSaveButton(btn, label) {
  if (!btn) return;
  btn.textContent = label;
  delete btn.dataset.saved;
  btn.title = "";
  readyButton(btn, false);
}

// 저장된 버튼을 또 눌렀을 때: true 면 한 번 더 저장
function confirmResave(btn) {
  if (!btn || !btn.dataset.saved) return true;
  readyButton(btn, false);
  const where = btn.dataset.saved !== "1" ? btn.dataset.saved : "";
  return confirm(`이미 저장했습니다${where ? `\n(${where})` : ""}.\n\n같은 엑셀을 한 번 더 저장할까요? [확인]을 누르면 파일이 하나 더 생깁니다.`);
}

async function soundOn() {
  const s = await loadSettings();
  return s.sound !== false;
}

async function celebrate(btn, text = "✔ 완료!") {
  if (btn) Celebrate.done(btn, text);
  if (await soundOn()) Celebrate.ding();
}

// ---------------------------------------------------------------------------
// 저장 위치: 고른 폴더(File System Access, 데일리 DB kv 에 핸들 보관) > 다운로드 폴더(하위 폴더 · 매번 묻기)
// ---------------------------------------------------------------------------

async function getSaveDir() {
  return (await kvGet("saveDir").catch(() => null)) || null;
}

async function pickSaveDir() {
  const handle = await window.showDirectoryPicker({ id: "gv90-save", mode: "readwrite" });
  await kvSet("saveDir", handle);
  return handle;
}

async function clearSaveDir() {
  await kvDelete("saveDir").catch(() => {});
}

// interactive=false(자동 수집): 폴더 허락을 새로 물어야 하면 묻지 않고 다운로드 폴더로
async function saveFile(bytes, name, { interactive = true } = {}) {
  name = cleanFileName(name);
  const s = await loadSettings();
  const dir = await getSaveDir();
  if (dir) {
    try {
      let perm = await dir.queryPermission({ mode: "readwrite" });
      if (perm !== "granted" && interactive) perm = await dir.requestPermission({ mode: "readwrite" });
      if (perm === "granted") {
        let target = name;
        for (let i = 1; i < 100; i++) {
          try {
            await dir.getFileHandle(target);
            target = name.replace(/(\.xlsx)?$/i, ` (${i})$1`);
          } catch {
            break;
          }
        }
        const fh = await dir.getFileHandle(target, { create: true });
        const w = await fh.createWritable();
        await w.write(bytes);
        await w.close();
        // 맥: 크롬이 붙이는 '출처' 정보를 도우미로 지움 (설정의 '저장 폴더 전체 경로'가 있어야 파일을 찾을 수 있음)
        if (IS_MAC) {
          // 경로 끝 폴더 이름이 고른 폴더와 다르면(달마다 새 폴더를 고른 경우 등) 같은 위치의 그 폴더로 맞춤
          let base = String(s.macFolderPath || "").trim().replace(/\/+$/, "");
          if (base && base.split("/").pop() !== dir.name) base = `${base.replace(/\/[^/]*$/, "")}/${dir.name}`;
          if (base) chrome.runtime.sendMessage({ type: "gvCleanMeta", path: `${base}/${target}` }).catch(() => {});
          else showCleanNotice({ ok: false, reason: "nopath", name: target });
        }
        return `'${dir.name}' 폴더에 ${target}`;
      }
    } catch {
      /* 아래 다운로드로 */
    }
  }
  const folder = cleanFolder(s.saveFolder);
  const ask = !!s.saveAsk && interactive;
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = await blobToDataUrl(blob);
  await registerClean(name); // 맥: 받기가 끝나면 백그라운드가 '출처' 정보를 지움
  try {
    await chrome.downloads.download({ url, filename: folder ? `${folder}/${name}` : name, saveAs: ask, conflictAction: "uniquify" });
  } catch {
    await downloadBytes(bytes, name);
  }
  const where = ask ? `고른 위치에 ${name}` : `다운로드${folder ? ` / ${folder}` : ""} 폴더에 ${name}`;
  return where;
}

// 맥: 크롬 '다운로드'로 받은 파일엔 '출처'(kMDItemWhereFroms) 정보가 붙는다 → 고른 폴더에 직접 쓰면 붙지 않음
const IS_MAC = /Mac/i.test(navigator.userAgent);

// 저장 버튼을 누르자마자(사용자 클릭 직후) 고른 폴더 쓰기 허락을 받아 둠 — 엑셀을 만드는 동안 클릭 효력이 끝나
//  허락 창을 못 띄우고 다운로드(출처 붙음)로 빠지는 것을 막음
async function prepareSaveDir() {
  try {
    const dir = await getSaveDir();
    if (dir && (await dir.queryPermission({ mode: "readwrite" })) !== "granted") await dir.requestPermission({ mode: "readwrite" });
  } catch {
    /* 허락 못 받으면 저장할 때 다운로드 폴더로 */
  }
}

// 저장 폴더 출처 모두 지우기 (엑셀에서 고쳐 저장하면 '출처'가 다시 붙을 수 있음)
// info: 결과를 적을 글자 칸 · 버튼 클릭 직후 불러야 폴더 쓰기 허락 창을 띄울 수 있음
async function cleanSaveFolder(info) {
  const say = (t, cls = "") => {
    info.textContent = t;
    info.className = `hint ${cls}`;
  };
  if (!IS_MAC) return say("맥에서만 필요한 기능입니다 (윈도우는 '출처' 정보가 없음).");
  const dir = await getSaveDir();
  if (!dir) return say("⚠ ⚙ 설정에서 저장 폴더를 먼저 골라 주세요.", "err");
  const s = await loadSettings();
  let base = String(s.macFolderPath || "").trim().replace(/\/+$/, "");
  if (!base) return say("⚠ ⚙ 설정에 고른 저장 폴더의 '전체 경로'를 한 번 넣어 주세요.", "err");
  if (base.split("/").pop() !== dir.name) base = `${base.replace(/\/[^/]*$/, "")}/${dir.name}`;
  try {
    if ((await dir.queryPermission({ mode: "read" })) !== "granted" && (await dir.requestPermission({ mode: "read" })) !== "granted") return say("⚠ 저장 폴더를 읽을 허락을 받지 못했습니다.", "err");
  } catch (e) {
    return say(`⚠ 저장 폴더를 열지 못했습니다: ${e.message}`, "err");
  }
  const names = [];
  // 하위 폴더(월별 폴더 등)까지 3단계 안쪽 파일도 (경로는 저장 폴더 기준)
  const walkDir = async (d, prefix, depth) => {
    for await (const [name, h] of d.entries()) {
      if (name.startsWith(".")) continue;
      if (h.kind === "file" && /\.(xlsx|txt|json)$/i.test(name) && !name.startsWith("~$")) names.push(prefix + name);
      else if (h.kind === "directory" && depth < 3) await walkDir(h, `${prefix}${name}/`, depth + 1);
    }
  };
  await walkDir(dir, "", 0);
  if (!names.length) return say(`'${dir.name}' 폴더에 엑셀 파일이 없습니다.`);
  let ok = 0;
  const bad = [];
  for (let i = 0; i < names.length; i++) {
    say(`⏳ '${dir.name}' 폴더 출처 지우는 중… ${i + 1}/${names.length}`);
    const r = await chrome.runtime.sendMessage({ type: "gvCleanMetaNow", path: `${base}/${names[i]}` }).catch((e) => ({ ok: false, reason: "error", detail: e.message }));
    if (r?.ok) ok++;
    else {
      bad.push({ name: names[i], reason: r?.reason || "error", detail: r?.detail || "" });
      if (r?.reason === "none" || r?.reason === "old") break; // 도우미 문제면 나머지도 안 됨
    }
  }
  if (!bad.length) return say(`✔ '${dir.name}' 폴더 파일 ${ok}개의 '출처' 정보를 모두 지웠습니다. (Finder 정보 창은 닫았다 다시 열면 바뀝니다)`, "ok");
  say(`${ok ? `✔ ${ok}개 지움 · ` : ""}⚠ ${bad.length}개 못 지움${bad[0].detail ? ` — 맥 오류: ${bad[0].detail}` : ""} (${bad.slice(0, 3).map((b) => b.name).join(", ")}${bad.length > 3 ? " …" : ""}) · 아래 버튼으로 터미널 명령을 복사해 붙여 넣으면 바로 지워집니다.`, "err");
  // 도우미가 맥 권한에 막힐 때: 터미널에 붙여 넣을 명령 (터미널은 데스크탑 폴더를 지울 수 있음)
  const cmd = `xattr -rd com.apple.metadata:kMDItemWhereFroms "${base}"`;
  const btn = document.createElement("button");
  btn.className = "small";
  btn.textContent = "📋 터미널 명령 복사";
  btn.title = cmd;
  btn.style.marginLeft = "6px";
  btn.onclick = async () => {
    await navigator.clipboard.writeText(cmd).catch(() => {});
    btn.textContent = "✔ 복사됨 — 터미널에 붙여 넣고(⌘V) 엔터";
  };
  info.append(btn);
}

// 맥 '출처' 정보 지우기: 받기 전에 파일 이름을 적어 두면 백그라운드(meta-clean.js)가 받기가 끝난 뒤 도우미로 지움
async function registerClean(name) {
  if (!IS_MAC) return;
  try {
    const { pendingClean = [] } = await chrome.storage.session.get("pendingClean");
    const now = Date.now();
    await chrome.storage.session.set({ pendingClean: [...pendingClean.filter((p) => p.until > now), { name, until: now + 10 * 60e3 }] });
  } catch {
    /* 무시 */
  }
}

const CLEAN_NOTICE = {
  ok: "✔ 저장한 파일의 '출처' 정보를 지웠습니다.",
  old: "⚠ 빠른다운로드 도우미가 예전 버전이라 '출처' 정보를 지우지 못했습니다. GV90수집기 압축 안의 '빠른다운로드_도우미설치.app'을 한 번 다시 실행해 주세요.",
  none: "⚠ 빠른다운로드 도우미가 GV90 수집기에 연결되지 않아 '출처' 정보를 지우지 못했습니다. GV90수집기 압축 안의 '빠른다운로드_도우미설치.app'을 한 번 실행해 주세요.",
  refused: "⚠ '출처' 정보를 지우지 못했습니다(내 폴더 밖이거나 경로가 다른 파일). ⚙ 설정의 '저장 폴더 전체 경로'를 확인해 주세요.",
  denied: "⚠ 맥 권한에 막혀 '출처' 정보를 지우지 못했습니다. 시스템 설정 → 개인정보 보호 및 보안 → '전체 디스크 접근 권한'에 Google Chrome 을 켜 주세요(저장 폴더가 데스크탑·문서 안일 때).",
  nopath: "⚠ '출처' 정보를 지우려면 ⚙ 설정에 고른 저장 폴더의 '전체 경로'를 한 번 넣어 주세요.",
  error: "⚠ '출처' 정보를 지우는 중 오류가 났습니다.",
};

function showCleanNotice(r) {
  let box = document.getElementById("cleanNotice");
  if (!box) {
    box = document.createElement("div");
    box.id = "cleanNotice";
    box.style.cssText =
      "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:min(760px,92vw);padding:9px 14px;border-radius:8px;" +
      "font-size:13px;line-height:1.45;box-shadow:0 2px 10px rgba(0,0,0,.25);z-index:9999;color:#fff;";
    document.body.appendChild(box);
  }
  box.style.background = r.ok ? "#002c5f" : "#b3261e";
  box.textContent = `${CLEAN_NOTICE[r.ok ? "ok" : r.reason] || CLEAN_NOTICE.error} (${r.name})${r.ok ? "" : ` · 확장 ID ${chrome.runtime.id}${r.detail ? ` · ${r.detail}` : ""}`}`;
  clearTimeout(box._t);
  box._t = setTimeout(() => box.remove(), r.ok ? 6000 : 20000);
}

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.lastClean?.newValue) showCleanNotice(changes.lastClean.newValue);
  });
}

async function saveWhereText() {
  const s = await loadSettings();
  const dir = await getSaveDir();
  if (dir) return `📁 ${dir.name} 폴더에 바로 저장`;
  return s.saveAsk ? "받을 때마다 저장 위치를 묻습니다" : `크롬 다운로드${cleanFolder(s.saveFolder) ? ` / ${cleanFolder(s.saveFolder)}` : ""} 폴더에 저장`;
}

// 구분 고르기: 한 개 분류 · '모두 포함(…)' 여러 개 (고르면 체크 상자 창)
function categorySelect(value, onPick) {
  const sel = el("select", { class: "cat" });
  const fill = (v) => {
    sel.textContent = "";
    for (const c of CATEGORIES) sel.add(new Option(c, c));
    if (catList(v).length > 1) sel.add(new Option(v, v));
    sel.add(new Option("모두 포함 (여러 개 고르기…)", "__multi"));
    sel.value = v || "일반";
    sel.title = v || "일반";
  };
  fill(value || "일반");
  let cur = value || "일반";
  sel.addEventListener("change", async () => {
    if (sel.value !== "__multi") {
      cur = sel.value;
      fill(cur);
      return onPick(cur);
    }
    const picked = await pickCategories(sel, catList(cur));
    if (picked) {
      cur = catJoin(picked);
      onPick(cur);
    }
    fill(cur);
  });
  return sel;
}

function pickCategories(anchor, current) {
  document.querySelector(".cat-pop")?.remove();
  return new Promise((resolve) => {
    const boxes = CATEGORIES.filter((c) => c !== "일반").map((c) => el("label", {}, [el("input", { type: "checkbox", value: c, checked: current.includes(c) }), ` ${c}`]));
    const preview = el("div", { class: "hint" });
    const upd = () => (preview.textContent = `→ ${catJoin(boxes.map((b) => b.firstChild).filter((i) => i.checked).map((i) => i.value))}`);
    boxes.forEach((b) => b.firstChild.addEventListener("change", upd));
    upd();
    const close = (v) => {
      pop.remove();
      document.removeEventListener("mousedown", outside, true);
      resolve(v);
    };
    const ok = el("button", { class: "small primary", text: "확인", onclick: () => close(boxes.map((b) => b.firstChild).filter((i) => i.checked).map((i) => i.value)) });
    const cancel = el("button", { class: "small", text: "취소", onclick: () => close(null) });
    const pop = el("div", { class: "cat-pop" }, [el("b", { text: "다룬 구분 (여러 개)" }), ...boxes, preview, el("div", { class: "buttons" }, [ok, cancel])]);
    const outside = (e) => {
      if (!pop.contains(e.target)) close(null);
    };
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = `${window.scrollY + r.bottom + 4}px`;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left - 60, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8))}px`;
    setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
  });
}

// ---------------------------------------------------------------------------
// [필수] 네이버 로그인 확인: 카페를 수집하려는데 로그인이 풀려 있으면 수집을 시작하지 않고
//  빨간 전체 화면 경고 + 사이렌(처음 1분 3초마다 · 이후 20초마다 · 소리 끄기 전까지)으로 강하게 알림.
//  3초마다 다시 확인해 로그인되면 초록색으로 바꾸고 수집을 이어서 시작 · 자동 수집이면 바탕화면 알림 + 최대 3시간 기다림.
// ---------------------------------------------------------------------------
let sirenTimer = null;
let sirenCtx = null;
function sirenOnce() {
  try {
    sirenCtx = sirenCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (sirenCtx.state === "suspended") sirenCtx.resume().catch(() => {});
    const t0 = sirenCtx.currentTime;
    const osc = sirenCtx.createOscillator();
    const gain = sirenCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(650, t0);
    osc.frequency.linearRampToValueAtTime(1350, t0 + 0.45);
    osc.frequency.linearRampToValueAtTime(650, t0 + 0.9);
    osc.frequency.linearRampToValueAtTime(1350, t0 + 1.35);
    osc.frequency.linearRampToValueAtTime(650, t0 + 1.8);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.05);
    gain.gain.setValueAtTime(0.35, t0 + 1.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.85);
    osc.connect(gain).connect(sirenCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 1.9);
  } catch {
    /* 소리를 못 내도 경고는 그대로 */
  }
}
function sirenStart() {
  sirenStop();
  sirenOnce();
  let n = 0;
  const tick = () => {
    sirenOnce();
    n++;
    sirenTimer = setTimeout(tick, n < 20 ? 3000 : 20000);
  };
  sirenTimer = setTimeout(tick, 3000);
}
function sirenStop() {
  clearTimeout(sirenTimer);
  sirenTimer = null;
}
async function naverLoggedIn() {
  try {
    return !!(await chrome.cookies.get({ url: "https://www.naver.com", name: "NID_AUT" }));
  } catch {
    return false;
  }
}
// 로그인돼 있으면 바로 true · 아니면 경고를 띄우고 로그인될 때까지 기다림 (수집 취소·시간 초과면 false)
function naverLoginGate({ auto = false, reason = "" } = {}) {
  return new Promise(async (resolve) => {
    if (await naverLoggedIn()) return resolve(true);
    if (typeof checkLogin === "function") checkLogin();
    document.getElementById("loginAlarm")?.remove();
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const box = document.createElement("div");
    box.id = "loginAlarm";
    box.className = "login-alarm";
    box.innerHTML = `
      <div class="la-card" role="alertdialog" aria-live="assertive">
        <div class="la-icon">🚨</div>
        <h2>네이버 로그인이 풀려 있습니다!</h2>
        <p class="la-main">${reason ? `${esc(reason)}<br>` : ""}네이버 카페는 로그인해야 수집됩니다. <b>먼저 네이버에 로그인해 주세요.</b><br>로그인하기 전에는 수집을 시작하지 않습니다.</p>
        <p class="la-sub">로그인하면 몇 초 안에 자동으로 확인하고 ${auto ? "자동 수집을" : "수집을"} 이어서 시작합니다.${auto ? " (최대 3시간 기다림)" : ""}</p>
        <div class="la-btns">
          <button type="button" class="la-login">🔑 네이버 로그인 열기</button>
          <button type="button" class="la-check">로그인했어요 · 다시 확인</button>
          <button type="button" class="la-mute">🔇 소리 끄기</button>
          <button type="button" class="la-cancel">수집 취소</button>
        </div>
        <p class="la-status" aria-live="polite"></p>
      </div>`;
    document.body.append(box);
    const status = box.querySelector(".la-status");
    sirenStart();
    if (auto) {
      chrome.notifications
        ?.create(`naverLogin-${Date.now()}`, { type: "basic", iconUrl: "icons/icon128.png", title: "🚨 네이버 로그인이 풀려 있습니다", message: "GV90 자동 수집을 시작하지 못했습니다. 크롬에서 네이버에 로그인해 주세요. 로그인되면 바로 수집합니다.", priority: 2, requireInteraction: true })
        ?.catch?.(() => {});
    }
    const started = Date.now();
    let poll = null;
    const finish = (ok) => {
      clearInterval(poll);
      sirenStop();
      if (ok) {
        status.textContent = "✅ 네이버 로그인 확인! 수집을 시작합니다.";
        box.classList.add("ok");
        setTimeout(() => box.remove(), 1200);
      } else box.remove();
      if (typeof checkLogin === "function") checkLogin();
      resolve(ok);
    };
    const check = async (byUser) => {
      if (await naverLoggedIn()) return finish(true);
      if (byUser) status.textContent = `아직 로그인되지 않았습니다 (${new Date().toLocaleTimeString("ko-KR")} 확인). 로그인 창에서 로그인한 뒤 다시 눌러 주세요.`;
      if (auto && Date.now() - started > 3 * 3600000) finish(false);
    };
    poll = setInterval(() => check(false), 3000);
    box.querySelector(".la-login").addEventListener("click", () => chrome.tabs.create({ url: "https://nid.naver.com/nidlogin.login?url=https%3A%2F%2Fcafe.naver.com" }));
    box.querySelector(".la-check").addEventListener("click", () => check(true));
    box.querySelector(".la-mute").addEventListener("click", (e) => {
      sirenStop();
      e.currentTarget.disabled = true;
      e.currentTarget.textContent = "소리 꺼짐";
    });
    box.querySelector(".la-cancel").addEventListener("click", () => {
      if (!confirm("수집을 시작하지 않고 닫을까요?")) return;
      finish(false);
    });
  });
}
// 화면을 열어 둔 동안 로그인 상태가 바뀌면 위쪽 표시를 바로 갱신
try {
  chrome.cookies.onChanged.addListener((ch) => {
    if (ch.cookie && ch.cookie.name === "NID_AUT" && /naver\.com$/.test(ch.cookie.domain) && typeof checkLogin === "function") checkLogin();
  });
} catch {
  /* 무시 */
}

// 위쪽 띠 버전 표시
document.addEventListener("DOMContentLoaded", () => {
  const v = document.getElementById("ver");
  if (v) v.textContent = `v${chrome.runtime.getManifest().version}`;
});

// ---------------------------------------------------------------------------
// 예상 소요 시간: 진행 막대에 '남은 시간 · 경과'를 붙인다 (모든 작업 공통)
//  - 같은 단계(진행 막대 글자의 숫자 앞부분이 같음) 안에서 실제 걸린 속도로 남은 시간을 계산
//  - 단계가 바뀌거나 처음부터 다시 세면 새로 잼
// ---------------------------------------------------------------------------

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return `약 ${Math.max(5, Math.round(sec / 5) * 5)}초`;
  if (sec < 3600) return `약 ${Math.round(sec / 60)}분`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `약 ${h}시간${m ? ` ${m}분` : ""}`;
}

let etaPhase = null; // { key, start, total, lastDone }
let workStartedAt = 0;
let workPlanSec = 0; // 시작할 때 계산한 전체 예상 시간 (초)

// 작업 시작: 전체 예상 시간을 정해 두면 진행 막대에 '전체 예상 N분'도 함께 보임
function startWorkClock(planSec = 0) {
  workStartedAt = Date.now();
  workPlanSec = planSec;
  etaPhase = null;
}

if (typeof showWork === "function") {
  const baseShowWork = showWork;
  const baseHideWork = hideWork;
  showWork = function (text, done = 0, total = 0) {
    const now = Date.now();
    if (!workStartedAt) workStartedAt = now;
    const key = String(text).replace(/\d[\s\S]*$/, "").trim();
    if (!etaPhase || etaPhase.key !== key || etaPhase.total !== total || done < etaPhase.lastDone) etaPhase = { key, start: now, total, lastDone: done, startDone: done };
    etaPhase.lastDone = done;
    const parts = [];
    const doneHere = done - etaPhase.startDone;
    const elapsed = (now - workStartedAt) / 1000;
    if (total && doneHere > 0) parts.push(`이 단계 남은 시간 ${fmtDur(((now - etaPhase.start) / 1000 / doneHere) * (total - done))}`);
    if (workPlanSec) {
      const left = workPlanSec - elapsed;
      parts.push(left > 30 ? `전체 예상 ${fmtDur(workPlanSec)} (남은 시간 ${fmtDur(left)})` : `전체 예상 ${fmtDur(workPlanSec)} (거의 끝나 감)`);
    }
    if (elapsed >= 30) parts.push(`경과 ${fmtDur(elapsed).replace(/^약 /, "")}`);
    baseShowWork(parts.length ? `${text} · ${parts.join(" · ")}` : text, done, total);
  };
  hideWork = function () {
    etaPhase = null;
    workStartedAt = 0;
    workPlanSec = 0;
    baseHideWork();
  };
}
