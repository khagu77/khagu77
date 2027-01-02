// 부정 이슈 모니터링 - 수집/설정 화면

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
// 자동 수집으로 열린 화면 (?auto=1&t=…). 새로고침해도 같은 자동 수집을 다시 시작하지 않도록 t(열린 시각)로 한 번만 (담당자 지적 2026-11-04)
let AUTO = params.get("auto") === "1";
const AUTO_TOKEN = params.get("t") || "";
const WEEKLY_AUTO = params.get("weekly") === "1"; // 마지막 근무일 정해진 시각: 주간 보고서 자동 작성
// 웹(온라인 이슈 모니터링 시스템 수집 화면)에서 '수집 시작'을 눌러 열린 화면 (?webrun=<요청 번호>&ws=<시작 ms>&we=<끝 ms>) (1.10.187~)
const WEB_RUN = /^c\d{13}[a-z0-9]{4}$/.test(params.get("webrun") || "") ? params.get("webrun") : "";
// 웹에서 '보고 필요 다시 고르기'·'글 추가' 를 눌러 열린 화면 (?webact=<요청 번호>&wop=pick|addUrl&run=<기록 번호>&url=…) (1.10.195~)
const WEB_ACT = /^c\d{13}[a-z0-9]{4}$/.test(params.get("webact") || "") ? params.get("webact") : "";

const state = {
  settings: null,
  running: false,
  stopRequested: false,
  rows: [], // 보고서 행
  range: null,
  costUsd: 0,
};

// ---------------------------------------------------------------------------
// 공통 화면 도구
// ---------------------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined) e.append(c);
  return e;
}

function log(msg, cls = "") {
  msg = korMsg(msg);
  const now = new Date();
  const line = `[${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}] ${msg}`;
  const pre = $("#log");
  pre.append(cls === "err" ? el("span", { class: "err", text: line + "\n" }) : line + "\n");
  pre.scrollTop = pre.scrollHeight;
  console.log(line);
  heartbeat(msg);
}

// ---------------------------------------------------------------------------
// 수집 중 안전장치
// - 맥이 잠자기로 들어가지 않게 (화면은 꺼져도 됨)
// - 크롬이 이 탭을 메모리 절약으로 버리지 않게
// - 진행 신호(heartbeat)를 남겨, 백그라운드가 오래 멈춘 걸 보면 이 탭을 앞으로 가져와 깨운다
// ---------------------------------------------------------------------------
let lastBeat = 0;
const RUN_OWNER = `${Date.now()}-${Math.random().toString(36).slice(2)}`; // 이 탭의 수집 표시
function heartbeat(msg) {
  if (!state || !state.running) return;
  const now = Date.now();
  if (now - lastBeat < 6000) return;
  lastBeat = now;
  chrome.storage.local.set({ runHeartbeat: { at: now, owner: RUN_OWNER, msg: String(msg || "").slice(0, 120), n: (state.rows || []).length, done: (state.progress && state.progress.done) || 0, total: (state.progress && state.progress.total) || 0, range: state.range ? { start: +new Date(state.range.start), end: +new Date(state.range.end) } : null } }).catch(() => {});
}

// 다른 탭에서 수집 중인지 (진행 신호가 10분 안에 있었으면 수집 중으로 본다)
async function otherRunActive() {
  const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat");
  if (!(hb && hb.owner && hb.owner !== RUN_OWNER && Date.now() - hb.at < 10 * 60 * 1000)) return null;
  // 그 수집 화면이 아직 살아서 수집 중인지 직접 물어본다 (새로고침·창 닫힘으로 멈춘 수집이면 기다리지 않고 바로 이어하기 가능)
  const alive = await Promise.race([
    chrome.runtime.sendMessage({ type: "isRunOwner?", owner: hb.owner }).then((r) => !!(r && r.running)).catch(() => false),
    new Promise((r) => setTimeout(() => r(false), 2000)),
  ]);
  return alive ? hb : null;
}
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === "isRunOwner?" && msg.owner === RUN_OWNER) {
    reply({ running: !!state.running });
    return false;
  }
});

// ---------------------------------------------------------------------------
// 카카오톡 알림 (담당자 요청 2026-11-22): 자동 수집 시작·끝·오류·네이버 로그인 풀림을 '나와의 채팅'으로
// 실패해도 수집은 그대로 (로그만 남김)
// ---------------------------------------------------------------------------
async function kakaoNotify(text) {
  const s = state.settings || {};
  if (!s.kakaoOn || !s.kakaoRestKey || typeof Kakao === "undefined") return;
  if (!AUTO && !WEB_RUN && !s.kakaoManual) return; // 웹에서 시작한 수집도 자동 수집처럼 알림 (1.10.194~)
  try {
    await Kakao.send(`[🚨 오전 일일동향 🚨]\n\n${text}`, s);
  } catch (e) {
    log(`카카오톡 알림을 보내지 못했습니다: ${e.message || e}`, "err");
  }
}
// 수집 끝 알림의 건수 줄 (담당자 요청 2026-11-22: 총 건수 · 노란색 시트 · 안전이슈)
const kakaoCounts = () => {
  const rows = state.rows || [];
  return `📋 수집 ${rows.length}건 · 보고 필요 ${rows.filter((r) => r.report).length}건\n🟨 노란색(시트) ${rows.filter((r) => r.highlight).length}건\n🟪 안전이슈 ${rows.filter((r) => isSafetyRow(r)).length}건`;
};
const kakaoHm = (d = new Date()) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
async function renderKakaoStatus() {
  if (typeof Kakao === "undefined") return;
  $("#kakaoRedirect").textContent = Kakao.redirectUri() || "(확장 프로그램을 새로고침해 주세요)";
  const a = await Kakao.status().catch(() => null);
  const el2 = $("#kakaoStatus");
  if (!a) {
    el2.textContent = "연결 안 됨";
    el2.className = "hint err";
  } else {
    const exp = a.refreshExp ? new Date(a.refreshExp) : null;
    el2.textContent = `✓ 연결됨${exp ? ` (연결 유효 ~${exp.getFullYear()}-${pad2(exp.getMonth() + 1)}-${pad2(exp.getDate())}, 알림을 보내면 자동 연장)` : ""}`;
    el2.className = "hint ok";
  }
}
async function kakaoSaveKeys() {
  const key = $("#kakaoRestKey").value.trim();
  const secret = $("#kakaoSecret").value.trim();
  // 연결·테스트에 쓴 키는 바로 저장 (다른 설정은 [설정 저장] 전까지 그대로)
  const s = await loadSettings();
  s.kakaoRestKey = key;
  s.kakaoSecret = secret;
  await saveSettings(s);
  for (const t of [state.settings, draft]) if (t) Object.assign(t, { kakaoRestKey: key, kakaoSecret: secret });
  return { key, secret };
}
$("#kakaoCopy")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#kakaoRedirect").textContent);
    $("#kakaoStatus").textContent = "리다이렉트 URI 를 복사했습니다";
  } catch {}
});
$("#kakaoConnect")?.addEventListener("click", async () => {
  const st = $("#kakaoStatus");
  try {
    const { key, secret } = await kakaoSaveKeys();
    st.textContent = "카카오 로그인 창에서 로그인·동의해 주세요…";
    st.className = "hint";
    await Kakao.connect(key, secret);
    await renderKakaoStatus();
  } catch (e) {
    st.textContent = e.message || String(e);
    st.className = "hint err";
  }
});
$("#kakaoTest")?.addEventListener("click", async () => {
  const st = $("#kakaoStatus");
  try {
    const { key, secret } = await kakaoSaveKeys();
    st.textContent = "보내는 중…";
    await Kakao.send(`[🚨 오전 일일동향 🚨]\n\n📨 테스트 알림 (${kakaoHm()})\n자동 수집이 시작·끝나면 이렇게 알려 드립니다.`, { kakaoRestKey: key, kakaoSecret: secret });
    await renderKakaoStatus();
    st.textContent = `${st.textContent} · 📨 테스트 알림을 보냈습니다. 카카오톡 '나와의 채팅'을 확인해 주세요`;
  } catch (e) {
    st.textContent = e.message || String(e);
    st.className = "hint err";
  }
});
$("#kakaoDisconnect")?.addEventListener("click", async () => {
  await Kakao.disconnect();
  await renderKakaoStatus();
});

async function runGuard(on) {
  try {
    if (on) chrome.power && chrome.power.requestKeepAwake("system");
    else chrome.power && chrome.power.releaseKeepAwake();
  } catch {}
  try {
    const me = await chrome.tabs.getCurrent();
    if (me) await chrome.tabs.update(me.id, { autoDiscardable: !on });
  } catch {}
  lastBeat = 0;
  if (on) {
    state.runStartedAt = Date.now();
    liveRunSave(true);
    await chrome.storage.local.set({ runHeartbeat: { at: Date.now(), owner: RUN_OWNER, msg: "수집 시작" } }).catch(() => {});
    chrome.runtime.sendMessage({ type: "runStarted" }).catch(() => {});
  } else {
    const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat").catch(() => ({}));
    if (!hb || !hb.owner || hb.owner === RUN_OWNER) await chrome.storage.local.remove("runHeartbeat").catch(() => {});
    document.title = state.stopRequested ? "⏹ 중지됨 - 부정 이슈 모니터링" : "✅ 수집 완료 - 부정 이슈 모니터링";
    liveRunSave(true);
    chrome.runtime.sendMessage({ type: "runEnded" }).catch(() => {});
  }
}

function setSummary(text) {
  $("#summary").textContent = korMsg(text);
}

function showTab(name) {
  for (const b of document.querySelectorAll("nav .tab")) b.classList.toggle("active", b.dataset.tab === name);
  for (const t of ["collect", "ppt", "dtrend", "weekly", "monthly", "db", "prompt", "settings"]) $(`#tab-${t}`).hidden = t !== name;
  if (name === "dtrend" && !$("#dtrendFrame").getAttribute("src")) $("#dtrendFrame").setAttribute("src", "ppt/dtrend.html"); // 처음 열 때 불러옴
  if (name === "monthly" && !$("#monthlyFrame").getAttribute("src")) $("#monthlyFrame").setAttribute("src", "ppt/monthly.html");
  else if (name === "monthly") $("#monthlyFrame").contentWindow?.postMessage({ type: "moShown" }, "*"); // (월간: 사이트 수치는 🔄 를 눌러야 읽음)
  if (name === "ppt") sendPptSource();
  if (name === "weekly" && !$("#weeklyFrame").getAttribute("src")) $("#weeklyFrame").setAttribute("src", "ppt/weekly.html"); // 처음 열 때 불러옴
  if (name === "db") renderDb();
  if (name === "prompt") renderPrompt();
}

$("#toPpt").addEventListener("click", () => showTab("ppt"));
window.isCollecting = () => !!state.running; // PPT 화면에서 확인 (수집 중엔 캡처를 막음)

// ---------------------------------------------------------------------------
// 작업 중 표시줄(로딩바) + 작업 중 뒤로 가기·창 닫기 막기 (담당자 요청 2026-10-20)
// ---------------------------------------------------------------------------
function pptFrameWin() {
  try {
    return ($("#pptFrame") && $("#pptFrame").contentWindow) || null;
  } catch {
    return null;
  }
}
function workNow() {
  if (state.running) {
    const p = state.progress || { done: 0, total: 0 };
    return { kind: "collect", done: p.done, total: p.total, text: `부정 이슈 수집 중 · ${p.total ? `${p.done} / ${p.total}곳` : "준비 중"} · 지금까지 ${state.rows.length}건` };
  }
  for (const [frame, label] of [[pptFrameWin(), "PPT·RAW 작성 중"], [weeklyFrameWin(), "주간 보고서 작성 중"]]) {
    try {
      if (frame && frame.pptBusy && frame.pptBusy()) {
        const t = (frame.document.querySelector("#summary") || {}).textContent || "";
        const m = t.match(/(\d+)\s*\/\s*(\d+)/);
        return { kind: "ppt", done: m ? +m[1] : 0, total: m ? +m[2] : 0, text: `${label} · ${t.trim().slice(0, 80) || "준비 중"}` };
      }
    } catch {}
  }
  return null;
}
function monthlyFrameWin() {
  try {
    const f = $("#monthlyFrame");
    return f && f.getAttribute("src") ? f.contentWindow : null;
  } catch {
    return null;
  }
}
function weeklyFrameWin() {
  try {
    const f = $("#weeklyFrame");
    return f && f.getAttribute("src") ? f.contentWindow : null;
  } catch {
    return null;
  }
}
let workBarNote = "";
let workBarNoteTimer = null;
function renderWorkBar() {
  const bar = $("#workBar");
  if (!bar) return;
  const w = workNow();
  bar.hidden = !w;
  document.body.classList.toggle("working", !!w);
  if (!w) return;
  bar.className = `workbar ${w.kind}`;
  $("#workBarText").textContent = `${w.text}${workBarNote ? ` — ${workBarNote}` : " — 이 화면을 닫거나 뒤로 가지 마세요"}`;
  $("#workBarFill").style.width = w.total ? `${Math.max(4, Math.round((w.done / w.total) * 100))}%` : "100%";
}
setInterval(renderWorkBar, 500);

// 뒤로 가기(마우스 제스처·트랙패드 밀기·단축키): 작업 중이면 막고 그대로 머문다
history.pushState({ guard: true }, "");
window.addEventListener("popstate", () => {
  if (workNow()) {
    history.pushState({ guard: true }, "");
    workBarNote = "작업 중이라 뒤로 가기를 막았습니다";
    clearTimeout(workBarNoteTimer);
    workBarNoteTimer = setTimeout(() => (workBarNote = ""), 4000);
    renderWorkBar();
  } else history.back();
});
// 창·탭 닫기, 새로고침: 작업 중이면 크롬이 '나가시겠습니까?' 를 묻게 한다
window.addEventListener("beforeunload", (e) => {
  if (!workNow()) return;
  e.preventDefault();
  e.returnValue = "";
});

// 자동 수집 시각에 백그라운드가 '이 화면에서 시작해도 되는지' 묻는다 (수집·PPT 캡처 중이면 아니라고 대답)
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.type !== "appIdle?") return;
  chrome.tabs.getCurrent((tab) => {
    if (!tab || tab.id !== msg.tabId) return; // 다른 수집 화면에 묻는 것
    let pptBusy = false;
    for (const w of [pptFrameWin(), weeklyFrameWin()]) {
      try {
        pptBusy = pptBusy || !!(w && w.pptBusy && w.pptBusy());
      } catch {}
    }
    reply({ idle: !state.running && !pptBusy });
  });
  return true;
});

// ---------------------------------------------------------------------------
// PPT·RAW 작성 탭: 수집 모드가 '전체'면 지금 결과 표(검토·수정한 그대로)를 엑셀로 만들어 넘기고,
// '1인용'이면 넘기지 않는다 (PPT 화면에서 전체 엑셀을 직접 첨부해야 작성 가능)
// ---------------------------------------------------------------------------
async function sendPptSource() {
  const win = $("#pptFrame").contentWindow;
  if (!win || !win.PptBridge) {
    $("#pptFrame").addEventListener("load", () => sendPptSource(), { once: true });
    return;
  }
  if (win.PptBridge.isBusy()) return; // 캡처·요약 중에는 자료를 바꾸지 않음
  const mode = state.settings.collectMode === "solo" ? "solo" : "all";
  const titles = {};
  for (const r of state.rows) if (r.title) titles[r.url] = r.title;
  let bytes = null;
  if (mode === "all" && state.rows.length) bytes = ReportXlsx.build(state.rows);
  const label = state.range ? `수집 결과 ${fmtDateTime(state.range.start)}~${fmtDateTime(state.range.end)}` : "수집 결과";
  try {
    await win.PptBridge.setSource({ mode, bytes, label, titles });
  } catch (e) {
    log(`PPT 화면에 자료를 넘기지 못했습니다: ${e.message}`, "err");
  }
}

for (const btn of document.querySelectorAll("nav .tab")) {
  btn.addEventListener("click", () => {
    for (const b of document.querySelectorAll("nav .tab")) b.classList.toggle("active", b === btn);
    showTab(btn.dataset.tab);
  });
}

// ---------------------------------------------------------------------------
// 네이버 로그인 상태
// ---------------------------------------------------------------------------

async function checkLogin() {
  const box = $("#login");
  try {
    const c = await chrome.cookies.get({ url: "https://www.naver.com", name: "NID_AUT" });
    if (c) {
      box.className = "status ok";
      box.textContent = "네이버 로그인됨 ✓";
      return true;
    }
  } catch {
    // 무시
  }
  box.className = "status bad";
  box.textContent = "";
  box.append("네이버에 로그인돼 있지 않습니다. 카페 수집 전에 ", el("a", { href: "https://nid.naver.com/nidlogin.login", target: "_blank", text: "네이버 로그인" }), " 해 주세요. (커뮤니티는 로그인 없이 수집됩니다)");
  return false;
}

// ---------------------------------------------------------------------------
// 네이버 로그인 경고 (담당자 요청 2026-11-15: 로그인이 풀린 채 수집이 시작되지 않게, 긴급 사운드와 함께 강력하게 안내)
//  - 카페를 수집하려는데 로그인이 안 돼 있으면 수집을 시작하지 않고 빨간 전체 화면 경고 + 사이렌
//  - 로그인하면(쿠키 확인, 3초마다) 경고가 닫히고 수집을 이어서 시작. [취소]하면 시작하지 않음
//  - 자동 수집이면 바탕화면 알림도 띄우고 최대 3시간 기다렸다가 로그인되면 바로 수집
//  - 수집 도중 로그인이 풀려도 같은 경고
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
    // 위잉-위잉 (높낮이 두 번)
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
  } catch {}
}
function sirenStart() {
  sirenStop();
  sirenOnce();
  let n = 0;
  // 처음 1분은 3초마다, 그다음엔 20초마다 계속 울림 (소리 끄기 전까지)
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
// 로그인돼 있으면 바로 true. 아니면 경고를 띄우고 로그인될 때까지 기다린다 (취소·시간 초과면 false)
function naverLoginGate({ auto = false, reason = "" } = {}) {
  return new Promise(async (resolve) => {
    if (await naverLoggedIn()) return resolve(true);
    checkLogin();
    document.getElementById("loginAlarm")?.remove();
    const box = document.createElement("div");
    box.id = "loginAlarm";
    box.className = "login-alarm";
    box.innerHTML = `
      <div class="la-card" role="alertdialog" aria-live="assertive">
        <div class="la-icon">🚨</div>
        <h2>네이버 로그인이 풀려 있습니다!</h2>
        <p class="la-main">${reason ? `${String(reason).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c])}<br>` : ""}네이버 카페는 로그인해야 수집됩니다. <b>먼저 네이버에 로그인해 주세요.</b><br>로그인하기 전에는 수집을 시작하지 않습니다.</p>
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
        .create(`naverLogin-${Date.now()}`, { type: "basic", iconUrl: "icons/icon128.png", title: "🚨 네이버 로그인이 풀려 있습니다", message: "자동 수집을 시작하지 못했습니다. 크롬에서 네이버에 로그인해 주세요. 로그인되면 바로 수집합니다.", priority: 2, requireInteraction: true })
        .catch(() => {});
      kakaoNotify(`🚨 네이버 로그인이 풀려 있어 자동 수집을 시작하지 못했습니다 (${kakaoHm()})\nPC 크롬에서 네이버에 로그인하면 바로 수집합니다 (최대 3시간 대기)`);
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
      checkLogin();
      resolve(ok);
    };
    const check = async (byUser) => {
      if (await naverLoggedIn()) return finish(true);
      if (byUser) status.textContent = `아직 로그인되지 않았습니다 (${new Date().toLocaleTimeString("ko-KR")} 확인). 로그인 창에서 로그인한 뒤 다시 눌러 주세요.`;
      if (auto && Date.now() - started > 3 * 3600000) {
        log("네이버 로그인을 3시간 기다렸지만 로그인되지 않아 자동 수집을 시작하지 않았습니다", "err");
        kakaoNotify("❌ 네이버 로그인을 3시간 기다렸지만 로그인되지 않아 오늘 자동 수집을 하지 않았습니다");
        finish(false);
      }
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
// 화면을 열어 둔 동안 로그인 상태가 바뀌면 바로 표시
try {
  chrome.cookies.onChanged.addListener((ch) => {
    if (ch.cookie && ch.cookie.name === "NID_AUT" && /naver\.com$/.test(ch.cookie.domain)) checkLogin();
  });
} catch {}

// ---------------------------------------------------------------------------
// 수집 기간 / 수집할 곳 고르기
// ---------------------------------------------------------------------------

function setRange(start, end) {
  $("#rangeStart").value = toLocalInputValue(start);
  $("#rangeEnd").value = toLocalInputValue(end);
}

function readRange() {
  const start = new Date($("#rangeStart").value);
  const end = new Date($("#rangeEnd").value);
  if (isNaN(start) || isNaN(end) || start >= end) throw new Error("수집 기간을 확인해 주세요 (시작이 끝보다 앞이어야 합니다)");
  return { start, end };
}

function renderRangeDefaultLabel() {
  const s = state.settings;
  const workday = s.workdayReport && isWorkday(new Date(), s);
  $("#rangeDefault").textContent = `기본값 (${workday ? "직전 근무일" : "전일"} ${s.rangeStartTime || s.cutoffTime || "07:30"} ~ 금일 ${s.cutoffTime || "07:30"})`;
}

// 수집 화면에서 입력한 시작·끝 시각을 기본값으로 저장 (날짜는 매일 자동으로 바뀜)
$("#saveRangeDefault").addEventListener("click", async () => {
  const hm = (v) => (String(v || "").match(/T(\d{2}:\d{2})/) || [])[1];
  const st = hm($("#rangeStart").value);
  const en = hm($("#rangeEnd").value);
  if (!st || !en) return ($("#rangeSaved").textContent = "시작·끝 시각을 먼저 입력해 주세요");
  const s = await loadSettings();
  s.rangeStartTime = st;
  s.cutoffTime = en;
  await saveSettings(s);
  state.settings = s;
  draft.rangeStartTime = st;
  draft.cutoffTime = en;
  $("#rangeStartTime").value = st;
  $("#cutoffTime").value = en;
  renderRangeDefaultLabel();
  $("#rangeSaved").textContent = `저장했습니다: 다음부터 전일 ${st} ~ 금일 ${en}`;
});

// 날짜가 바뀌면(수집 화면을 밤새 열어 둔 경우 등) 수집 기간 기본값을 오늘 기준으로 다시 맞춘다.
// 같은 날 안에서 직접 바꾼 기간은 그대로 둔다. 수집 중이면 건드리지 않는다
let rangeDay = new Date().toDateString();
function refreshRangeIfNewDay() {
  const today = new Date().toDateString();
  if (today === rangeDay || state.running) return;
  rangeDay = today;
  const r = defaultRange(new Date(), state.settings);
  // 이어서 작성할 기록을 골라 두었으면 시작은 그 기록이 끝난 시각
  setRange(state.base && state.base.end && state.base.end < r.end.getTime() ? new Date(state.base.end) : r.start, r.end);
  renderRangeDefaultLabel();
  log(`날짜가 바뀌어 수집 기간을 오늘 기준으로 맞췄습니다 (${fmtDateTime(r.start)} ~ ${fmtDateTime(r.end)})`);
}
setInterval(refreshRangeIfNewDay, 60 * 1000);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshRangeIfNewDay());
window.addEventListener("focus", refreshRangeIfNewDay);

$("#rangeDefault").addEventListener("click", () => {
  const r = defaultRange(new Date(), state.settings);
  setRange(r.start, r.end);
});
$("#range3h").addEventListener("click", () => {
  const end = new Date();
  setRange(new Date(end.getTime() - 3 * 3600 * 1000), end);
});

function renderPickList() {
  const box = $("#pickList");
  box.textContent = "";
  const s = state.settings;
  box.append(el("div", { class: "group", text: "네이버 카페" }));
  s.cafes.forEach((c, i) => {
    if (!c.on || !c.id) return;
    const on = s.collectMode !== "solo" || (s.soloCafes || []).includes(c.id);
    box.append(el("label", {}, el("input", { type: "checkbox", "data-kind": "cafe", "data-i": i, checked: on, onchange: updatePickCount }), c.name || c.id));
  });
  box.append(el("div", { class: "group", text: "자동차 커뮤니티" }));
  s.communities.forEach((c, i) => {
    if (!c.on || !c.url) return;
    box.append(el("label", {}, el("input", { type: "checkbox", "data-kind": "community", "data-i": i, checked: true, onchange: updatePickCount }), c.name || c.url));
  });
  updatePickCount();
}

// 보고 필요 개수 (담당자 지정 2027-01-02): 수집 모드별로 저장, 비우면 0 = 자동 추천
function reportCountOf(s) {
  const n = parseInt(s.collectMode === "solo" ? s.reportCountSolo : s.reportCountAll, 10);
  return n >= 1 && n <= 16 ? n : 0;
}

// 수집 모드: 전체 / 1인용
function renderMode() {
  const n = reportCountOf(state.settings);
  $("#reportCount").value = n || "";
  $("#reportCount").placeholder = `자동 ${state.settings.collectMode === "solo" ? "4~7" : "8~14"}`;
  const s = state.settings;
  for (const r of document.querySelectorAll("input[name=collectMode]")) r.checked = r.value === (s.collectMode || "all");
  $("#soloBox").hidden = s.collectMode !== "solo";
  $("#soloPrefix").value = s.soloPrefix || "";
}

async function saveModeSettings(patch) {
  const s = await loadSettings();
  Object.assign(s, patch);
  await saveSettings(s);
  state.settings = s;
  draft = structuredClone(s);
}

for (const r of document.querySelectorAll("input[name=collectMode]")) {
  r.addEventListener("change", async () => {
    await saveModeSettings({ collectMode: r.value });
    renderMode();
    renderPickList();
  });
}
$("#soloPrefix").addEventListener("change", (e) => saveModeSettings({ soloPrefix: e.target.value.trim() }));
$("#reportCount").addEventListener("change", async (e) => {
  const v = parseInt(e.target.value, 10);
  const n = v >= 1 ? Math.min(16, v) : "";
  e.target.value = n;
  await saveModeSettings({ [state.settings.collectMode === "solo" ? "reportCountSolo" : "reportCountAll"]: n });
  setSummary(n ? `보고 필요를 ${n}건으로 고릅니다 (${state.settings.collectMode === "solo" ? "1인용" : "전체"} 수집).` : "보고 필요 개수를 비웠습니다 → 자동 추천으로 고릅니다.");
});
$("#saveSolo").addEventListener("click", async () => {
  const ids = pickedSources().cafes.map((c) => c.id);
  await saveModeSettings({ soloCafes: ids });
  $("#soloInfo").textContent = `1인용 카페 ${ids.length}곳을 저장했습니다.`;
});

function pickedSources() {
  const cafes = [];
  const communities = [];
  for (const cb of document.querySelectorAll("#pickList input:checked")) {
    const i = +cb.dataset.i;
    if (cb.dataset.kind === "cafe") cafes.push(state.settings.cafes[i]);
    else communities.push(state.settings.communities[i]);
  }
  return { cafes, communities };
}

function updatePickCount() {
  const { cafes, communities } = pickedSources();
  $("#sourceCount").textContent = `— 카페 ${cafes.length}곳, 커뮤니티 ${communities.length}곳`;
}

function setAllPicks(fn) {
  [...document.querySelectorAll("#pickList input")].forEach((cb, idx) => (cb.checked = fn(cb, idx)));
  updatePickCount();
}
$("#pickAll").addEventListener("click", () => setAllPicks(() => true));
$("#pickNone").addEventListener("click", () => setAllPicks(() => false));
$("#pickTest").addEventListener("click", () => {
  let cafes = 0;
  let comms = 0;
  setAllPicks((cb) => (cb.dataset.kind === "cafe" ? cafes++ < 2 : comms++ < 1));
});

function updateAiInfo() {
  const s = state.settings;
  const m = MODELS.find((x) => x.id === s.model) || MODELS[0];
  if (!s.apiKey) {
    $("#useAi").checked = false;
    $("#aiInfo").textContent = "— API 키가 없어 키워드로만 고릅니다 (무료 시험 모드). 설정에서 키를 넣으면 AI 를 쓸 수 있습니다.";
  } else {
    $("#aiInfo").textContent = `— ${m.label}. 끄면 키워드로만 고르고 '주요 내용'에 제목이 들어갑니다 (무료).`;
  }
  $("#useAi").disabled = !s.apiKey;
}

function updateAutoInfo() {
  const s = state.settings;
  if (!s.autoRun) {
    $("#autoInfo").textContent = "자동 수집: 꺼짐";
    return;
  }
  const off = dayOffReason(new Date(), s);
  const mode = s.workdayReport ? ` · 근무일 보고서 모드${s.collectOnHolidays ? " (휴일엔 수집만, 다음 근무일에 합본)" : " (휴일엔 쉼)"}` : "";
  $("#autoInfo").textContent = `자동 수집: 매일 ${s.autoRunTime}${mode} · 오늘은 ${off ? `휴일(${off})` : "근무일"}`;
}

// ---------------------------------------------------------------------------
// 출처별 진행 표
// ---------------------------------------------------------------------------

const sourceRows = new Map();

function initSourceTable(sources) {
  const tbody = $("#sources tbody");
  tbody.textContent = "";
  sourceRows.clear();
  for (const src of sources) {
    const tr = el("tr", {}, el("td", { text: src.name }), el("td"), el("td"), el("td"), el("td"), el("td"));
    setStatusBadge(tr.children[5], "대기");
    tbody.append(tr);
    sourceRows.set(src.key, tr);
  }
  // 맨 위 합계 줄 (담당자 요청 2026-11-08): 출처 개수 · 열별 합계 · 부정 이슈 빨간 굵게 · 전체 상태 뱃지
  sourceTotalRow = el("tr", { class: "src-total" }, el("td"), el("td"), el("td"), el("td"), el("td"), el("td", { class: "st-cell" }));
  tbody.prepend(sourceTotalRow);
  updateSourceTotal();
  $("#sources").hidden = false;
}

let sourceTotalRow = null;
function updateSourceTotal() {
  const tr = sourceTotalRow;
  if (!tr || !tr.isConnected) return;
  const rows = [...sourceRows.entries()];
  const cafes = rows.filter(([k]) => k.startsWith("cafe:")).length;
  const comms = rows.length - cafes;
  const sum = (i) => rows.reduce((n, [, r]) => n + (parseInt(r.children[i].textContent, 10) || 0), 0);
  const td = tr.children;
  td[0].textContent = "";
  td[0].append(el("b", { text: `합계 · 총 ${rows.length}곳` }), el("div", { class: "hint", text: `동호회(카페) ${cafes}곳 · 자동차 커뮤니티 ${comms}곳` }));
  td[1].textContent = sum(1);
  td[2].textContent = sum(2);
  td[3].textContent = sum(3);
  td[4].textContent = "";
  td[4].append(el("b", { class: "count-red", text: `${sum(4)}건` }));
  const done = rows.filter(([, r]) => /^(완료|실패|건너뜀|중지)/.test(r.children[5].textContent)).length;
  const failed = rows.filter(([, r]) => /^(실패|건너뜀)/.test(r.children[5].textContent)).length;
  td[5].textContent = "";
  let text;
  let kind;
  if (state.running) {
    text = `수집 중 ${done}/${rows.length}`;
    kind = "reading";
  } else if (state.stopRequested) {
    text = `중지됨 (${done}/${rows.length}곳)`;
    kind = "skip";
  } else if (done === rows.length && rows.length) {
    text = failed ? `전체 수집 완료 (확인 필요 ${failed}곳)` : "전체 수집 완료";
    kind = failed ? "skip" : "alldone";
  } else {
    text = `대기 (${done}/${rows.length}곳 끝)`;
    kind = "wait";
  }
  td[5].append(el("span", { class: `st-badge st-${kind}`, text }));
}

// 상태 칸: 둥근 색 뱃지 (담당자 요청 2026-11-07). 본문 확인 중·판정 중은 커졌다 작아지며 색이 흐르는 움직임으로 작동 중임을 표시
// (칸의 글자(textContent)는 그대로라 진행 계산·이어하기 판단은 바뀌지 않음)
function setStatusBadge(td, status, error = false) {
  const t = String(status || "");
  const kind = error || /^실패/.test(t)
    ? "fail"
    : /^본문 확인/.test(t)
      ? "reading"
      : /^판정/.test(t)
        ? "judging"
        : /^(글 목록|후보)/.test(t)
          ? "listing"
          : /^완료/.test(t)
            ? "done"
            : /^(건너뜀|중지)/.test(t)
              ? "skip"
              : "wait";
  td.className = "st-cell";
  td.textContent = "";
  td.append(el("span", { class: `st-badge st-${kind}`, text: t, title: t }));
}

function updateSource(key, { listed, candidates, read, issues, status, error } = {}) {
  heartbeat(status);
  const tr = sourceRows.get(key);
  if (!tr) return;
  const td = tr.children;
  if (listed !== undefined) td[1].textContent = listed;
  if (candidates !== undefined) td[2].textContent = candidates;
  if (read !== undefined) td[3].textContent = read;
  if (issues !== undefined) td[4].textContent = issues;
  if (status !== undefined) {
    status = korMsg(status);
    setStatusBadge(td[5], status, error);
  }
  updateSourceTotal();
  showProgress(tr);
}

// 수집 중 진행 상황: 요약 줄과 탭 제목에 "몇 곳 중 몇 곳 끝" 을 보여 준다 (멈춘 것처럼 보이지 않게)
function showProgress(current) {
  if (!state.running) return;
  const rows = [...sourceRows.values()];
  const done = rows.filter((tr) => /^(완료|실패|건너뜀|중지)/.test(tr.children[5].textContent)).length;
  const name = current ? current.children[0].textContent : "";
  const st = current ? current.children[5].textContent : "";
  state.progress = { done, total: rows.length };
  setSummary(`수집 진행 중: ${rows.length}곳 중 ${done}곳 끝 · 지금 ${name} ${st} · 지금까지 부정 이슈 ${state.rows.length}건 (결과는 한 곳씩 끝날 때마다 늘어나고, 전체는 보통 20~40분 걸립니다)`);
  document.title = `⏳ ${done}/${rows.length} 수집 중 - 부정 이슈 모니터링`;
  liveRunSave();
}

// 웹 수집 화면에 실시간으로 (1.10.193~): 동호회별 진행 + 지금까지 모은 글을 'liveRun' 에 6초마다 → hdbackup.js 가 서버로
let liveRunAt = 0, liveRunTimer = null;
const LIVE_RUN_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function liveRunSave(force) {
  clearTimeout(liveRunTimer);
  if (state.webPpt) return; // 웹 요청 PPT 작성 중엔 그 진행을 보냄
  const wait = force ? 0 : Math.max(0, 6000 - (Date.now() - liveRunAt));
  liveRunTimer = setTimeout(() => {
    liveRunAt = Date.now();
    const src = [...sourceRows.values()].map((tr) => { const t = tr.children; return { name: t[0].textContent.slice(0, 40), listed: t[1].textContent, cand: t[2].textContent, read: t[3].textContent, issues: t[4].textContent, status: t[5].textContent.slice(0, 40) }; });
    const rows = (state.rows || []).slice(0, 600).map((r) => ({ community: r.community, car: r.car, category: r.category, summary: r.summary, title: String(r.title || "").slice(0, 160), url: r.url, date: r.date ? +r.date : null, highlight: !!r.highlight, report: !!r.report, safety: !!r.safety, leak: !!r.leak, views: r.views ?? null, ccount: r.ccount ?? null, year: r.year || "" }));
    chrome.storage.local.set({ liveRun: { id: LIVE_RUN_ID + (state.runStartedAt || ""), at: liveRunAt, running: !!state.running, done: (state.progress || {}).done || 0, total: (state.progress || {}).total || 0, range: state.range ? { start: +state.range.start, end: +state.range.end } : null, sources: src, rows } }).catch(() => {});
  }, wait);
}

// ---------------------------------------------------------------------------
// 결과 표 (받기 전에 고치기)
// ---------------------------------------------------------------------------

function fmtMonthDay(d) {
  return d ? `${pad2(d.getMonth() + 1)}월 ${pad2(d.getDate())}일` : "";
}

// 조회수·댓글 수·강한 비판 표시 (URL 칸 앞, 값이 있을 때만)
function countsBadge(r) {
  const parts = [];
  if (r.views != null) parts.push(`👁 ${Number(r.views).toLocaleString()}`);
  if (r.ccount != null && !(r.views != null && r.views > 0 && r.ccount > r.views)) parts.push(`💬 ${Number(r.ccount).toLocaleString()}`); // 조회수보다 큰 댓글 수는 잘못 읽은 값
  if (r.harsh) parts.push("🔥");
  if (!parts.length) return null;
  const hot = r.harsh || r.views >= 1000 || r.ccount >= 20;
  return el("span", { class: `counts${hot ? " hot" : ""}`, title: `조회 ${r.views ?? "-"} · 댓글 ${r.ccount ?? "-"}${r.harsh ? " · 강한 비판·욕설 있음" : ""}`, text: parts.join(" ") });
}

// 결과 표 링크: 바로 열면 안 보이는 글(넥쏘 카페·영운모, 검색 경유로 읽은 글)은 네이버 검색(카페 탭) 결과로.
// 표시 글자와 엑셀·PPT·RAW 에는 원본 주소 그대로
function resultHref(r) {
  const hard = r.viaSearch || VIA_SEARCH_CAFES.some((c) => (r.url || "").includes(`/${c}/`));
  if (!hard || !r.title) return r.url;
  const q = String(r.title).replace(/\s+/g, " ").trim().slice(0, 80);
  return `https://search.naver.com/search.naver?ssc=tab.cafe.all&query=${encodeURIComponent(q)}`;
}

// 안전사고 우려 글 (시트 오작동·밀림·급가속·끼임 등으로 사고 날 뻔·다칠 뻔·조심하라는 글) → 결과 표에서 연보라색
// (담당자 요청 2026-10-24: 노란색 집중 관리 항목처럼 눈에 띄게. AI 판정(safety)이 없는 예전 결과는 제목·본문·주요 내용 글자로 판단)
const SAFETY_RE = /사고\s?(가\s?)?날\s?뻔|큰일\s?날\s?뻔|죽을\s?뻔|다칠\s?뻔|아찔|위험(했|하|합|해|천만|한)|사고\s?위험|안전\s?(사고|위협|우려)|조심(하세요|하시길|하십시오|들 하)|주의(하세요|하시길)|급발진|급가속|차량\s?밀림|밀림\s?(현상|사고)|끼임|미끄러/;
// 운전 조작·제동·동력에 직접 영향을 주는 결함은 '위험'이란 말이 없어도 안전 우려 (담당자 지적 2026-11-04:
// CN8 페달 간섭 글 중 "페달 간섭으로 신발 끝 걸림", "언덕 시동 꺼짐 및 브레이크 발걸림" 2건만 연보라색이 빠짐)
// → AI 가 false 라고 해도 제목·주요 내용에 이런 표현이 있으면 연보라색
const SAFETY_STRONG_RE = /페달[^,.·]{0,8}(간섭|걸림|걸리|끼)|(발|신발)[^,.·]{0,6}(걸림|걸리|끼임)|발\s?걸림|브레이크[^,.·]{0,6}(발걸림|걸림|밀림|안\s?(듣|밟)|불가|미작동|먹통)|제동[^,.·]{0,4}(불가|안\s?됨|이상|미작동)|(주행|운행|고속|언덕|오르막|정차)[^,.·]{0,8}시동\s?(이\s?)?꺼|(주행|고속)[^,.·]{0,6}(가속|출력)\s?(불가|안\s?됨|저하)|조향[^,.·]{0,4}(불가|이상|무거|잠김)|핸들[^,.·]{0,4}(잠김|무거|안\s?돌)|급발진|급가속|추돌|화재|연기\s?(발생|나)/;
function isSafetyRow(r) {
  const head = `${r.title || ""}\n${r.summary || ""}`;
  if (r.safety === true || SAFETY_STRONG_RE.test(head)) return true;
  if (typeof r.safety === "boolean") return false;
  return SAFETY_RE.test(`${head}\n${r.excerpt || ""}`);
}

// 신차 이미지 유출 글 → 결과 표에서 민트색 (담당자 지정 2026-11-03, 보고 필요 대상 아님)
function isLeakRow(r) {
  if (typeof r.leak === "boolean") return r.leak;
  return LEAK_RE.test(`${r.title || ""}\n${r.summary || ""}`);
}

function renderResults() {
  const tbody = $("#results tbody");
  tbody.textContent = "";
  state.rows.forEach((r, i) => {
    // 자동 학습 기준값이 없는 행(예전 버전 결과·불러온 엑셀·데일리 DB): 처음 보여 준 값을 기준으로, 이후 고친 것부터 학습
    // 이미 수집한 결과에도 노란색 보강 적용 (담당자가 직접 끈 행은 그대로)
    if (!r.highlight && !r.highlightOff && seatHighlight(r)) r.highlight = true;
    if (/계기판/.test(r.summary || "")) r.summary = fixFixedTerms(r.summary); // 이미 수집한 결과도 계기반으로
    if (!r.ai) r.ai = { car: r.car, category: r.category, summary: r.summary, highlight: !!r.highlight };
    if (r.aiReport === undefined) r.aiReport = !!r.report;
    const sum = el("input", { type: "text", value: r.summary, title: r.summary, oninput: (e) => (r.summary = e.target.value, e.target.title = e.target.value, saveLastResult(), learnRow(r)) });
    const tr = el(
      "tr",
      { class: `${r.highlight ? "yellow" : ""} ${isSafetyRow(r) ? "safety" : ""} ${isLeakRow(r) ? "leak" : ""} ${r.report ? "report" : ""} ${r.selected ? "selected" : ""}`, title: isLeakRow(r) ? "신차 이미지 유출 글 (민트색 · 보고 필요 대상 아님)" : isSafetyRow(r) ? "안전사고 우려 글 (연보라색)" : "" },
      el(
        "td",
        { class: "sel" },
        el("input", {
          type: "checkbox",
          checked: !!r.selected,
          onchange: (e) => {
            r.selected = e.target.checked;
            tr.classList.toggle("selected", r.selected);
            updateSelection();
          },
        })
      ),
      el("td", { class: "comm", text: r.community, title: r.community }),
      el("td", {}, el("input", { type: "text", value: r.car, size: 7, oninput: (e) => (r.car = e.target.value, saveLastResult(), learnRow(r)) })),
      el("td", {}, el("input", { type: "text", class: "year", value: r.year || "", placeholder: "-", title: "확인 연식 (화면 검토용, 엑셀에는 안 들어감)", oninput: (e) => (r.year = e.target.value, saveLastResult()) })),
      el("td", { text: fmtMonthDay(r.date) }),
      el(
        "td",
        {},
        (() => {
          const sel = el("select", { onchange: (e) => (r.category = e.target.value, saveLastResult(), learnRow(r)) });
          for (const c of ["품질", "응대", "결품"]) sel.append(el("option", { value: c, text: c, selected: r.category === c }));
          return sel;
        })()
      ),
      el("td", { class: "url" }, countsBadge(r), r.viaSearch || (VIA_SEARCH_CAFES.some((c) => (r.url || "").includes(`/${c}/`)) && r.title) ? el("img", { class: "viasearch", src: "icons/naver-cafe.svg", alt: "네이버 검색", title: "바로 열면 안 보이는 글이라 링크를 네이버 검색 결과로 엽니다 (엑셀·PPT·RAW 에는 원본 주소)" }) : null, el("a", { href: resultHref(r), target: "_blank", title: `${r.url}${resultHref(r) !== r.url ? "\n→ 누르면 네이버 검색 결과로 열림 (원본 주소는 엑셀·PPT·RAW 에 들어감)" : ""}${r.views != null ? `\n조회 ${r.views}` : ""}${r.ccount != null ? ` · 댓글 ${r.ccount}` : ""}${r.harsh ? "\n강한 비판·욕설 있음" : ""}`, text: r.url.replace(/^https?:\/\/(www\.)?/, "") })),
      el("td", { class: "sum" }, sum),
      el(
        "td",
        {},
        el("input", {
          type: "checkbox",
          checked: !!r.highlight,
          onchange: (e) => {
            r.highlight = e.target.checked;
            if (r.highlight) delete r.highlightOff;
            else r.highlightOff = true; // 직접 끈 노란색은 자동으로 다시 켜지 않는다
            tr.classList.toggle("yellow", r.highlight);
            saveLastResult();
            learnRow(r);
          },
        })
      ),
      (() => {
        const td = el("td", { class: `rep${r.report ? "" : " off"}`, text: r.report ? "✅" : "☐", title: r.kind === "community" ? "자동차 커뮤니티 글 (보고 필요 대상 아님)" : "눌러서 보고 필요 표시/해제" });
        td.addEventListener("click", () => {
          r.report = !r.report;
          learnRow(r);
          td.textContent = r.report ? "✅" : "☐";
          td.classList.toggle("off", !r.report);
          tr.classList.toggle("report", r.report);
          saveLastResult();
        });
        return td;
      })(),
      el(
        "td",
        {},
        el("button", {
          class: "del",
          text: "삭제",
          onclick: () => {
            learnDelete(state.rows.splice(i, 1));
            renderResults();
            saveLastResult();
          },
        })
      )
    );
    tbody.append(tr);
  });
  $("#results").hidden = !state.rows.length;
  $("#resultsTitle").hidden = !state.rows.length;
  $("#resultTools").hidden = !state.rows.length;
  $("#resultCount").textContent = `${state.rows.length}건 · 보고 필요 ${state.rows.filter((r) => r.report).length}건`;
  renderResultStats();
  updateSelection();
  $("#download").disabled = !state.rows.length && !state.range;
  $("#downloadPlain").disabled = $("#download").disabled;
}

// 결과 머리줄 오른쪽 요약: 최다 차종 · 최다 유사 이슈 · 최다 동호회 (담당자 요청 2026-12-19)
function resultStats(rows) {
  const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const cars = new Map();
  for (const r of rows) {
    const c = String(r.car || "").trim();
    if (c && c !== "-") cars.set(c, (cars.get(c) || 0) + 1);
  }
  const clubs = new Map();
  for (const r of rows.filter(isCafeRow)) if (r.community) clubs.set(r.community, (clubs.get(r.community) || 0) + 1);
  // 유사 이슈: '주요 내용' 핵심 단어가 2개 이상 겹치는 글끼리 (단어가 1개뿐인 글은 그 단어가 같으면)
  const toks = rows.map((r) => issueTokens(r.summary));
  const same = (a, b) => {
    if (!a.length || !b.length) return false;
    const hit = a.filter((x) => b.some((y) => x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x))))).length;
    return hit >= Math.min(2, a.length, b.length);
  };
  let best = null;
  rows.forEach((r, i) => {
    if (!toks[i].length) return;
    const members = rows.map((_, j) => j).filter((j) => j === i || same(toks[i], toks[j]));
    if (!best || members.length > best.members.length) best = { i, members };
  });
  let issue = null;
  if (best && best.members.length >= 2) {
    // 대표 문구: 묶음 안에서 가장 많이 나온 '주요 내용' (같으면 짧은 것)
    const freq = new Map();
    for (const j of best.members) {
      const s = String(rows[j].summary || "").trim();
      if (s) freq.set(s, (freq.get(s) || 0) + 1);
    }
    const label = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    const carsIn = top(new Map(best.members.map((j) => String(rows[j].car || "").trim()).filter((c) => c && c !== "-").reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map())));
    issue = { label, n: best.members.length, cars: carsIn.slice(0, 3).map((x) => x[0]) };
  }
  return { cars: top(cars), issue, clubs: top(clubs) };
}
function renderResultStats() {
  const box = $("#resultStats");
  if (!box) return;
  box.hidden = !state.rows.length;
  box.textContent = "";
  if (!state.rows.length) return;
  const st = resultStats(state.rows);
  const rest = (list) => (list.length > 1 ? list.slice(1, 3).map(([k, n]) => `${k} ${n}`).join(" · ") : "");
  const item = (label, main, sub, title) => el("div", { class: "rs-item", title: title || "" }, el("span", { class: "rs-label", text: label }), el("span", { class: "rs-main", text: main }), sub ? el("span", { class: "rs-sub", text: sub }) : null);
  box.append(
    item("최다 차종", st.cars.length ? `${st.cars[0][0]} ${st.cars[0][1]}건` : "-", rest(st.cars), "차종 칸 값 그대로 센 건수"),
    item("최다 유사 이슈", st.issue ? `${st.issue.label} ${st.issue.n}건` : "-", st.issue && st.issue.cars.length ? st.issue.cars.join(" · ") : "", "주요 내용의 핵심 단어가 2개 이상 겹치는 글끼리 묶은 수"),
    item("최다 동호회", st.clubs.length ? `${st.clubs[0][0]} ${st.clubs[0][1]}건` : "-", rest(st.clubs), "네이버 카페 동호회별 건수"),
  );
}

const serializeRows = (rows) => rows.map(({ selected, ...r }) => ({ ...r, date: r.date ? r.date.getTime() : null }));

// 선택(왼쪽 체크) 상태 → '선택 삭제' 버튼·전체 선택 체크
function updateSelection() {
  const n = state.rows.filter((r) => r.selected).length;
  $("#deleteSelected").disabled = !n;
  $("#deleteSelected").textContent = n ? `선택 삭제 (${n}건)` : "선택 삭제";
  const all = $("#selectAll");
  all.checked = n > 0 && n === state.rows.length;
  all.indeterminate = n > 0 && n < state.rows.length;
}

$("#selectAll").addEventListener("change", (e) => {
  state.rows.forEach((r) => (r.selected = e.target.checked));
  renderResults();
});

$("#deleteSelected").addEventListener("click", async () => {
  const n = state.rows.filter((r) => r.selected).length;
  if (!n || !confirm(`선택한 ${n}건을 결과에서 지울까요?`)) return;
  learnDelete(state.rows.filter((r) => r.selected));
  state.rows = state.rows.filter((r) => !r.selected);
  renderResults();
  await saveLastResult();
});

$("#clearResults").addEventListener("click", async () => {
  if (state.running || !state.rows.length) return;
  if (!confirm(`결과 표의 ${state.rows.length}건을 모두 비울까요? (데일리 DB 에 저장된 이력은 지워지지 않습니다)`)) return;
  state.rows = [];
  state.dbEntryId = "none"; // 결과 표만 비움 (데일리 DB 이력은 그대로, DB 를 덮어쓰지 않음)
  renderResults();
  await saveLastResult();
  setSummary("결과를 비웠습니다.");
});
const deserializeRows = (rows) => (rows || []).map((r) => ({ ...r, date: r.date ? new Date(r.date) : null }));

// ---------------------------------------------------------------------------
// 데일리 DB: 수집할 때마다 결과를 저장, 엑셀 받기·결과 보기·이어받기 기준
// ---------------------------------------------------------------------------

const DB_MAX = Infinity; // 수집 기록은 영구 보관 (담당자 요청 2026-11-05)

async function dbList() {
  const { dailyDb = [] } = await chrome.storage.local.get("dailyDb");
  return dailyDb;
}

async function dbSave(entry) {
  const list = await dbList();
  state.dbEntryId = entry.id; // 결과 표에서 고치면 이 DB 항목에도 반영
  list.unshift(entry);
  await chrome.storage.local.set({ dailyDb: list.slice(0, DB_MAX) });
  saveWebSafety();
}

// 웹 데일리 DB 의 '안전 우려 게시글 모음'용 (담당자 요청 2027-01-02): 이 확장이 계산한 날짜별 목록(1인용 날의 전체 데이터 반영 포함)을
// 그대로 'webSafety' 에 저장 → hdbackup.js 가 웹 보관함으로 올림 (웹에서 따로 계산하면 숫자가 어긋날 수 있어서)
async function saveWebSafety(days) {
  try {
    days = days || (await safetyByDay());
    const v = days.map((d) => ({ dayKey: d.dayKey, solo: !!d.solo, rows: d.rows.map(({ selected, ...r }) => ({ ...r, date: r.date instanceof Date ? r.date.getTime() : r.date ?? null })) }));
    const { webSafety } = await chrome.storage.local.get("webSafety");
    if (webSafety && JSON.stringify(webSafety.days) === JSON.stringify(v)) return;
    await chrome.storage.local.set({ webSafety: { at: Date.now(), days: v } });
  } catch (e) {
    console.warn("웹 안전 우려 모음 저장 실패", e);
  }
}

function fmtDuration(ms) {
  const sec = Math.round(ms / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}시간 ${m}분 ${s}초` : m ? `${m}분 ${s}초` : `${s}초`;
}

function dbLabel(e) {
  return `${fmtDateTime(new Date(e.finishedAt))} 수집 · ${fmtDateTime(new Date(e.range.start))}~${fmtDateTime(new Date(e.range.end))} · ${e.count}건`;
}

// 백업 폴더(크롬 LevelDB 파일)에서 옛 데일리 DB 기록 찾기 → 고른 것을 데일리 DB 에 되살림
let recoverFound = [];
$("#recoverDir").addEventListener("change", async (ev) => {
  const files = [...ev.target.files].filter((f) => /\.(log|ldb|sst)$/i.test(f.name));
  ev.target.value = "";
  $("#recoverList").textContent = "";
  $("#recoverDo").hidden = true;
  if (!files.length) return ($("#recoverInfo").textContent = "이 폴더에는 .ldb / .log 파일이 없습니다. Local Extension Settings 안의 확장 ID 폴더를 복사한 것인지 확인해 주세요.");
  $("#recoverInfo").textContent = `파일 ${files.length}개를 읽는 중…`;
  const loaded = [];
  for (const f of files) loaded.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  const { runs, lastResults } = LevelRecover.findRuns(loaded);
  const current = new Map((await dbList()).map((e) => [e.id, e]));
  recoverFound = [];
  for (const e of runs) {
    const cur = current.get(e.id);
    if (cur && (cur.rows || []).length >= e.rows.length) continue; // 지금 DB 가 같거나 더 많으면 건너뜀
    recoverFound.push({ kind: "run", e, cur });
  }
  for (const v of lastResults) {
    if (!v.range) continue;
    recoverFound.push({ kind: "last", e: { id: `recovered-${v.range.start}-${v.range.end}`, startedAt: v.savedAt || v.range.end, finishedAt: v.savedAt || v.range.end, range: v.range, count: v.rows.length, rows: v.rows, base: "복구(지난 결과 화면)" } });
  }
  recoverFound.sort((a, b) => b.e.finishedAt - a.e.finishedAt);
  if (!recoverFound.length) {
    $("#recoverInfo").textContent = "되살릴 옛 기록을 찾지 못했습니다 (지금 데일리 DB 보다 많은 기록이 없음).";
    return;
  }
  $("#recoverInfo").textContent = `되살릴 수 있는 기록 ${recoverFound.length}개를 찾았습니다. 고른 뒤 [선택한 기록 복구]를 누르세요.`;
  recoverFound.forEach((x, i) => {
    const e = x.e;
    $("#recoverList").append(
      el("label", { class: "check" },
        el("input", { type: "checkbox", value: String(i), checked: x.kind === "run" && !!x.cur }),
        ` ${x.kind === "last" ? "[지난 결과 화면] " : ""}${fmtDateTime(new Date(e.finishedAt))} 수집 · ${fmtDateTime(new Date(e.range.start))}~${fmtDateTime(new Date(e.range.end))} · `,
        el("b", { class: "count-red", text: `${e.rows.length}건` }),
        x.cur ? ` (지금 DB 에는 ${(x.cur.rows || []).length}건)` : " (지금 DB 에 없음)"
      )
    );
  });
  $("#recoverDo").hidden = false;
});

$("#recoverDo").addEventListener("click", async () => {
  const picked = [...document.querySelectorAll("#recoverList input:checked")].map((x) => recoverFound[+x.value]);
  if (!picked.length) return;
  const all = await dbList();
  for (const x of picked) {
    const i = all.findIndex((y) => y.id === x.e.id);
    const entry = { ...x.e, count: x.e.rows.length, recoveredAt: Date.now() };
    if (i >= 0) {
      if (!all[i].origRows) all[i].origRows = all[i].rows; // 복구 전 상태도 보관
      all[i] = { ...all[i], rows: entry.rows, count: entry.count, recoveredAt: entry.recoveredAt };
    } else all.push(entry);
  }
  all.sort((a, b) => b.finishedAt - a.finishedAt);
  await chrome.storage.local.set({ dailyDb: all.slice(0, DB_MAX) });
  $("#recoverInfo").textContent = `${picked.length}개 기록을 데일리 DB 에 되살렸습니다. 아래 목록과 '이어서 작성'·'이전 기록 불러오기'에서 쓸 수 있습니다.`;
  $("#recoverList").textContent = "";
  $("#recoverDo").hidden = true;
  await renderBaseOptions();
  renderDb();
});

// PPT·RAW 작성 화면이 쓰는 저장소(IndexedDB 'report-extension')의 RAW 파일 이력
function pptKv(mode, fn) {
  return new Promise((resolve) => {
    const open = indexedDB.open("report-extension", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction("kv", mode);
        const req = fn(tx.objectStore("kv"));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    };
  });
}

// 바이트를 엑셀 저장 폴더(없으면 다운로드 폴더)에 저장, 같은 이름이면 (1)
async function saveBytesFile(fileName, bytes, mime, overwrite = false) {
  const dir = await withTimeout(getSaveDir(), 5000, "저장 폴더 읽기").catch(() => null);
  if (dir && (await saveDirPermission(dir, true).catch(() => false))) {
    try {
      const name = overwrite ? fileName : await uniqueFileName(dir, fileName);
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(bytes);
      await w.close();
      return `'${dir.name}' 폴더 (${name})`;
    } catch {}
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    await chrome.downloads.download({ url, filename: fileName, conflictAction: overwrite ? "overwrite" : "uniquify", saveAs: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return "다운로드 폴더";
}

// RAW data 담당자 수정본 올리기 (담당자 요청 2026-10-26)
// - 위 [RAW 수정본 올리기]: 새 줄로 보관하고 다음 RAW 이어 쓰기 기준으로
// - 줄의 [수정본 올리기]: 그 줄의 파일을 고친 파일로 바꾸고, 그 줄이 기준(또는 가장 최근)이면 기준도 고친 파일로
let rawTarget = null;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
async function readRawUpload(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error(`${file.name}: .xlsx 엑셀 파일만 올릴 수 있습니다`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const files = await Zip.read(bytes).catch(() => null);
  if (!files || !files.has("xl/workbook.xml")) throw new Error(`${file.name}: 엑셀 파일을 읽지 못했습니다`);
  return bytes;
}
function refreshPptRawInfo(saved) {
  try {
    const w = $("#pptFrame") && $("#pptFrame").contentWindow;
    if (w && typeof w.showRawInfo === "function") w.showRawInfo(saved);
  } catch {}
}
// ---------------------------------------------------------------------------
// 데일리 DB 표 페이지 나누기 (담당자 요청 2026-11-05: 기록은 영구 보관, 표는 10개씩 나눠 보기)
// ---------------------------------------------------------------------------
const PAGE_SIZE = 10;
const dbPages = {};
function pageOf(key, list, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(1, dbPages[key] || 1), pages);
  dbPages[key] = p;
  return { items: list.slice((p - 1) * size, p * size), p, pages, from: (p - 1) * size };
}
// 표 바로 아래에 « ‹ 1 2 3 › » 단추
function renderPager(table, key, total, p, pages, rerender, size = PAGE_SIZE) {
  const id = `pager-${key}`;
  let box = document.getElementById(id);
  if (!box) {
    box = document.createElement("div");
    box.id = id;
    box.className = "pager";
    table.after(box);
  }
  box.textContent = "";
  box.hidden = pages <= 1;
  if (pages <= 1) return;
  const go = (n) => {
    dbPages[key] = n;
    rerender();
  };
  const btn = (label, n, cur = false, dis = false) => el("button", { type: "button", class: cur ? "cur" : "", text: label, disabled: dis || cur, onclick: () => go(n) });
  box.append(btn("«", 1, false, p === 1), btn("‹", p - 1, false, p === 1));
  const lo = Math.max(1, Math.min(p - 4, pages - 9));
  for (let i = lo; i <= Math.min(pages, lo + 9); i++) box.append(btn(String(i), i, i === p));
  box.append(btn("›", p + 1, false, p === pages), btn("»", pages, false, p === pages));
  box.append(el("span", { class: "hint", text: ` ${total}개 중 ${(p - 1) * size + 1}–${Math.min(total, p * size)}` }));
}

// RAW 파일 보관 (영구, 담당자 요청 2026-11-05): 목록(가벼운 정보)은 "rawHistory", 파일 내용은 "rawFile:<id>" 에 따로
// 예전처럼 목록 안에 파일 내용이 들어 있으면 처음 읽을 때 따로 옮긴다. 목록은 보고 날짜(파일 이름의 날짜) 최근 순
const rawFileKey = (id) => `rawFile:${id}`;
async function rawHistList() {
  const hist = (await pptKv("readonly", (st) => st.get("rawHistory"))) || [];
  let changed = false;
  for (const h of hist) {
    if (!h.id) {
      h.id = `raw-${h.at}-${Math.random().toString(36).slice(2, 7)}`;
      changed = true;
    }
    if (h.bytes) {
      const b = h.bytes;
      await pptKv("readwrite", (st) => st.put(b, rawFileKey(h.id)));
      h.size = b.length;
      delete h.bytes;
      changed = true;
    }
    if (!h.date) {
      const d = DailyPpt.dateFromName(h.name);
      if (d) {
        h.date = d;
        changed = true;
      }
    }
  }
  if (changed) await pptKv("readwrite", (st) => st.put(hist, "rawHistory"));
  return hist.sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
}
const rawBytesOf = (h) => pptKv("readonly", (st) => st.get(rawFileKey(h.id)));
// 같은 이름의 파일은 새 것으로 바꾼다
async function rawHistAdd(meta, bytes) {
  const list = await rawHistList();
  for (const x of list.filter((x) => x.name === meta.name)) await pptKv("readwrite", (st) => st.delete(rawFileKey(x.id)));
  const e = { ...meta, size: bytes.length };
  await pptKv("readwrite", (st) => st.put(bytes, rawFileKey(e.id)));
  await pptKv("readwrite", (st) => st.put([e, ...list.filter((x) => x.name !== meta.name)], "rawHistory"));
  return e;
}

// RAW 파일의 보고 날짜별 최근 행 보관 (안전 우려 게시글 모음용, 담당자 요청 2026-11-05)
// RAW 는 날마다 그날 행이 덧붙는 누적 파일 → 앞뒤 날짜 파일을 비교하면 그날 보고된 행이 정확히 나온다
// kv "rawRecent": { "2026-10-13": [{cafe, car, serial, kind, url, main}…] } (보고 날짜 40일 전 게시일부터만)
async function registerRawRecent(date, bytes) {
  if (!date || typeof Raw === "undefined") return 0;
  const [y, m, d] = date.split("-").map(Number);
  const rows = await Raw.readRows(bytes, Raw.toSerial(y, m, d) - 40);
  const all = (await pptKv("readonly", (st) => st.get("rawRecent"))) || {};
  all[date] = rows;
  await pptKv("readwrite", (st) => st.put(all, "rawRecent")); // 영구 보관
  rawRowsCache = null;
  return rows.length;
}

$("#moDbUpload").addEventListener("change", (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  if (files.length) uploadMonthlyReports(files);
});
$("#rawUpload").addEventListener("change", async (ev) => {
  const files = [...ev.target.files].sort((a, b) => (a.name < b.name ? -1 : 1));
  ev.target.value = "";
  if (!files.length) return;
  const ok = [];
  const bad = [];
  let newest = null;
  const latest = await pptKv("readonly", (st) => st.get("rawLatest"));
  const latestDate = latest ? DailyPpt.dateFromName(latest.name) : "";
  setSummary(`RAW 파일 ${files.length}개 읽는 중… (큰 파일이라 조금 걸립니다)`);
  for (const f of files) {
    try {
      const bytes = await readRawUpload(f);
      const date = DailyPpt.dateFromName(f.name);
      const now = Date.now();
      await rawHistAdd({ id: `raw-${now}-${ok.length}`, at: now, name: f.name, uploaded: true, detail: `담당자가 올린 파일${date ? ` (${date} 보고)` : ""}`, rows: 0, date }, bytes);
      if (date) await registerRawRecent(date, bytes);
      if (!newest || (date || "") >= (newest.date || "")) newest = { f, bytes, date };
      ok.push(`${f.name}${date ? "" : " (파일 이름에 날짜가 없어 안전 우려 모음에는 쓰지 않음)"}`);
    } catch (e) {
      bad.push(`${f.name}: ${e.message || e}`);
    }
  }
  // 다음 RAW 이어 쓰기 기준: 올린 파일 중 가장 최근 날짜가 지금 기준보다 같거나 새로우면 그 파일로
  let baseMsg = "";
  if (newest && (!latestDate || !newest.date || newest.date >= latestDate)) {
    const saved = { name: newest.f.name, bytes: newest.bytes, savedAt: fmtDateTime(new Date()) };
    await pptKv("readwrite", (st) => st.put(saved, "rawLatest"));
    refreshPptRawInfo(saved);
    baseMsg = `\n\n다음 RAW data 는 ${newest.f.name} 끝에 이어 씁니다.`;
  } else if (newest) baseMsg = `\n\n다음 RAW 이어 쓰기 기준은 더 최근 파일(${latest.name}) 그대로입니다.`;
  setSummary(`RAW 파일 ${ok.length}개 보관${bad.length ? ` · 실패 ${bad.length}개` : ""}`);
  alert(`${ok.length ? `✅ RAW 파일 ${ok.length}개를 데일리 DB 에 보관했습니다 (안전 우려 게시글 모음에도 반영)\n${ok.join("\n")}` : ""}${bad.length ? `\n\n⚠ 올리지 못한 파일\n${bad.join("\n")}` : ""}${baseMsg}`);
  renderRawHistory();
  renderSafety();
});
$("#rawOne").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  ev.target.value = "";
  const target = rawTarget;
  rawTarget = null;
  if (!f || !target) return;
  try {
    const bytes = await readRawUpload(f);
    const hist = await rawHistList();
    const latest = await pptKv("readonly", (st) => st.get("rawLatest"));
    const i = hist.findIndex((x) => x.id === target.id);
    if (i < 0) throw new Error("바꿀 RAW 기록을 찾지 못했습니다. 화면을 새로 고친 뒤 다시 해 주세요");
    const h = hist[i];
    const wasBase = latest && latest.name === h.name && latest.bytes && latest.bytes.length === h.size;
    hist[i] = { ...h, name: f.name, size: bytes.length, edited: true, origName: h.origName || h.name, editedAt: Date.now(), detail: `담당자 수정본${h.detail ? ` (처음: ${h.detail})` : ""}`, date: DailyPpt.dateFromName(f.name) || h.date };
    await pptKv("readwrite", (st) => st.put(bytes, rawFileKey(h.id)));
    await pptKv("readwrite", (st) => st.put(hist, "rawHistory"));
    if (hist[i].date) await registerRawRecent(hist[i].date, bytes).catch(() => {});
    let msg = "";
    if (wasBase || i === 0 || confirm(`다음 RAW data 를 이 수정본 끝에 이어 쓸까요?\n${f.name}`)) {
      const saved = { name: f.name, bytes, savedAt: fmtDateTime(new Date()) };
      await pptKv("readwrite", (st) => st.put(saved, "rawLatest"));
      refreshPptRawInfo(saved);
      msg = "\n\n다음 RAW data 는 이 파일 끝에 이어 씁니다.";
    }
    alert(`✅ RAW 수정본으로 바꿨습니다\n${f.name}${msg}`);
  } catch (e) {
    alert(`⚠ ${e.message || e}`);
  }
  renderRawHistory();
});

async function renderRawHistory() {
  const hist = await rawHistList();
  const latest = await pptKv("readonly", (st) => st.get("rawLatest"));
  const tbody = $("#rawTable tbody");
  tbody.textContent = "";
  $("#rawEmpty").hidden = hist.length > 0;
  $("#rawTable").hidden = !hist.length;
  const pg = pageOf("raw", hist);
  renderPager($("#rawTable"), "raw", hist.length, pg.p, pg.pages, renderRawHistory);
  for (const h of pg.items) {
    const isBase = latest && latest.name === h.name && latest.bytes && latest.bytes.length === h.size;
    tbody.append(
      el("tr", {},
        el("td", {}, el("b", { text: h.date || "-" })),
        el("td", { text: fmtDateTime(new Date(h.at)) }),
        el("td", {}, h.edited ? el("span", { class: "badge-edit", text: "담당자 수정본" }) : h.uploaded ? el("span", { class: "badge-edit", text: "올린 파일" }) : null, ` ${h.name}${isBase ? "  ← 다음 RAW 이어 쓰기 기준" : ""}`),
        el("td", {}, (h.edited || h.uploaded) && !h.rows ? "-" : el("b", { class: "count-red", text: `${h.rows || 0}건` })),
        el("td", { class: "hint", text: h.detail || "" }),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: "받기", onclick: async (ev) => {
            const btn = ev.currentTarget;
            const where = await saveBytesFile(h.name, await rawBytesOf(h), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            Celebrate.done(btn);
            await Celebrate.after();
            alert(`✅ RAW data 파일 저장 완료\n\n저장 위치: ${where}`);
          } }),
          el("button", { text: "수정본 올리기", title: "엑셀에서 고친 RAW 파일로 이 줄을 바꿉니다 (다음 RAW 이어 쓰기 기준이면 그 기준도 고친 파일로)", onclick: () => {
            rawTarget = h;
            $("#rawOne").click();
          } }),
          isBase ? null : el("button", { text: "이어 쓸 기준으로", title: "다음 RAW 를 이 파일 끝에 이어 씁니다", onclick: async () => {
            if (!confirm(`다음 RAW data 를 이 파일 끝에 이어 쓸까요?\n${h.name}`)) return;
            const bytes = await rawBytesOf(h);
            if (!bytes) return alert("이 RAW 파일 내용을 찾지 못했습니다");
            await pptKv("readwrite", (st) => st.put({ name: h.name, bytes, savedAt: fmtDateTime(new Date(h.at)) }, "rawLatest"));
            refreshPptRawInfo({ name: h.name, savedAt: fmtDateTime(new Date(h.at)) });
            renderRawHistory();
          } }),
          el("button", { class: "danger", text: "삭제", title: isBase ? "다음 RAW 이어 쓰기 기준 파일은 지울 수 없습니다 (다른 파일을 기준으로 바꾼 뒤 지우세요)" : "이 RAW 파일 기록 지우기", disabled: !!isBase, onclick: async () => {
            if (!confirm(`RAW data 파일 기록을 지울까요?\n${h.name}\n(저장 폴더의 파일은 그대로입니다)`)) return;
            const list = await rawHistList();
            await pptKv("readwrite", (st) => st.delete(rawFileKey(h.id)));
            await pptKv("readwrite", (st) => st.put(list.filter((x) => x.id !== h.id), "rawHistory"));
            renderRawHistory();
          } })
        )
      )
    );
  }
}

// ---------------------------------------------------------------------------
// 일일 보고서 PPT 최종본 (데일리 DB) — 주간 보고서 바탕
// ---------------------------------------------------------------------------
const PPT_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

async function addDailyPptFile(file, { date, kind } = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const details = await PptRead.read(bytes);
  if (!details.length) throw new Error(`${file.name}: 상세 슬라이드를 찾지 못했습니다 (일일 보고서 PPT 가 맞는지 확인해 주세요)`);
  let d = date || DailyPpt.dateFromName(file.name);
  if (!d) {
    d = prompt(`「${file.name}」 의 보고 날짜를 적어 주세요 (예: 2026-10-16)`, DailyPpt.dateKey(new Date())) || "";
    d = d.trim().replace(/[./]/g, "-");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`${file.name}: 날짜를 알 수 없어 건너뜁니다`);
  }
  const e = await DailyPpt.add({ date: d, kind: kind || "full", partial: !!details.partial, name: file.name, bytes, count: details.length });
  // 그날 최종본이 되면 학습도 그 파일로 (PPT·RAW 작성 화면의 학습 기능 사용)
  let learned = "";
  try {
    const fin = await DailyPpt.finalOf(d);
    const L = $("#pptFrame") && $("#pptFrame").contentWindow && $("#pptFrame").contentWindow.PptLearn;
    if (fin && fin.id === e.id && L && L.fromPpt) {
      const r = await L.fromPpt(details);
      learned = ` · 학습: 고친 글 ${r.diffs}건, 확정 예시 ${r.examples}건`;
    }
  } catch {}
  return `${d} ${file.name} (${details.length}건${details.partial ? " · 일부만 있는 PPT" : ""}${learned})`;
}

let dailyPptTarget = null; // 표에서 [수정본 올리기]/[전체 PPT 올리기]를 누른 날짜·종류
async function renderDailyPpts() {
  const days = await DailyPpt.byDate().catch(() => []);
  const costLog = await CostLog.all();
  const pptCost = (d) => costLog[`ppt|${d}`];
  const tbody = $("#pptTable tbody");
  tbody.textContent = "";
  $("#pptEmpty").hidden = days.length > 0;
  $("#pptTable").hidden = !days.length;
  // 합계 줄 (수집 기록 표와 같은 모양, 담당자 요청 2026-11-20): 건수·소요·AI 비용
  if (days.length) {
    const totCount = days.reduce((n, d) => n + ((d.final && d.final.count) || 0), 0);
    const totMs = days.reduce((n, d) => n + ((pptCost(d.date) || {}).ms || 0), 0);
    const totUsd = days.reduce((n, d) => n + ((pptCost(d.date) || {}).usd || 0), 0);
    tbody.append(
      el("tr", { class: "db-total" },
        el("td", {}, el("b", { text: `합계 (${days.length}일)` })),
        el("td", { text: "" }),
        el("td", { text: "" }),
        el("td", {}, el("b", { class: "count-red", text: `${totCount}건` })),
        el("td", {}, el("b", { text: totMs ? fmtDuration(totMs) : "-" })),
        el("td", {}, el("b", { text: totUsd ? `$${totUsd.toFixed(2)}` : "-" })),
        el("td", { class: "hint", text: "소요·AI 비용은 v1.10.105~106 부터 기록" }),
        el("td", { text: "" })
      )
    );
  }
  const dow = (k) => "일월화수목금토"[new Date(`${k}T00:00`).getDay()];
  const pptPg = pageOf("ppt", days);
  renderPager($("#pptTable"), "ppt", days.length, pptPg.p, pptPg.pages, renderDailyPpts);
  for (const day of pptPg.items) {
    const f = day.final;
    tbody.append(
      el("tr", {},
        el("td", { text: `${day.date} (${dow(day.date)})` }),
        el("td", {}, el("b", { text: DailyPpt.KIND_LABEL[f.kind] || f.kind }), f.partial ? el("span", { class: "count-red", text: " · 일부(나눠 쓴 PPT)" }) : null),
        el("td", { text: f.name }),
        el("td", {}, el("b", { class: "count-red", text: `${f.count || 0}건` })),
        el("td", { text: (pptCost(day.date) || {}).ms ? fmtDuration(pptCost(day.date).ms) : "-" }),
        (() => {
          // 바로 전 보고일(더 오래된 쪽) 중 비용 기록이 있는 날과 비교
          const i = days.indexOf(day);
          const prevDay = days.slice(i + 1).find((x) => pptCost(x.date));
          return costTd(pptCost(day.date), prevDay && pptCost(prevDay.date), prevDay ? `전 보고일(${prevDay.date})` : "");
        })(),
        // 보관된 파일마다 ✕ (필요 없는 파일만 지우기) — 담당자 요청 2026-10-23
        el("td", { class: "hint" }, ...day.entries.map((e) =>
          el("span", { class: "kept-file" },
            `${DailyPpt.KIND_LABEL[e.kind]}${e.partial ? "(일부)" : ""} ${fmtDateTime(new Date(e.at))} `,
            el("button", { class: "x-del", text: "✕", title: `이 파일만 지우기: ${e.name}`, onclick: async () => {
              if (!confirm(`데일리 DB 에서 이 PPT 를 지울까요?\n${day.date} · ${DailyPpt.KIND_LABEL[e.kind]}\n${e.name}\n(저장 폴더의 파일은 그대로입니다)`)) return;
              await DailyPpt.remove(e.id);
              renderDailyPpts();
            } })
          ))),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: "받기", onclick: async (ev) => {
            const btn = ev.currentTarget;
            const where = await saveBytesFile(f.name, await DailyPpt.bytesOf(f.id), PPT_MIME);
            Celebrate.done(btn);
            await Celebrate.after();
            alert(`✅ PPT 저장 완료\n\n저장 위치: ${where}`);
          } }),
          el("button", { text: "수정본 올리기", title: "고친 PPT 를 이 날짜의 최종본으로", onclick: () => {
            dailyPptTarget = { date: day.date, kind: "edited" };
            $("#dailyPptOne").click();
          } }),
          el("button", { text: "전체 PPT 올리기", title: "나눠 쓴 날: 합친 전체 PPT 를 이 날짜의 최종본으로", disabled: !f.partial, onclick: () => {
            dailyPptTarget = { date: day.date, kind: "full" };
            $("#dailyPptOne").click();
          } }),
          el("button", { class: "danger", text: "삭제", title: "이 날짜의 PPT 를 모두 지우기", onclick: async () => {
            if (!confirm(`데일리 DB 에서 ${day.date} 의 PPT ${day.entries.length}개를 모두 지울까요?\n(저장 폴더의 파일은 그대로입니다)`)) return;
            for (const e of day.entries) await DailyPpt.remove(e.id);
            renderDailyPpts();
          } })
        )
      )
    );
  }
}

$("#dailyPptUpload").addEventListener("change", async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  const ok = [];
  const bad = [];
  for (const f of files) {
    try {
      ok.push(await addDailyPptFile(f, { kind: "full" }));
    } catch (e) {
      bad.push(e.message || String(e));
    }
  }
  renderDailyPpts();
  alert(`${ok.length ? `✅ 데일리 DB 에 저장했습니다 (${ok.length}개)\n${ok.join("\n")}` : ""}${bad.length ? `\n\n⚠ 저장하지 못한 파일\n${bad.join("\n")}` : ""}`);
});
$("#dailyPptOne").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  ev.target.value = "";
  if (!f || !dailyPptTarget) return;
  try {
    const msg = await addDailyPptFile(f, dailyPptTarget);
    alert(`✅ ${DailyPpt.KIND_LABEL[dailyPptTarget.kind]}으로 저장했습니다\n${msg}`);
  } catch (e) {
    alert(`⚠ ${e.message || e}`);
  }
  dailyPptTarget = null;
  renderDailyPpts();
});

// 안전 우려 게시글 모음 (담당자 요청 2026-11-03): 데일리 DB 의 모든 수집 기록에서 연보라색(안전사고 우려) 글만 보고 날짜별로
// 같은 글이 여러 기록(합본 등)에 있으면 처음 보고한 날짜에 한 번만, 내용은 가장 나중에 고친 것
async function safetyByDay() {
  const list = (await dbList()).filter((e) => e.range && (e.rows || []).length).sort((a, b) => a.finishedAt - b.finishedAt);
  const byUrl = new Map();
  const days = new Map(); // 수집한 날은 안전 우려 글이 0건이어도 넣는다 (전일 대비 증감 계산용)
  for (const e of list) {
    const day = new Date(e.range.end);
    const dayKey = `${day.getFullYear()}-${pad2(day.getMonth() + 1)}-${pad2(day.getDate())}`;
    if (!days.has(dayKey)) days.set(dayKey, { dayKey, end: e.range.end, rows: [] });
    for (const r of deserializeRows(e.rows)) {
      const k = urlKey(r.url);
      const prev = byUrl.get(k);
      byUrl.set(k, { row: r, dayKey: prev ? prev.dayKey : dayKey, end: prev ? prev.end : e.range.end });
    }
  }
  for (const { row, dayKey } of byUrl.values()) {
    if (isSafetyRow(row)) days.get(dayKey).rows.push(row);
  }
  // 1인용(나눠 쓰기)으로 수집한 날: 내 몫만 데일리 DB 에 있으므로, 그날 전체 데이터에서 안전 우려 글을 더 찾는다 (담당자 요청 2026-11-05)
  //  - 그날 PPT 작성 때 첨부한 전체(통합) 엑셀이 보관돼 있으면 그것 (fullDaily, v1.10.52 부터 보관)
  //  - 없으면(그 전 날짜) 최종 RAW data 엑셀에서 그날 몫의 행 (같은 글이 데일리 DB 에 있으면 그 날짜, 없으면 게시일 다음 보고일)
  //  - 전체 수집한 날은 지금처럼 연보라색으로 표시된 글만
  try {
    await addSoloSafety(days, byUrl, list);
  } catch (e) {
    console.warn("안전 우려: 전체 데이터 반영 실패", e);
  }
  for (const d of days.values()) d.rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.ts || 0) - (b.ts || 0));
  return [...days.values()].sort((a, b) => (a.dayKey < b.dayKey ? 1 : -1));
}

let rawRowsCache = null;
async function rawRowsFrom(minSerial) {
  const raw = await pptKv("readonly", (st) => st.get("rawLatest"));
  if (!raw || !raw.bytes || typeof Raw === "undefined") return [];
  const sig = `${raw.name}:${raw.bytes.length}:${minSerial}`;
  if (rawRowsCache && rawRowsCache.sig === sig) return rawRowsCache.rows;
  const rows = await Raw.readRows(raw.bytes, minSerial);
  rawRowsCache = { sig, rows };
  return rows;
}
async function addSoloSafety(days, byUrl, entries) {
  const keys = [...days.keys()].sort();
  if (!keys.length) return;
  const keyOfSerial = (n) => {
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  };
  const serialOfKey = (k) => Raw.toSerial(...k.split("-").map(Number));
  const toRow = (r, serial) => ({ community: r.cafe, car: r.car, date: serial ? new Date(Date.UTC(1899, 11, 30) + serial * 86400000 + new Date().getTimezoneOffset() * 60000) : null, category: r.kind || "품질", url: r.url, summary: r.main, title: "", highlight: false, report: false, fromFull: true });
  const full = new Map(keys.map((k) => [k, []]));
  const fullDaily = (await pptKv("readonly", (st) => st.get("fullDaily"))) || {};
  for (const k of keys) {
    if (!fullDaily[k]) continue;
    for (const r of fullDaily[k].rows || []) full.get(k).push(toRow(r, Raw.dateSerial(r.date)));
  }
  // 보고 날짜별 RAW 파일이 있으면: 그날 파일 − 바로 앞 날짜 파일 = 그날 보고된 행 (정확)
  const recent = (await pptKv("readonly", (st) => st.get("rawRecent"))) || {};
  const rdates = Object.keys(recent).sort();
  const exact = new Set(Object.keys(fullDaily));
  for (const k of keys) {
    if (exact.has(k) || !recent[k]) continue;
    const prev = rdates.filter((x) => x < k).pop();
    const before = prev ? new Set(recent[prev].map((r) => urlKey(r.url))) : null;
    const prevDay = keys.filter((x) => x < k).pop();
    for (const r of recent[k]) {
      if (before ? before.has(urlKey(r.url)) : prevDay ? keyOfSerial(r.serial) < prevDay : false) continue;
      full.get(k).push(toRow(r, r.serial));
    }
    exact.add(k);
  }
  // 그것도 없는 날: 최종 RAW data 에서 (같은 글이 데일리 DB 에 있으면 그 날짜, 없으면 게시일 다음 보고일)
  const rawRows = await rawRowsFrom(serialOfKey(keys[0]) - 4);
  for (const r of rawRows) {
    const known = byUrl.get(urlKey(r.url));
    let k = known ? known.dayKey : keys.find((x) => x > keyOfSerial(r.serial)); // 게시일 다음 보고일
    if (!k || exact.has(k) || !full.has(k)) continue;
    full.get(k).push(toRow(r, r.serial));
  }
  for (const k of keys) {
    const day = days.get(k);
    const dbUrls = new Set([...byUrl.values()].filter((x) => x.dayKey === k).map((x) => urlKey(x.row.url)));
    const extras = full.get(k).filter((r) => r.url && !dbUrls.has(urlKey(r.url)));
    const solo = entries.some((e) => e.solo && new Date(e.range.end).toDateString() === new Date(`${k}T00:00`).toDateString()) || extras.length >= 2;
    if (!solo) continue;
    day.solo = true;
    const have = new Set(day.rows.map((r) => urlKey(r.url)));
    for (const r of extras) {
      const kk = urlKey(r.url);
      if (have.has(kk) || !isSafetyRow(r)) continue;
      have.add(kk);
      day.rows.push(r);
    }
  }
}
const safetyFileName = (d) => `${d.dayKey.slice(2).replace(/-/g, "")}_안전 우려 이슈 관련.xlsx`;
async function saveSafetyDay(d) {
  return saveSafetyFile(safetyFileName(d), ReportXlsx.build(d.rows));
}
async function renderSafety() {
  const days = await safetyByDay().catch(() => []);
  saveWebSafety(days);
  const tbody = $("#safetyTable tbody");
  tbody.textContent = "";
  const total = days.reduce((n, d) => n + d.rows.length, 0);
  $("#safetyEmpty").hidden = total > 0;
  $("#safetyTable").hidden = !total;
  $("#safetyAll").disabled = !total;
  $("#safetyInfo").textContent = total ? `${days[days.length - 1].dayKey} ~ ${days[0].dayKey} · ${days.length}일 · 하루 평균 ${(total / days.length).toFixed(1)}건` : "";
  // 상단 굵은 총 건수 (담당자 요청 2026-11-03)
  $("#safetyTotal").hidden = !total;
  $("#safetyTotal").textContent = `총 ${total}건`;
  const dow = (k) => "일월화수목금토"[new Date(`${k}T00:00`).getDay()];
  // 전일(바로 앞 보고일) 대비 증감: ▲ 빨강 / ▼ 파랑 / – 같음 (담당자 요청 2026-11-03)
  const diffCell = (i) => {
    const prev = days[i + 1];
    if (!prev) return el("td", { class: "hint", text: "-" });
    const d = days[i].rows.length - prev.rows.length;
    return el("td", { title: `전일(${prev.dayKey}) ${prev.rows.length}건 대비` }, d === 0 ? el("span", { class: "cost-same", text: "– 0" }) : el("span", { class: d > 0 ? "cost-up" : "cost-down", text: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}건` }));
  };
  const sfPg = pageOf("safety", days);
  renderPager($("#safetyTable"), "safety", days.length, sfPg.p, sfPg.pages, renderSafety);
  sfPg.items.forEach((d, j) => {
    const i = sfPg.from + j; // 전일 대비는 전체 목록 기준
    tbody.append(
      el("tr", {},
        el("td", {}, `${d.dayKey}(${dow(d.dayKey)})`, d.solo ? el("div", { class: "hint", text: "1인용 · 전체 데이터 기준", title: "1인용으로 수집한 날: 그날 전체(통합) 엑셀 또는 최종 RAW data 에서 안전 우려 글을 찾아 함께 넣었습니다" }) : null),
        el("td", {}, el("b", { class: d.rows.length ? "count-red" : "", text: `${d.rows.length}건` })),
        diffCell(i),
        el("td", { class: "hint note", text: d.rows.map((r) => `${r.car} ${r.summary}`).join(" · ") }),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: "엑셀 받기", onclick: async (ev) => {
            const btn = ev.currentTarget;
            const where = await saveSafetyDay(d);
            Celebrate.done(btn);
            await Celebrate.after();
            alert(`✅ 안전 우려 게시글 엑셀 저장 완료 (${d.rows.length}건)\n\n저장 위치: ${where}`);
          }, disabled: !d.rows.length })
        )
      )
    );
  });
}
// 누적 엑셀: 모든 날짜의 안전 우려 글을 날짜 순(오래된 날 → 최근)으로 한 파일에 (담당자 요청 2026-11-03)
// 파일 이름: 마지막 보고 날짜_안전 우려 이슈 관련.xlsx (예: 261103_안전 우려 이슈 관련.xlsx)
$("#safetyAll").addEventListener("click", async (ev) => {
  const btn = ev.currentTarget;
  const all = (await safetyByDay()).slice().reverse(); // 오래된 날 → 최근 (0건인 날 포함: 증감용)
  const days = all.filter((d) => d.rows.length);
  if (!days.length) return;
  const rows = days.flatMap((d) => d.rows);
  const last = days[days.length - 1];
  const name = `${last.dayKey.slice(2).replace(/-/g, "")}_안전 우려 이슈 관련.xlsx`;
  // 두 번째 시트 '일별 건수': 화면과 같은 총 건수·기간·하루 평균, 날짜별 건수·전일 대비 증감 (Sheet1 양식은 일일 보고 엑셀 그대로)
  const dow = (k) => "일월화수목금토"[new Date(`${k}T00:00`).getDay()];
  const avg = (rows.length / all.length).toFixed(1);
  const daily = [
    [{ v: "안전 우려 이슈 관련 일별 건수", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }],
    [{ v: `총 ${rows.length}건 · ${all[0].dayKey} ~ ${all[all.length - 1].dayKey} · ${all.length}일 · 하루 평균 ${avg}건`, s: "text" }],
    [],
    ["보고 날짜", "요일", "건수", "전일 대비", "게시글"].map((v) => ({ v, s: "header" })),
    ...all.map((d, i) => {
      const prev = all[i - 1];
      const diff = prev ? d.rows.length - prev.rows.length : null;
      return [
        { v: d.dayKey },
        { v: dow(d.dayKey) },
        { v: d.rows.length },
        { v: diff === null ? "-" : diff === 0 ? "– 0" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}` },
        { v: d.rows.map((r) => `${r.car} ${r.summary}`).join(" · "), s: "text" },
      ];
    }),
    [{ v: "합계", s: "header" }, { v: "", s: "header" }, { v: rows.length, s: "header" }, { v: `하루 평균 ${avg}`, s: "header" }, { v: "", s: "header" }],
  ];
  const bytes = ReportXlsx.build(rows, { extraSheets: [{ name: "일별 건수", cols: [14, 7, 8, 12, 110], merges: ["A1:E1", "A2:E2"], rows: daily }] });
  const where = await saveSafetyFile(name, bytes);
  Celebrate.done(btn);
  await Celebrate.after();
  alert(`✅ 안전 우려 이슈 관련 누적 엑셀 저장 완료\n${days[0].dayKey} ~ ${last.dayKey} · ${days.length}일 · ${rows.length}건 (날짜 순)\n\n저장 위치: ${where}`);
});

// 일일동향 엑셀 리스트 (③ 탭에서 만든 파일, 영구 보관) — 데일리 DB 에서도 보고 받기
async function renderDtHistory() {
  const hist = ((await pptKv("readonly", (st) => st.get("dtHistory"))) || []).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
  const tbody = $("#dtTable tbody");
  tbody.textContent = "";
  $("#dtEmpty").hidden = hist.length > 0;
  $("#dtTable").hidden = !hist.length;
  const pg = pageOf("dtrend", hist);
  renderPager($("#dtTable"), "dtrend", hist.length, pg.p, pg.pages, renderDtHistory);
  for (const h of pg.items) {
    tbody.append(
      el("tr", {},
        el("td", {}, el("b", { text: h.date || "-" })),
        el("td", {}, h.attached ? el("span", { class: "badge-edit", text: "첨부(작성된 파일)" }) : h.uploaded ? el("span", { class: "badge-edit", text: "넣은 기준 파일" }) : null, ` ${h.name}`),
        el("td", {}, h.attached ? (h.rows ? `누적 ${h.rows.toLocaleString()}건` : "-") : h.uploaded ? "-" : el("b", { class: "count-red", text: `${h.added || 0}건` })),
        el("td", { text: fmtDateTime(new Date(h.at)) }),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: "받기", onclick: async (ev) => {
            const btn = ev.currentTarget;
            const bytes = await pptKv("readonly", (st) => st.get(`dtFile:${h.id}`));
            if (!bytes) return alert("파일 내용을 찾지 못했습니다");
            const where = await saveBytesFile(h.name, bytes, XLSX_MIME, true);
            Celebrate.done(btn);
            await Celebrate.after();
            alert(`✅ 일일동향 엑셀 저장 완료\n\n저장 위치: ${where}`);
          } }),
          el("button", { class: "danger", text: "삭제", onclick: async () => {
            if (!confirm(`일일동향 엑셀 기록을 지울까요?\n${h.name}\n(저장 폴더의 파일은 그대로입니다)`)) return;
            const all = (await pptKv("readonly", (st) => st.get("dtHistory"))) || [];
            await pptKv("readwrite", (st) => st.delete(`dtFile:${h.id}`));
            await pptKv("readwrite", (st) => st.put(all.filter((x) => x.id !== h.id), "dtHistory"));
            chrome.storage.local.set({ dtUpdatedAt: Date.now() }).catch(() => {});
            renderDtHistory();
          } })
        )
      )
    );
  }
}

// 월간 실적 보고 보관함 (담당자 요청 2026-11-13): ⑤ 탭에서 만든 보고서 + 시스템 전에 만든 지난 보고서
const PPTX_MIME_MO = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
async function moHistory() {
  return ((await pptKv("readonly", (st) => st.get("moHistory"))) || []).sort((a, b) => (b.ym || "").localeCompare(a.ym || "") || b.at - a.at);
}
let tbody_mo_total = null;
async function renderMoHistory() {
  markMonthlyDue();
  const hist = await moHistory();
  const costLog = await CostLog.all();
  const moCost = (ym) => costLog[`monthly|${ym}`];
  if (hist.length) {
    const totMs = hist.reduce((n, h) => n + ((moCost(h.ym) || {}).ms || 0), 0);
    const totUsd = hist.reduce((n, h) => n + ((moCost(h.ym) || {}).usd || 0), 0);
    tbody_mo_total = el("tr", { class: "db-total" },
      el("td", {}, el("b", { text: `합계 (${hist.length}개월)` })),
      el("td", { text: "" }),
      el("td", { class: "hint", text: "소요·AI 비용은 v1.10.105~106 부터 기록" }),
      el("td", { text: "" }),
      el("td", {}, el("b", { text: totMs ? fmtDuration(totMs) : "-" })),
      el("td", {}, el("b", { text: totUsd ? `$${totUsd.toFixed(2)}` : "-" })),
      el("td", { text: "" })
    );
  } else tbody_mo_total = null;
  const tbody = $("#moTable tbody");
  tbody.textContent = "";
  $("#moEmpty").hidden = hist.length > 0;
  $("#moTable").hidden = !hist.length;
  if (tbody_mo_total) tbody.append(tbody_mo_total);
  const pg = pageOf("monthly", hist);
  renderPager($("#moTable"), "monthly", hist.length, pg.p, pg.pages, renderMoHistory);
  for (const h of pg.items) {
    const [y, m] = String(h.ym || "-").split("-");
    tbody.append(
      el("tr", {},
        el("td", {}, el("b", { text: h.ym ? `${y}년 ${+m}월` : "-" })),
        el("td", { text: h.date || "-" }),
        el("td", {}, h.uploaded ? el("span", { class: "badge-edit", text: "넣은 지난 보고서" }) : null, ` ${h.name}`),
        el("td", { text: fmtDateTime(new Date(h.at)) }),
        el("td", { text: (moCost(h.ym) || {}).ms ? fmtDuration(moCost(h.ym).ms) : "-" }),
        (() => {
          const i = hist.indexOf(h);
          const prev = hist.slice(i + 1).find((x) => moCost(x.ym));
          return costTd(moCost(h.ym), prev && moCost(prev.ym), prev ? `전월(${prev.ym})` : "");
        })(),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: "받기", onclick: async (ev) => {
            const btn = ev.currentTarget;
            const bytes = await pptKv("readonly", (st) => st.get(`moFile:${h.id}`));
            if (!bytes) return alert("파일 내용을 찾지 못했습니다");
            const where = await saveBytesFile(h.name, bytes, PPTX_MIME_MO, true);
            Celebrate.done(btn);
            await Celebrate.after();
            alert(`✅ 월간 실적 보고 저장 완료\n\n저장 위치: ${where}`);
          } }),
          el("button", { class: "danger", text: "삭제", onclick: async () => {
            if (!confirm(`월간 실적 보고 기록을 지울까요?\n${h.name}\n(저장 폴더의 파일은 그대로입니다)`)) return;
            const all = (await pptKv("readonly", (st) => st.get("moHistory"))) || [];
            await pptKv("readwrite", (st) => st.delete(`moFile:${h.id}`));
            await pptKv("readwrite", (st) => st.put(all.filter((x) => x.id !== h.id), "moHistory"));
            renderMoHistory();
          } })
        )
      )
    );
  }
}
// 지난 보고서 올리기: 보고 월은 PPT 제목의 ‘YY.M월, 보고일은 파일 이름 앞 날짜 (없으면 제목 기간 끝 날짜)
async function uploadMonthlyReports(files) {
  const ok = [];
  const bad = [];
  for (const f of files) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const info = await MonthlyPptx.read(bytes);
      if (!info.year || !info.month) throw new Error("제목에서 ‘YY.M월 을 찾지 못했습니다");
      const pm = String(info.period || "").match(/(\d{2})\.(\d{1,2})\/(\d{1,2})\s*$/);
      const date = DailyPpt.dateFromName(f.name) || (pm ? `20${pm[1]}-${pm[2].padStart(2, "0")}-${pm[3].padStart(2, "0")}` : "");
      const ym = `${info.year}-${String(info.month).padStart(2, "0")}`;
      const meta = { id: `mo-${Date.now()}-${ok.length}`, at: Date.now(), ym, date, name: f.name, uploaded: true, overview1: info.overview1, overview2: info.overview2 };
      const list = await moHistory();
      for (const x of list.filter((x) => x.ym === ym)) await pptKv("readwrite", (st) => st.delete(`moFile:${x.id}`));
      await pptKv("readwrite", (st) => st.put(bytes, `moFile:${meta.id}`));
      await pptKv("readwrite", (st) => st.put([meta, ...list.filter((x) => x.ym !== ym)], "moHistory"));
      ok.push(`${info.year}년 ${info.month}월`);
    } catch (e) {
      bad.push(`${f.name}: ${e.message || e}`);
    }
  }
  renderMoHistory();
  const f = $("#monthlyFrame");
  if (f.getAttribute("src")) f.contentWindow.location.reload(); // 월간 탭도 새 목록으로
  alert(`${ok.length ? `✅ 지난 월간 실적 보고 ${ok.length}개를 넣었습니다 (${ok.join(", ")})` : ""}${bad.length ? `\n⚠ ${bad.join("\n⚠ ")}` : ""}`.trim());
}

// 섹션별 AI 비용 칸: 금액 + 바로 전 기록 대비 ▲▼ (수집 비용 칸과 같은 모양, 담당자 요청 2026-11-20)
function costTd(cur, prev, prevLabel, bold = false) {
  if (!cur || !cur.usd) return el("td", { text: "-" });
  const cents = (v) => Math.round(v * 100);
  const d = prev && prev.usd ? cents(cur.usd) - cents(prev.usd) : null;
  const tip = `${prev ? `${prevLabel} $${prev.usd.toFixed(2)} 대비` : ""}${cur.calls ? `${prev ? " · " : ""}AI 호출 ${cur.calls}회` : ""}`;
  const mark =
    d == null ? null : d === 0 ? el("span", { class: "cost-same", title: tip, text: " – $0.00" }) : el("span", { class: d > 0 ? "cost-up" : "cost-down", title: tip, text: ` ${d > 0 ? "▲" : "▼"} $${(Math.abs(d) / 100).toFixed(2)}` });
  const amount = `$${cur.usd.toFixed(2)}`;
  return el("td", { title: tip }, bold ? el("b", { text: amount }) : amount, mark);
}
// 월간 실적 보고 기간: 지난 보고일 다음 날 ~ 이번 보고일 (25일, 주말·휴일이면 전 근무일, 특정일 기준 요청이면 그 날)
async function monthlyPeriod(y, m) {
  const ymOf = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}`;
  const endOf = async (yy, mm) => {
    const ov = await pptKv("readonly", (st) => st.get(`moDateOverride:${ymOf(yy, mm)}`)).catch(() => null);
    return ov && /^\d{4}-\d{2}-\d{2}$/.test(ov) ? new Date(`${ov}T00:00`) : monthlyReportDay(yy, mm, state.settings);
  };
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const prevEnd = await endOf(py, pm);
  const end = await endOf(y, m);
  const start = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() + 1);
  return { ym: ymOf(y, m), start: ymdKey(start), end: ymdKey(end) };
}
// 기간별 섹션 비용 모으기 (수집 = 데일리 DB 수집 기록 끝난 날짜, PPT = 보고 날짜, 월간 = 보고 월)
async function costsByPeriod(p, runs, log) {
  const inP = (k) => k >= p.start && k <= p.end;
  const acc = () => ({ usd: 0, calls: 0 });
  const col = acc();
  for (const e of runs) if (e.costUsd && inP(ymdKey(new Date(e.finishedAt)))) { col.usd += e.costUsd; col.calls++; }
  const ppt = acc();
  const mo = acc();
  for (const e of Object.values(log)) {
    if (e.section === "ppt" && inP(e.key)) { ppt.usd += e.usd; ppt.calls += e.calls; }
    if (e.section === "monthly" && e.key === p.ym) { mo.usd += e.usd; mo.calls += e.calls; }
  }
  return { col, ppt, mo, total: { usd: col.usd + ppt.usd + mo.usd, calls: 0 } };
}
// 데일리 DB 맨 위: 섹션별 AI 비용 (이번 실적 기간 · 누적)
async function renderCostSummary() {
  const box = $("#costSummary");
  if (!box || !state.settings) return;
  const log = await CostLog.all();
  const runs = await dbList();
  const now = new Date();
  let cur = await monthlyPeriod(now.getFullYear(), now.getMonth() + 1);
  if (ymdKey(now) > cur.end) cur = await monthlyPeriod(...(now.getMonth() === 11 ? [now.getFullYear() + 1, 1] : [now.getFullYear(), now.getMonth() + 2]));
  const c = await costsByPeriod(cur, runs, log);
  const sum = (arr, f) => arr.reduce((n, x) => n + (f(x) || 0), 0);
  const entries = Object.values(log);
  const all = { col: sum(runs, (e) => e.costUsd), ppt: sum(entries.filter((e) => e.section === "ppt"), (e) => e.usd), mo: sum(entries.filter((e) => e.section === "monthly"), (e) => e.usd) };
  const $f = (v) => `$${v.toFixed(2)}`;
  const won = (v) => `약 ${Math.round(v * 1400).toLocaleString("ko-KR")}원`;
  const allT = all.col + all.ppt + all.mo;
  box.textContent = "";
  box.append(
    el("div", { class: "cs-title", text: "💰 섹션별 AI 비용" }),
    el("table", { class: "cs-table" },
      el("thead", {}, el("tr", {}, el("th", { text: "" }), el("th", { text: "① 수집" }), el("th", { text: "② PPT·RAW 작성" }), el("th", { text: "⑤ 월간 실적 보고" }), el("th", { text: "합계" }))),
      el("tbody", {},
        el("tr", {}, el("td", { text: `이번 실적 기간 (${cur.ym.replace("-", "년 ")}월 · ${cur.start} ~ ${cur.end})` }), el("td", { text: $f(c.col.usd) }), el("td", { text: $f(c.ppt.usd) }), el("td", { text: $f(c.mo.usd) }), el("td", {}, el("b", { text: `${$f(c.total.usd)} (${won(c.total.usd)})` }))),
        el("tr", {}, el("td", { text: "누적" }), el("td", { text: $f(all.col) }), el("td", { text: $f(all.ppt) }), el("td", { text: $f(all.mo) }), el("td", {}, el("b", { text: `${$f(allT)} (${won(allT)})` })))
      )
    ),
    el("div", { class: "hint", text: "③ 일일동향 엑셀 · ④ 주간 보고서는 AI 를 쓰지 않아 비용이 없습니다. PPT·월간 보고 비용은 v1.10.105 부터 쌓입니다 (그 전 비용은 기록이 없음). 달마다 정리는 아래 '월간 AI 비용' 섹션." })
  );
  box.hidden = false;
}
// 월간 AI 비용 섹션: 월간 실적 보고 기간마다 (담당자 요청 2026-11-20)
async function renderMonthlyCost() {
  const tbody = $("#moCostTable tbody");
  if (!tbody || !state.settings) return;
  const log = await CostLog.all();
  const runs = await dbList();
  // 비용 기록이 있는 가장 이른 날부터 이번(또는 다음) 보고 월까지
  const keys = [...runs.filter((e) => e.costUsd).map((e) => ymdKey(new Date(e.finishedAt))), ...Object.values(log).filter((e) => e.section === "ppt").map((e) => e.key), ...Object.values(log).filter((e) => e.section === "monthly").map((e) => `${e.key}-01`)].sort();
  tbody.textContent = "";
  $("#moCostEmpty").hidden = keys.length > 0;
  $("#moCostTable").hidden = !keys.length;
  if (!keys.length) return;
  const now = new Date();
  let [y, m] = [now.getFullYear(), now.getMonth() + 1];
  if (ymdKey(now) > (await monthlyPeriod(y, m)).end) [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  const rows = [];
  for (let i = 0; i < 36; i++) {
    const p = await monthlyPeriod(y, m);
    if (p.end < keys[0]) break;
    rows.push({ p, c: await costsByPeriod(p, runs, log) });
    [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
  }
  rows.forEach((r, i) => {
    const prev = rows[i + 1];
    const lbl = prev ? `전월(${prev.p.ym})` : "";
    const [yy, mm] = r.p.ym.split("-");
    tbody.append(
      el("tr", {},
        el("td", {}, el("b", { text: `${yy}년 ${+mm}월` })),
        el("td", { text: `${r.p.start} ~ ${r.p.end}` }),
        costTd(r.c.col, prev && prev.c.col, lbl),
        costTd(r.c.ppt, prev && prev.c.ppt, lbl),
        costTd(r.c.mo, prev && prev.c.mo, lbl),
        costTd(r.c.total, prev && prev.c.total, lbl, true)
      )
    );
  });
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && ch.aiCostUpdatedAt && !$("#tab-db").hidden) {
    renderCostSummary();
    renderMonthlyCost();
    renderDailyPpts();
    renderMoHistory();
  }
});

// 주간 보고서 보관함 (담당자 요청 2026-11-20: 데일리 DB 에 주간 보고서 섹션이 없음) — ④ 주간 보고서 탭의 보관함과 같은 목록
async function renderWeeklyDb() {
  const hist = ((await pptKv("readonly", (st) => st.get("weeklyHistory"))) || []).slice().sort((a, b) => (b.end || "").localeCompare(a.end || "") || b.at - a.at);
  const tbody = $("#wkTable tbody");
  tbody.textContent = "";
  $("#wkEmpty").hidden = hist.length > 0;
  $("#wkTable").hidden = !hist.length;
  const pg = pageOf("weekly", hist);
  renderPager($("#wkTable"), "weekly", hist.length, pg.p, pg.pages, renderWeeklyDb);
  const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const save = async (btn, name, bytes) => {
    if (!bytes) return alert("파일 내용을 찾지 못했습니다");
    const where = await saveBytesFile(name, bytes, PPTX, true);
    Celebrate.done(btn);
    await Celebrate.after();
    alert(`✅ 주간 보고서 저장 완료\n\n저장 위치: ${where}`);
  };
  for (const h of pg.items) {
    const f = h.final || null;
    tbody.append(
      el("tr", {},
        el("td", {}, el("b", { text: `${h.start} ~ ${h.end}` })),
        el("td", {}, f ? el("span", { class: "badge-edit", text: "담당자 수정본" }) : h.uploaded ? el("span", { class: "badge-edit", text: "올린 파일" }) : "시스템 작성본"),
        el("td", { text: f ? f.name : h.name }),
        el("td", {}, el("b", { class: "count-red", text: `${f ? f.count : h.count}건` })),
        el("td", { text: fmtDateTime(new Date(f ? f.at : h.at)) }),
        el("td", { class: "actions" },
          el("button", { class: "btn-get", text: f ? "최종본 받기" : "받기", onclick: (ev) => save(ev.currentTarget, f ? f.name : h.name, f ? f.bytes : h.bytes) }),
          f && !h.uploaded ? el("button", { class: "btn-sys", text: "시스템본 받기", onclick: (ev) => save(ev.currentTarget, h.name, h.bytes) }) : null,
          el("button", { class: "danger", text: "삭제", onclick: async () => {
            if (!confirm(`주간 보고서 기록을 지울까요?\n${h.start} ~ ${h.end} ${f ? f.name : h.name}\n(저장 폴더의 파일은 그대로입니다)`)) return;
            const all = (await pptKv("readonly", (st) => st.get("weeklyHistory"))) || [];
            await pptKv("readwrite", (st) => st.put(all.filter((x) => x.at !== h.at), "weeklyHistory"));
            chrome.storage.local.set({ weeklyUpdatedAt: Date.now() }).catch(() => {});
            renderWeeklyDb();
          } })
        )
      )
    );
  }
}
// 지난 주간 보고서 PPT 올리기 (담당자 요청 2026-11-20: 다른 섹션처럼 데일리 DB 에서 바로 올리기)
// 파일 이름 날짜(없으면 물어봄)로 그 주(월~마지막 근무일)를 정하고, 그 주 기록의 최종본(담당자 수정본)으로 넣는다 (주간 탭 [주간 보고서 올리기]와 같은 방식)
async function weeklyRowsInDb(bytes) {
  try {
    const files = await Zip.read(bytes);
    let n = 0;
    for (const [name, data] of files) {
      if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
      const x = Zip.text(data);
      n += (x.match(/<a:tr[ >][\s\S]*?<\/a:tr>/g) || []).filter((tr) => /<a:t>\s*온라인\s*<\/a:t>/.test(tr)).length;
    }
    return n;
  } catch {
    return 0;
  }
}
$("#wkDbUpload").addEventListener("change", async (ev) => {
  const files = [...ev.target.files];
  ev.target.value = "";
  const ok = [];
  const bad = [];
  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const count = await weeklyRowsInDb(bytes);
      if (!count) throw new Error("주간 보고서 표(구분 '온라인' 줄)를 찾지 못했습니다");
      let d = DailyPpt.dateFromName(file.name);
      if (!d) {
        d = (prompt(`「${file.name}」 은 어느 주의 보고서인가요? 그 주의 아무 날짜나 적어 주세요 (예: 2026-10-23)`, ymdKey(new Date())) || "").trim().replace(/[./]/g, "-");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("날짜를 알 수 없어 건너뜁니다");
      }
      const base = new Date(`${d}T00:00`);
      const end = weeklyReportDay(base, state.settings);
      const mon = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7));
      const start = ymdKey(mon);
      const endKey = ymdKey(end);
      const hist = (await pptKv("readonly", (st) => st.get("weeklyHistory"))) || [];
      let h = hist.find((x) => x.start === start && x.end === endKey);
      if (!h) {
        h = { at: Date.now(), start, end: endKey, name: file.name, bytes, count, where: "", uploaded: true };
        hist.unshift(h);
      }
      h.final = { name: file.name, bytes, at: Date.now(), count };
      await pptKv("readwrite", (st) => st.put(hist, "weeklyHistory"));
      ok.push(`${start} ~ ${endKey} (${count}건)`);
    } catch (e) {
      bad.push(`${file.name}: ${e.message || e}`);
    }
  }
  chrome.storage.local.set({ weeklyUpdatedAt: Date.now() }).catch(() => {});
  renderWeeklyDb();
  alert(`${ok.length ? `✅ 주간 보고서 ${ok.length}개를 그 주의 최종본으로 넣었습니다\n- ${ok.join("\n- ")}` : ""}${bad.length ? `\n⚠ ${bad.join("\n⚠ ")}` : ""}`.trim());
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && ch.weeklyUpdatedAt && !$("#tab-db").hidden) renderWeeklyDb();
});

async function renderDb() {
  renderCostSummary();
  renderMonthlyCost();
  renderWeeklyDb();
  renderMoHistory();
  renderDtHistory();
  renderRawHistory();
  renderDailyPpts();
  renderSafety();
  await renderDbOnly();
}
// 수집 기록 표만 다시 그리기 (페이지 넘길 때)
async function renderDbOnly() {
  const list = await dbList();
  const tbody = $("#dbTable tbody");
  tbody.textContent = "";
  $("#dbEmpty").hidden = list.length > 0;
  $("#dbTable").hidden = !list.length;

  // ---- 합계 줄 (머리글 바로 아래): AI 비용 합계, 건수 합계 (합본에 들어간 기록은 합본 수량으로 한 번만) ----
  // 기록 X 의 글 대부분(80% 이상)이 그 뒤에 만든 합본 기록에 들어 있으면 X 는 그 합본에 포함된 것으로 보고 따로 세지 않는다
  const keysOf = new Map(list.map((e) => [e.id, new Set((e.rows || []).map((r) => urlKey(r.url)))]));
  const absorbed = new Set();
  for (const x of list) {
    const xs = keysOf.get(x.id);
    if (!xs.size) continue;
    for (const y of list) {
      if (y === x || !y.base || y.finishedAt <= x.finishedAt) continue;
      const ys = keysOf.get(y.id);
      let hit = 0;
      for (const k of xs) if (ys.has(k)) hit++;
      if (hit / xs.size >= 0.8) {
        absorbed.add(x.id);
        break;
      }
    }
  }
  const counted = list.filter((e) => !absorbed.has(e.id));
  const totalCount = counted.reduce((n, e) => n + (e.count || 0), 0);
  const totalReport = counted.reduce((n, e) => n + (e.rows || []).filter((r) => r.report).length, 0);
  const totalCost = list.reduce((n, e) => n + (e.costUsd || 0), 0);
  const totalTime = list.reduce((n, e) => n + Math.max(0, (e.finishedAt || 0) - (e.startedAt || 0)), 0);
  const starts = list.map((e) => e.range && e.range.start).filter(Boolean);
  const ends = list.map((e) => e.range && e.range.end).filter(Boolean);
  tbody.append(
    el("tr", { class: "db-total" },
      el("td", {}, el("b", { text: `합계 (${list.length}회)` })),
      el("td", { text: starts.length ? `${fmtDateTime(new Date(Math.min(...starts)))} ~ ${fmtDateTime(new Date(Math.max(...ends)))}` : "" }),
      el("td", {}, el("b", { class: "count-red", text: `${totalCount}건` })),
      el("td", { text: `${totalReport}건` }),
      el("td", { text: fmtDuration(totalTime) }),
      el("td", {}, el("b", { text: `$${totalCost.toFixed(2)}` })),
      el("td", { class: "hint note", text: absorbed.size ? `합본에 들어간 기록 ${absorbed.size}개는 건수에서 합본 수량으로 한 번만 셈` : "" }),
      el("td", {})
    )
  );

  // AI 비용 전일(바로 앞 기록) 대비: 늘면 빨간 ▲, 줄면 파란 ▼
  const byTime = [...list].sort((a, b) => a.finishedAt - b.finishedAt);
  const prevOf = new Map(byTime.map((e, i) => [e.id, i > 0 ? byTime[i - 1] : null]));
  const costCell = (e) => {
    if (!e.costUsd) return el("td", { text: "-" });
    const prev = prevOf.get(e.id);
    // 화면에 보이는 금액(센트 단위)끼리 비교 — $1.21 → $1.20 처럼 1센트 차이도 표시, 같으면 '–'
    const cents = (v) => Math.round(v * 100);
    const d = prev && prev.costUsd ? cents(e.costUsd) - cents(prev.costUsd) : null;
    const tip = prev ? `전일(${fmtDateTime(new Date(prev.finishedAt))}) $${(prev.costUsd || 0).toFixed(2)} 대비` : "";
    const mark =
      d == null
        ? null
        : d === 0
          ? el("span", { class: "cost-same", title: tip, text: " – $0.00" })
          : el("span", { class: d > 0 ? "cost-up" : "cost-down", title: tip, text: ` ${d > 0 ? "▲" : "▼"} $${(Math.abs(d) / 100).toFixed(2)}` });
    return el("td", {}, `$${e.costUsd.toFixed(2)}`, mark);
  };

  const dbPg = pageOf("db", list);
  renderPager($("#dbTable"), "db", list.length, dbPg.p, dbPg.pages, renderDbOnly);
  for (const e of dbPg.items) {
    const rows = deserializeRows(e.rows);
    tbody.append(
      el(
        "tr",
        {},
        el("td", { text: fmtDateTime(new Date(e.finishedAt)) }),
        el("td", { text: `${fmtDateTime(new Date(e.range.start))} ~ ${fmtDateTime(new Date(e.range.end))}` }),
        el("td", {}, el("b", { class: "count-red", text: `${e.count}건` })),
        el("td", { text: `${rows.filter((r) => r.report).length}건` }),
        el("td", { text: fmtDuration(e.finishedAt - e.startedAt) }),
        costCell(e),
        el("td", { class: "hint note", text: [e.base ? `합본(${e.base})` : "", e.stopped ? "중지됨" : "", e.blocked ? "네이버 중단" : ""].filter(Boolean).join(" · ") }),
        el(
          "td",
          { class: "actions" },
          el("button", { text: "엑셀 받기", onclick: (ev) => { const btn = ev.currentTarget; downloadReport(rows, { start: new Date(e.range.start), end: new Date(e.range.end) }).then(() => Celebrate.done(btn)).catch((err) => alert(err.message)); } }),
          el("button", {
            text: "결과 보기",
            onclick: () => {
              state.rows = rows;
              state.range = { start: new Date(e.range.start), end: new Date(e.range.end) };
              state.dbEntryId = e.id; // 여기서 고치면 이 DB 항목에 반영
              renderResults();
              setSummary(`데일리 DB: ${dbLabel(e)}`);
              showTab("collect");
            },
          }),
          el("button", {
            text: "이어받기",
            onclick: async () => {
              await renderBaseOptions();
              $("#baseSelect").value = e.id;
              await onBaseChange();
              showTab("collect");
            },
          }),
          e.origRows
            ? el("button", {
                text: "원본 복구",
                title: `결과 표에서 고치기 전 처음 수집한 그대로(${e.origRows.length}건)로 되돌립니다`,
                onclick: async () => {
                  if (!confirm(`이 기록을 처음 수집한 원본 ${e.origRows.length}건으로 되돌릴까요? (그 뒤에 고친 내용은 사라집니다)`)) return;
                  const all = await dbList();
                  const x = all.find((y) => y.id === e.id);
                  if (x) {
                    x.rows = x.origRows;
                    x.count = x.origRows.length;
                    delete x.origRows;
                    await chrome.storage.local.set({ dailyDb: all });
                  }
                  renderDb();
                },
              })
            : null,
          el("button", {
            class: "del",
            text: "삭제",
            onclick: async () => {
              if (!confirm(`이 수집 이력을 지울까요?\n${dbLabel(e)}`)) return;
              const all = await dbList();
              await chrome.storage.local.set({ dailyDb: all.filter((x) => x.id !== e.id) });
              renderDb();
              renderBaseOptions();
            },
          })
        )
      )
    );
  }
}

// ---------------------------------------------------------------------------
// 이어서 작성할 기존 데이터 (데일리 DB 또는 엑셀 파일)
// ---------------------------------------------------------------------------

state.base = null; // { label, rows }

async function renderBaseOptions() {
  const sel = $("#baseSelect");
  const keep = sel.value;
  sel.textContent = "";
  sel.append(el("option", { value: "", text: "없음 (이번 수집만 새로 작성)" }));
  if (state.baseFile) sel.append(el("option", { value: "file", text: `엑셀 파일: ${state.baseFile.label}` }));
  for (const e of await dbList()) sel.append(el("option", { value: e.id, text: `데일리 DB: ${dbLabel(e)}` }));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  renderBaseDd();
}

// '이어서 작성' 목록: 기본 드롭다운은 글자 일부에 색을 못 넣어서 직접 그린다 (끝의 'NN건'을 빨간 굵은 글씨로)
function ddLabel(text) {
  const m = String(text).match(/^(.*?)(\d+건)(\s*\))?$/);
  const span = el("span", { class: "dd-text" });
  if (m) span.append(m[1], el("b", { class: "count-red", text: m[2] }), m[3] || "");
  else span.append(text);
  return span;
}

function renderBaseDd() {
  const sel = $("#baseSelect");
  const cur = sel.options[sel.selectedIndex];
  const btn = $("#baseBtn");
  btn.textContent = "";
  btn.append(ddLabel(cur ? cur.textContent : "없음 (이번 수집만 새로 작성)"), el("span", { class: "dd-caret", text: "▾" }));
  const menu = $("#baseMenu");
  menu.textContent = "";
  for (const o of sel.options) {
    menu.append(
      el("div", {
        class: `dd-item${o.value === sel.value ? " on" : ""}`,
        onclick: () => {
          sel.value = o.value;
          sel.dispatchEvent(new Event("change"));
          menu.hidden = true;
          renderBaseDd();
        },
      }, ddLabel(o.textContent))
    );
  }
}

$("#baseBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#baseMenu").hidden = !$("#baseMenu").hidden;
});
document.addEventListener("click", (e) => {
  if (!$("#baseDd").contains(e.target)) $("#baseMenu").hidden = true;
});

// 첨부한 엑셀(이어서 작성용) 해제
$("#clearBase").addEventListener("click", async () => {
  state.baseFile = null;
  $("#baseFile").value = "";
  await renderBaseOptions();
  $("#baseSelect").value = "";
  await onBaseChange();
});

async function onBaseChange() {
  const v = $("#baseSelect").value;
  if (!v) state.base = null;
  else if (v === "file") state.base = state.baseFile;
  else {
    const e = (await dbList()).find((x) => x.id === v);
    state.base = e ? { label: `데일리 DB ${fmtDateTime(new Date(e.finishedAt))}`, rows: deserializeRows(e.rows), end: e.range && e.range.end } : null;
  }
  // 이어서 작성: 수집 시작을 고른 기록이 끝난 시각으로 (그 뒤만 새로 수집). 끝은 그대로(금일 기준 시각)
  if (state.base && state.base.end && !state.running) {
    const startAt = new Date(state.base.end);
    const endAt = new Date($("#rangeEnd").value);
    if (!(endAt > startAt)) {
      const r = defaultRange(new Date(), state.settings);
      setRange(startAt, r.end > startAt ? r.end : new Date());
    } else setRange(startAt, endAt);
  }
  $("#baseInfo").textContent = state.base
    ? `기존 ${state.base.rows.length}건 뒤에 이어서 작성합니다 (같은 게시물은 기존 것만 남김).${state.base.end ? ` 수집 시작을 그 기록이 끝난 ${fmtDateTime(new Date(state.base.end))}로 맞췄습니다.` : ""}${state.base.rows.length ? "" : " ⚠ 이 항목은 0건이라 붙일 것이 없습니다. 건수가 있는 다른 항목이나 엑셀 파일을 고르세요."}`
    : "";
  $("#mergeBase").disabled = !state.base || !state.base.rows.length || state.running;
  renderBaseDd();
  $("#clearBase").hidden = !state.baseFile;
}

$("#baseSelect").addEventListener("change", onBaseChange);

// 이전 기록 불러오기: 데일리 DB 기록 여러 개를 골라 합쳐 결과 표에 (결과 창을 비웠을 때 다시 보기)
$("#loadHistory").addEventListener("click", async () => {
  if (state.running) return setSummary("수집 중에는 이전 기록을 불러올 수 없습니다. 수집이 끝난 뒤 눌러 주세요.");
  const list = (await dbList()).filter((e) => (e.rows || []).length);
  const box = $("#historyList");
  box.textContent = "";
  if (!list.length) box.append(el("p", { class: "hint", text: "불러올 기록이 없습니다 (0건 기록은 목록에서 뺐습니다)." }));
  // 기본 체크: 가장 최근 기록 + '이어서 작성'에서 고른 기록
  const baseId = $("#baseSelect").value;
  list.forEach((e, i) => {
    box.append(
      el("label", { class: "check" },
        el("input", { type: "checkbox", value: e.id, checked: i === 0 || e.id === baseId }),
        ` ${fmtDateTime(new Date(e.finishedAt))} 수집 · ${fmtDateTime(new Date(e.range.start))}~${fmtDateTime(new Date(e.range.end))} · `,
        el("b", { class: "count-red", text: `${(e.rows || []).length}건` }),
        e.base ? ` · 합본(${e.base})` : ""
      )
    );
  });
  $("#historyDialog").showModal();
});

$("#historyDialog").addEventListener("close", async () => {
  if ($("#historyDialog").returnValue !== "ok") return;
  const ids = [...document.querySelectorAll("#historyList input:checked")].map((x) => x.value);
  if (!ids.length) return;
  const all = await dbList();
  const picked = all.filter((e) => ids.includes(e.id)); // 최신순
  state.rows = [];
  state.seenKeys = new Set();
  // 오래된 기록부터 넣어 같은 게시물은 먼저 수집된(이미 고친) 것을 남기되, 최신 기록의 수정이 있으면 그걸 우선
  const byKey = new Map();
  for (const e of [...picked].reverse()) for (const r of deserializeRows(e.rows)) byKey.set(urlKey(r.url), r);
  for (const r of byKey.values()) pushRow(r);
  const starts = picked.map((e) => e.range.start);
  const ends = picked.map((e) => e.range.end);
  state.range = { start: new Date(Math.min(...starts)), end: new Date(Math.max(...ends)) };
  state.dbEntryId = picked[0].id; // 고친 내용은 가장 최근 기록에 저장 (합친 결과 그대로)
  sortRows();
  renderResults();
  await saveLastResult();
  const msg = `이전 기록 ${picked.length}개를 합쳐 ${state.rows.length}건을 불러왔습니다 (${fmtDateTime(state.range.start)} ~ ${fmtDateTime(state.range.end)}, 동호회별·날짜순)`;
  setSummary(msg);
  log(msg);
});

// 수집 없이, 고른 기존 데이터를 지금 결과 표에 합친다 (수집을 이미 시작했거나 끝난 뒤 어제 결과를 붙일 때)
$("#mergeBase").addEventListener("click", async () => {
  if (state.running || !state.base || !state.base.rows.length) return;
  const before = state.rows.length;
  state.seenKeys = new Set();
  const current = state.rows;
  state.rows = [];
  // 기존(고른 데이터) 먼저, 같은 게시물은 기존 것만 남김 → 지금 결과
  state.base.rows.forEach((r, i) => pushRow({ ...r, fromBase: true, baseIdx: i, kind: r.kind && r.kind !== "base" ? r.kind : /cafe\.naver\.com|naver\.me/.test(r.url || "") ? "cafe" : "community", ts: r.ts || (r.date ? r.date.getTime() : 0) }));
  for (const r of current) pushRow(r);
  if (state.range && state.base.rows.length) {
    const first = Math.min(...state.base.rows.map((r) => (r.date ? r.date.getTime() : Infinity)));
    if (Number.isFinite(first) && first < state.range.start.getTime()) state.range = { start: new Date(first), end: state.range.end };
  }
  sortRows();
  renderResults();
  await saveLastResult();
  const msg = `${state.base.label} ${state.base.rows.length}건을 지금 결과 ${before}건에 합쳤습니다 → ${state.rows.length}건 (같은 게시물은 하나만). 필요하면 '보고 필요 다시 고르기'를 누르세요.`;
  log(msg);
  setSummary(msg);
});
$("#baseFile").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const rows = await ReportXlsx.read(new Uint8Array(await f.arrayBuffer()));
    if (!rows.length) throw new Error("이 파일에서 보고서 행(커뮤니티명·주요 내용 머리글)을 찾지 못했습니다");
    // 파일 이름 앞 날짜(예: 261018 또는 학_261018)가 그 엑셀의 수집 끝 날짜 → 기준 시각으로
    const m = f.name.match(/(?:^|_)(\d{2})(\d{2})(\d{2})_/);
    const [ch, cm] = cutoffHM(state.settings);
    const end = m ? new Date(2000 + +m[1], +m[2] - 1, +m[3], ch, cm).getTime() : null;
    state.baseFile = { label: `${f.name} (${rows.length}건)`, rows, end };
    await renderBaseOptions();
    $("#baseSelect").value = "file";
    await onBaseChange();
  } catch (e) {
    $("#baseInfo").textContent = `파일을 읽지 못했습니다: ${e.message}`;
  }
});

async function saveLastResult() {
  await chrome.storage.local.set({
    lastResult: {
      range: state.range ? { start: state.range.start.getTime(), end: state.range.end.getTime() } : null,
      rows: serializeRows(state.rows),
      dbEntryId: state.dbEntryId || null,
      savedAt: Date.now(),
    },
  });
  scheduleDbSync();
}

// 결과 표에서 고친 내용(차종·구분·주요 내용·노란색·보고 필요·삭제)을 그 수집의 데일리 DB 항목에도 자동 반영
// → 다음 날 '이어서 작성'에서 그 DB 항목을 골라도 고친 그대로 이어짐. 저장 버튼 없이 자동 저장, 표시만 띄움
let dbSyncTimer = null;
function scheduleDbSync() {
  if (state.running) return; // 수집 중엔 끝날 때 한꺼번에 저장
  clearTimeout(dbSyncTimer);
  dbSyncTimer = setTimeout(syncDbEntry, 1000);
}

async function syncDbEntry() {
  if (!state.rows.length) return; // 빈 결과로 DB 항목을 덮어쓰지 않는다 (결과 비우기 등)
  const now = new Date();
  const stamp = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const list = await dbList();
  let e = state.dbEntryId && state.dbEntryId !== "none" ? list.find((x) => x.id === state.dbEntryId) : null;
  // 예전 버전 결과처럼 DB 항목 표시가 아예 없을 때(undefined)만 같은 수집 기간의 가장 최근 항목
  if (!e && state.dbEntryId === undefined && state.range) {
    e = list.find((x) => x.range && x.range.start === state.range.start.getTime() && x.range.end === state.range.end.getTime());
    if (e) state.dbEntryId = e.id;
  }
  if (e) {
    if (!e.origRows) e.origRows = e.rows; // 처음 고치기 전 원본 보관 (데일리 DB 탭에서 '원본 복구')
    e.rows = serializeRows(state.rows);
    e.count = state.rows.length;
    e.editedAt = Date.now();
    await chrome.storage.local.set({ dailyDb: list.slice(0, DB_MAX) });
    $("#autoSaved").textContent = `✓ 자동 저장됨 (데일리 DB 반영) ${stamp}`;
    await renderBaseOptions(); // '이어서 작성' 목록의 건수도 바로 맞춤
    await onBaseChange();
  } else {
    $("#autoSaved").textContent = `✓ 자동 저장됨 ${stamp}`;
  }
}

async function loadLastResult() {
  const { lastResult } = await chrome.storage.local.get("lastResult");
  if (!lastResult) return;
  state.rows = deserializeRows(lastResult.rows);
  state.range = lastResult.range ? { start: new Date(lastResult.range.start), end: new Date(lastResult.range.end) } : null;
  state.dbEntryId = "dbEntryId" in lastResult ? lastResult.dbEntryId || "none" : undefined; // 예전 버전 결과만 undefined
  if (state.rows.length || state.range) {
    renderResults();
    if (state.range) setSummary(`지난 수집 결과 (${fmtDateTime(state.range.start)} ~ ${fmtDateTime(state.range.end)}): ${state.rows.length}건`);
    fixSuspiciousCounts().catch(() => {});
  }
}

// 이미 수집한 결과 중 댓글 수가 조회수보다 큰 커뮤니티 글(작성자 총 댓글 수를 잘못 읽은 것)은 글을 다시 읽어 바로잡는다
// (담당자 지적 2026-11-09: 보배드림 national/2422499 댓글 55,929 → 11)
async function fixSuspiciousCounts() {
  const bad = state.rows.filter((r) => r.kind === "community" && r.ccount != null && r.views != null && r.views > 0 && r.ccount > r.views);
  if (!bad.length || state.running || typeof CommunityCollector === "undefined") return;
  const c = new CommunityCollector({ delays: { community: [400, 900] }, log: () => {}, isStopped: () => state.running });
  let fixed = 0;
  for (const r of bad) {
    let host = "";
    try {
      host = new URL(r.url).hostname.replace(/^(www|m)\./, "");
    } catch {}
    const site = (state.settings.communities || []).find((x) => {
      try {
        return new URL(x.url).hostname.replace(/^(www|m)\./, "") === host;
      } catch {
        return false;
      }
    });
    try {
      const a = site ? await c.readArticle(site, { url: r.url, title: r.title || "" }) : null;
      r.ccount = a && a.ccount != null && !(a.views && a.ccount > a.views) ? a.ccount : null;
      if (a && a.views) r.views = a.views;
    } catch {
      r.ccount = null;
    }
    fixed++;
  }
  if (fixed) {
    log(`이미 수집한 커뮤니티 글 ${fixed}건의 잘못 읽은 댓글 수를 다시 확인해 바로잡았습니다`);
    renderResults();
    await saveLastResult();
  }
}

// 설정의 파일 이름에서 {날짜} 를 수집 끝 날짜(예: 261011)로 바꾼다
function reportFilename(range, ascii = false) {
  const d = range ? range.end : new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  // 1인용: 파일 이름 앞에 입력한 문구 (예: "김" → 김_261012_…)
  const s = state.settings || {};
  const prefix = s.collectMode === "solo" && s.soloPrefix ? `${String(s.soloPrefix).replace(/[\\/:*?"<>|]/g, "_")}_` : "";
  if (ascii) return `${prefix && /^[\x20-\x7e]+$/.test(prefix) ? prefix : ""}${ymd}_HMG_community_issues.xlsx`;
  const tpl = (state.settings && state.settings.fileName) || DEFAULT_SETTINGS.fileName;
  const name = tpl.replace(/\{날짜\}/g, ymd).replace(/[\\/:*?"<>|]/g, "_").replace(/\.xlsx$/i, "").trim();
  return `${prefix}${name || ymd}.xlsx`;
}

// ---------------------------------------------------------------------------
// 엑셀 저장 폴더: 크롬 다운로드 기능은 다운로드 폴더 안에만 저장할 수 있어서,
// 사용자가 고른 폴더(File System Access)를 IndexedDB 에 기억해 두고 그 폴더에 직접 쓴다.
// ---------------------------------------------------------------------------

function idbHandles(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("issueMonitor", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("handles");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("handles", mode);
      const req = fn(tx.objectStore("handles"));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}
const getSaveDir = () => idbHandles("readonly", (st) => st.get("saveDir")).catch(() => null);
const setSaveDir = (h) => idbHandles("readwrite", (st) => (h ? st.put(h, "saveDir") : st.delete("saveDir")));

// 맥 권한 창 등에서 멈춰도 엑셀을 못 받는 일이 없게 시간 제한을 둔다
function withTimeout(promise, ms, what) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} 응답 없음 (${ms / 1000}초)`)), ms))]);
}

async function saveDirPermission(dir, ask) {
  const opts = { mode: "readwrite" };
  let p = await withTimeout(dir.queryPermission(opts), 5000, "권한 확인");
  if (p !== "granted" && ask) p = await withTimeout(dir.requestPermission(opts), 30000, "권한 허용").catch(() => "denied");
  return p === "granted";
}

async function uniqueFileName(dir, name) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 0; i < 100; i++) {
    const n = i ? `${base} (${i})${ext}` : name;
    try {
      await dir.getFileHandle(n);
    } catch {
      return n; // 없음 → 이 이름 사용
    }
  }
  return `${base} (${Date.now()})${ext}`;
}

async function renderSaveDir() {
  const dir = await getSaveDir();
  $("#downloadPlain").hidden = !dir;
  $("#clearSaveDir").hidden = !dir;
  if (!dir) {
    $("#grantSaveDir").hidden = true;
    $("#saveDirInfo").textContent = "지금: 크롬 다운로드 폴더";
    return;
  }
  const ok = await saveDirPermission(dir, false).catch(() => false);
  $("#grantSaveDir").hidden = ok;
  $("#saveDirInfo").textContent = ok ? `지금: '${dir.name}' 폴더에 저장` : `'${dir.name}' 폴더 저장 권한이 필요합니다 → '저장 권한 다시 허용'을 눌러 주세요 (그 전까지는 다운로드 폴더에 저장)`;
  $("#saveDirInfo").classList.toggle("err", !ok);
}

$("#pickSaveDir").addEventListener("click", async () => {
  if (!window.showDirectoryPicker) return alert("이 크롬 버전은 폴더 지정을 지원하지 않습니다. 크롬을 최신으로 업데이트해 주세요.");
  try {
    const dir = await window.showDirectoryPicker({ id: "reportDir", mode: "readwrite", startIn: "desktop" });
    await saveDirPermission(dir, true);
    await setSaveDir(dir);
  } catch (e) {
    if (e.name !== "AbortError") alert(`폴더를 지정하지 못했습니다: ${e.message}`);
  }
  renderSaveDir();
});
$("#grantSaveDir").addEventListener("click", async () => {
  const dir = await getSaveDir();
  if (dir) await saveDirPermission(dir, true);
  renderSaveDir();
});
$("#clearSaveDir").addEventListener("click", async () => {
  await setSaveDir(null);
  renderSaveDir();
});

// 안전 우려 엑셀 저장 폴더 (담당자 요청 2026-11-03) — 없으면 엑셀 저장 폴더(없으면 다운로드 폴더)
const getSafetyDir = () => idbHandles("readonly", (st) => st.get("safetySaveDir")).catch(() => null);
const setSafetyDir = (h) => idbHandles("readwrite", (st) => (h ? st.put(h, "safetySaveDir") : st.delete("safetySaveDir")));
async function renderSafetyDir() {
  const dir = await getSafetyDir();
  $("#clearSafetyDir").hidden = !dir;
  if (!dir) {
    $("#grantSafetyDir").hidden = true;
    $("#safetyDirInfo").textContent = "지금: 엑셀 저장 폴더와 같은 곳";
    $("#safetyDirInfo").classList.remove("err");
    return;
  }
  const ok = await saveDirPermission(dir, false).catch(() => false);
  $("#grantSafetyDir").hidden = ok;
  $("#safetyDirInfo").textContent = ok ? `지금: '${dir.name}' 폴더에 저장` : `'${dir.name}' 폴더 저장 권한이 필요합니다 → '저장 권한 다시 허용'을 눌러 주세요 (그 전까지는 엑셀 저장 폴더에 저장)`;
  $("#safetyDirInfo").classList.toggle("err", !ok);
}
$("#pickSafetyDir").addEventListener("click", async () => {
  if (!window.showDirectoryPicker) return alert("이 크롬 버전은 폴더 지정을 지원하지 않습니다. 크롬을 최신으로 업데이트해 주세요.");
  try {
    const dir = await window.showDirectoryPicker({ id: "safetyDir", mode: "readwrite", startIn: "desktop" });
    await saveDirPermission(dir, true);
    await setSafetyDir(dir);
  } catch (e) {
    if (e.name !== "AbortError") alert(`폴더를 지정하지 못했습니다: ${e.message}`);
  }
  renderSafetyDir();
});
$("#grantSafetyDir").addEventListener("click", async () => {
  const dir = await getSafetyDir();
  if (dir) await saveDirPermission(dir, true);
  renderSafetyDir();
});
$("#clearSafetyDir").addEventListener("click", async () => {
  await setSafetyDir(null);
  renderSafetyDir();
});
// 안전 우려 엑셀 저장: 지정한 폴더에 같은 이름이면 덮어쓰기, 안 되면 엑셀 저장 폴더(없으면 다운로드 폴더)
async function saveSafetyFile(fileName, bytes) {
  const dir = await withTimeout(getSafetyDir(), 5000, "저장 폴더 읽기").catch(() => null);
  if (dir && (await saveDirPermission(dir, true).catch(() => false))) {
    try {
      const fh = await dir.getFileHandle(fileName, { create: true });
      const w = await fh.createWritable();
      await w.write(bytes);
      await w.close();
      return `'${dir.name}' 폴더 (${fileName})`;
    } catch {}
  }
  return saveBytesFile(fileName, bytes, XLSX_MIME, true);
}

// 저장한 곳을 돌려준다 (기록용). interactive=true 면(버튼 클릭) 권한이 없을 때 허용을 묻는다.
async function downloadReport(rows = state.rows, range = state.range, interactive = true, plain = false) {
  const dir = plain ? null : await withTimeout(getSaveDir(), 5000, "저장 폴더 읽기").catch(() => null);
  if (dir) {
    let ok = false;
    try {
      ok = await saveDirPermission(dir, interactive);
    } catch {}
    if (ok) {
      const bytes = ReportXlsx.build(rows);
      let lastErr = null;
      // 한글 파일명을 못 쓰는 환경이면 영문 이름으로
      for (const ascii of [false, true]) {
        try {
          // 같은 수집 기간 파일이 이미 있으면 새 이름(… (1).xlsx)으로 따로 만들지 않고 그 파일을 덮어써 최종본으로
          // (담당자 요청 2026-10-25: 결과 표에서 보고 필요·삭제 등을 고치고 [엑셀 받기]를 누르면 그 파일이 최종 파일이 되게)
          const name = reportFilename(range, ascii);
          const existed = await dir.getFileHandle(name).then(() => true, () => false);
          await withTimeout(
            (async () => {
              const fh = await dir.getFileHandle(name, { create: true });
              const w = await fh.createWritable();
              await w.write(bytes);
              await w.close();
            })(),
            20000,
            "폴더 저장"
          );
          return `'${dir.name}' 폴더 (${name}${existed ? " — 기존 파일을 고친 내용으로 덮어씀" : ""})`;
        } catch (e) {
          lastErr = e;
        }
      }
      log(`지정한 '${dir.name}' 폴더에 저장하지 못해 다운로드 폴더에 저장합니다: ${lastErr && lastErr.message}`, "err");
    } else {
      log(`'${dir.name}' 폴더 저장 권한이 없어 다운로드 폴더에 저장합니다 (설정 → 엑셀 저장 폴더에서 '저장 권한 다시 허용')`, "err");
    }
  }
  const bytes = ReportXlsx.build(rows);
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  try {
    try {
      await chrome.downloads.download({ url, filename: reportFilename(range), conflictAction: "overwrite", saveAs: false });
    } catch {
      // 한글 파일명을 못 쓰는 환경이면 영문 이름으로
      await chrome.downloads.download({ url, filename: reportFilename(range, true), conflictAction: "overwrite", saveAs: false });
    }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return "다운로드 폴더";
}
// 저장 완료 알림창 (지정 폴더 저장은 크롬 다운로드 표시가 안 떠서 저장 안 된 줄 알기 쉬움)
function savedAlert(where, auto = false) {
  setTimeout(() => {
    alert(`✅ 엑셀 저장 완료${auto ? " (자동 수집)" : ""}\n\n저장 위치: ${where}\n${state.rows.length}건 · 보고 필요 ${state.rows.filter((r) => r.report).length}건\n\n다시 받을 필요 없습니다.`);
  }, 1400); // 받기 버튼 축하 효과가 먼저 보이게
}

async function downloadClick(plain) {
  setSummary("엑셀 저장 중…");
  // 고친 내용을 데일리 DB 에도 바로 반영 (자동 저장 1초 기다리지 않고)
  clearTimeout(dbSyncTimer);
  await syncDbEntry().catch(() => {});
  downloadReport(state.rows, state.range, true, plain)
    .then((where) => {
      log(`엑셀을 ${where}에 저장했습니다`);
      setSummary(`엑셀을 ${where}에 저장했습니다 (${state.rows.length}건 · 보고 필요 ${state.rows.filter((r) => r.report).length}건)`);
      Celebrate.done($(plain ? "#downloadPlain" : "#download"));
      savedAlert(where);
    })
    .catch((e) => {
      log(`엑셀 저장 실패: ${e.message}`, "err");
      setSummary(`엑셀 저장 실패: ${e.message} → '다운로드 폴더로 받기'를 눌러 보세요`);
    });
}
$("#download").addEventListener("click", () => downloadClick(false));
$("#downloadPlain").addEventListener("click", () => downloadClick(true));

// ---------------------------------------------------------------------------
// 수집
// ---------------------------------------------------------------------------

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// "GN7 PE / GN7" 처럼 여러 개면 가장 흔한 앞쪽
function firstHint(hint) {
  return String(hint || "").split("/")[0].trim();
}

// 키워드만으로 노란색 항목 판단 (AI 를 안 쓸 때)
function keywordHighlight(car, text, highlights) {
  const generic = new Set(["관련", "불만", "고장", "의견", "포함", "작동", "오류", "문의", "이상", "전체"]);
  for (const h of highlights || []) {
    if (h.car && !String(car).startsWith(h.car)) continue;
    // 시트 항목은 단어 맞추기로 판단하지 않고 seatHighlight(2열·3열 리콜·기능 삭제·리콜 후 불량·끼임 사고/위험)로만 (담당자 지시 2026-11-23)
    if (/시트/.test(h.topic || "")) continue;
    const words = String(h.topic || "")
      .split(/[^가-힣A-Za-z0-9]+/)
      .map((w) => w.replace(/(관련|등|의)$/, ""))
      .filter((w) => w.length >= 2 && !generic.has(w));
    if (words.some((w) => text.includes(w))) return true;
  }
  return false;
}

// 판정이 끝난 행 다듬기 → 행 또는 null(뺌)
// - GV60 마그마: 차종 JW, 주요 내용 끝에 (마그마)
// - 차종이 분명해야 하는 출처(현대모터클럽·자동차 커뮤니티)에서 차종을 모르면 뺀다
function markOtherCar(row, it, src) {
  const hint = String(src.car || it.carHint || "").trim();
  if (!hint || !row.car || row.car === "-" || src.kind !== "cafe") return row.summary;
  const hints = hint.split("/").map((x) => x.trim()).filter(Boolean); // 'RG3 PE / RG3' 처럼 여러 개
  const codes = state.carCodeList || parseCarCodes(state.settings.carCodes);
  const base = (c) => String(c).replace(/\s+(PE|EV|N|HEV|PHEV)$/g, "").replace(/\s+(PE|EV|N)$/g, "").trim();
  const namesOf = (c) => codes.filter((x) => base(x.code) === base(c)).flatMap((x) => x.names.map((n) => n.replace(/^(더\s*뉴|디\s*올\s*뉴|올\s*뉴|신형|차세대)\s*/, "").split(/\s/)[0]));
  if (hints.some((h) => base(h) === base(row.car))) return row.summary;
  const a = new Set(namesOf(row.car)), b = hints.flatMap(namesOf);
  if (b.some((n) => a.has(n))) return row.summary; // 같은 차의 다른 세대 (예: 싼타페 카페의 TM) 는 그대로
  const name = [...a][0] || "";
  const s = String(row.summary || "");
  if (s.includes(base(row.car)) || (name && s.includes(name))) return s;
  log(`${src.name}: 「${it.title}」 ${hints.join("·")} 동호회 글이지만 ${row.car} 이야기 → 주요 내용에 ${name ? `${name}(${base(row.car)})` : base(row.car)} 관련임을 적음 ${it.url}`);
  const label = name ? `${name}(${base(row.car)})` : base(row.car);
  return /관련/.test(s) ? `${label} ${s}` : `${label} 관련 ${s}`;
}

function finalizeRow(row, it, src) {
  const text = `${it.title}\n${it.body}`;
  row.car = String(row.car || "").replace(/\s*(HEV|PHEV|하이브리드)$/i, "").trim() || "-"; // 하이브리드는 표기 안 함
  if (/마그마/.test(text) && (/^JW/.test(row.car) || /GV\s?60/i.test(text))) {
    row.car = "JW";
    if (!/\(마그마\)/.test(row.summary)) row.summary = `${row.summary} (마그마)`;
  }
  // 차종을 끝내 알 수 없는 글은 과감하게 제외 (담당자 지정 2027-01-02). 주소로 직접 넣은 글만 '-' 로 남김
  if ((!row.car || row.car === "-") && !it.keepNoCar) {
    log(`${src.name}: 「${it.title}」 차종을 알 수 없어 제외 ${it.url}`);
    return null;
  }
  // 차종 이중 확인: 여러 차종이 섞인 카페에서 제목에 차명이 하나만 분명히 적혀 있는데 판정 차종과 다르면 제목을 따른다
  // (예: 스타리아EV & ST1 클럽의 "ST1 …" 글을 US4 EV 로 잘못 넣는 것 방지)
  if (/\//.test(src.car || "") && row.car && row.car !== "-") {
    const codes = state.carCodeList || parseCarCodes(state.settings.carCodes);
    const named = titleCarCodes(it.title, codes);
    const base = (c) => String(c).split(" ")[0];
    if (named.length === 1 && base(named[0]) !== base(row.car)) {
      log(`${src.name}: 제목에 '${named[0]}' 차명이 있어 차종을 ${row.car} → ${named[0]} 로 고침 (${it.url})`);
      row.car = named[0];
    }
  }
  // 동호회 차와 다른 차 이야기 (담당자 지정 2027-01-02: G80 동호회 RG3 차주가 GV80(JX) 내용 공유 → 차종 JX, 주요 내용에 JX 관련임을 반드시 명시)
  row.summary = markOtherCar(row, it, src);
  // 용어 통일 (크락션 → 클랙슨 등)
  row.summary = applyTerms(row.summary, state.termPairs || parseTermReplacements(state.settings.terms));
  row.summary = fixFixedTerms(row.summary);
  // 퍼온 글: 주요 내용을 "… 관련 내용 공유" 로
  if (isRepost(it.title) && !/공유$/.test(row.summary)) {
    row.summary = `${String(row.summary).replace(/^\s*[\[(（【]?\s*펌\s*[\])）】]?\s*/, "").replace(/\s*(문의|후기|불만)$/, "")} 관련 내용 공유`;
  }
  // 키워드 모드: 2020년 이전 출시 세대는 화재·급발진·시동 꺼짐·사망사고·돌진 같은 매우 심각한 이슈만 (AI 모드는 AI 가 판단)
  if (row.byKeyword) {
    const start = state.codeYears && state.codeYears[String(row.car).replace(/ (EV|HEV|PHEV|N)$/, "")];
    if (start && start < 2020 && !VERY_SEVERE_RE.test(text)) return null;
    delete row.byKeyword;
  }
  const out = {
    community: src.name,
    date: it.ts ? new Date(it.ts) : null,
    url: it.url,
    order: src.order,
    ts: it.ts || 0,
    kind: src.kind,
    title: it.title,
    excerpt: String(it.body || "").slice(0, 400),
    menu: it.menu || "", // 게시판 이름 (차종 근거)
    views: it.views ?? null,
    ccount: it.ccount ?? null,
    report: false,
    // 바로 열면 안 보이는 글(넥쏘 카페·영운모 등, 검색 경유로 읽은 글): 결과 표 링크는 네이버 검색으로
    viaSearch: !!((src.cafe && src.cafe.viaSearch) || it.via === "검색"),
    ...row,
  };
  if (!out.highlight && seatHighlight(out)) out.highlight = true; // 전동 시트 리콜 등 노란색 보강
  // 자동 학습용: AI(또는 키워드)가 처음 정한 값 (담당자가 고친 것과 비교)
  out.ai = { car: out.car, category: out.category, summary: out.summary, highlight: !!out.highlight };
  return out;
}

// 노란색(집중 관리) 보강: 설정의 노란색 항목 중 '시트' 항목 차종(ME1·LX3·MX5·JX 등, PE 포함)에서
// 제목·주요 내용에 시트와 리콜·끼임·멈춤·오작동·고장 등이 함께 나오면 AI 판정과 별개로 노란색
// (담당자 지적 2026-11-04: 아이오닉9 오너스 ioniq9owners/49343·49312 전동 시트 리콜 글이 노란색에서 빠짐)
// (담당자 지시 2026-11-23: 2열·3열 전동 시트의 리콜·기능 삭제·리콜 후 작동 불량·작동 중 끼임 사고/위험만. 1열·단순 작동 불량·손상 제외)
const SEAT_HL_RE = /(시트|좌석)[^,.·]{0,14}(리콜|끼임|끼이|끼여|끼일|멈추지|안\s?멈|무상\s?수리|시정\s?조치|기능\s?(삭제|제한|없어|사라))|(리콜|무상\s?수리|시정\s?조치)[^,.·]{0,14}(시트|좌석)|리콜[^,.·]{0,20}(후|이후|받고|조치)[^,.·]{0,14}(작동\s?(불량|오류|안)|오작동|고장|재발|기능\s?(삭제|제한|없어|사라))/;
const SEAT_FRONT_RE = /1\s?열|운전석|조수석|앞\s?좌석|앞\s?시트|동승석/;
const SEAT_REAR_RE = /[23]\s?열|뒷\s?좌석|뒷\s?시트|뒷줄|릴렉션|폴딩/;
function seatHighlight(r) {
  const base = String(r.car || "").split(" ")[0];
  if (!base || base === "-") return false;
  const cars = ((state.settings && state.settings.highlights) || []).filter((h) => /시트/.test(h.topic || "")).map((h) => String(h.car || "").split(" ")[0]);
  if (!cars.includes(base)) return false;
  const t = `${r.title || ""}\n${r.summary || ""}`;
  if (SEAT_FRONT_RE.test(t) && !SEAT_REAR_RE.test(t)) return false; // 1열(운전석·조수석)만 나오는 글은 노란색 아님
  return SEAT_HL_RE.test(t);
}

// 차종을 모르거나("-") PE 여부 등이 애매한 카페 글: 작성자 닉네임 → '게시글 보기'(작성자의 다른 글)를 열어 차종 코드를 다시 정한다.
// 작성자의 다른 글로 타사 차(예: 기아 EV6)로 확인되면 보고서에서 뺀다.
// (네이버 화면을 더 열게 되므로 한 번 수집에 최대 AUTHOR_LOOKUP_MAX 명까지)
// 차종은 반드시 채워야 하므로 넉넉하게 (담당자 재지적 2026-11-14: 작성자 이전 글로 확인되는데 '-' 2건)
// (담당자 지적 2026-11-18: 1인용 수집이 30분 → 1시간 가까이 — '판정 중' 작성자 글 확인이 너무 많음 → 한도를 줄이고,
//  차종을 아예 모르는('-') 글만 본문까지 열고, 세대·PE 만 애매한 글은 제목 목록만 본다)
const AUTHOR_LOOKUP_MAX = 120;
const AUTHOR_POST_READS = 4; // 차종 '-' 글: 작성자의 다른 글 본문·댓글을 열어 보는 최대 수 (한 사람당, 인증 글 우선)
const AUTHOR_POST_READS_MAX = 200; // 한 번 수집에 전체 상한 (네이버 화면 수 보호)
// 차종 근거가 강한 작성자 글 (PPT 제원 확인과 같은 방식: 계약·출고·인수 인증 글을 먼저 연다)
const CAR_CERT_RE = /계약|출고|인수|인증|구매|탁송|차키|오너|입양/;
const CAR_HINT_TITLE_RE = /시승|후기|정비|충전|연비|옵션|수리|센터|블루핸즈|하이테크|타이어|엔진오일|블랙박스|썬팅|틴팅|PPF|코팅|세차|용품|튜닝|연식|년식|\d{2}년/;
// 같은 차(차명)끼리 묶기: GN7 PE·GN7·IG PE·IG·HG·TG → 그랜저, LX3·LX2 PE·LX2 → 팰리세이드 (코드표 첫 차명 기준)
// (담당자 재지적 2026-11-14: 예전엔 세대마다 다른 차로 세어 "팰리세이드" 한 단어에도 '차가 2종류'라며 차종 "-" 로 남겼다)
let carFamCache = null;
function carFamilyOf(code) {
  const key = state.settings.carCodes;
  if (!carFamCache || carFamCache.key !== key) carFamCache = { key, map: cafeFamilyMap(key) };
  const c = String(code || "").trim();
  return carFamCache.map.get(c) || carFamCache.map.get(c.split(" ")[0]) || c.split(" ")[0];
}
function carFamiliesIn(text, codes) {
  return [...new Set(titleCarCodes(text || "", codes).map(carFamilyOf))];
}
// 차종을 끝내 못 정한 글: 제목·본문의 세대 표시([디올뉴]·디 올 뉴 = 새 세대)가 있으면 카페 기본 차종 중 가장 최근 세대로
// (담당자 수정 2026-10-21: 넥쏘 카페 「[디올뉴] …」 글을 "-" 로 둠 → NH2)
function applyGenTags(src, items, judged) {
  const base = (c) => String(c).replace(/ (EV|HEV|PHEV|N)$/, "");
  const yr = (c) => (state.codeYears && state.codeYears[base(c)]) || 0;
  for (const it of items) {
    const j = judged.get(it.key);
    if (!j || !j.relevant || (j.car_code && j.car_code.trim() !== "-")) continue;
    if (!/디\s*올\s*뉴|디올뉴|all\s*new/i.test(`${it.title}\n${it.body || ""}`)) continue;
    const hints = String(it.carHint || "").split("/").map((x) => x.trim()).filter(Boolean);
    if (hints.length < 2) continue;
    // 투싼은 4세대(NX4)도 '디 올 뉴 투싼'이라 세대 표시만으로 정하지 않는다 (담당자 지정 2026-10-28)
    if (hints.includes("NX5")) continue;
    const newest = hints.slice().sort((a, b) => yr(b) - yr(a))[0];
    if (!yr(newest)) continue;
    j.car_code = newest;
    j.car_uncertain = false;
    log(`${src.name}: 「${it.title}」 '디 올 뉴' 표시로 최신 세대 ${newest} 로 정함`);
  }
}

// 차종을 끝내 못 정한 글: 게시판 이름에 차명·코드가 있으면 그 차로 (담당자 지적 2026-11-04:
// 아이오닉 멤버스 cafeclip/1324266·1324254·1324299 — 게시판이 '아이오닉5 정비'인데 차종 "-")
// 카페 기본 차종 중 같은 차가 있으면 그 표기(세대·PE)를 쓰고, 연식이 보이면 코드표 적용 시기로 고른다
function boardCarCode(menu, carHint, yearText) {
  const codes = state.carCodeList || parseCarCodes(state.settings.carCodes);
  // 가장 길게 맞는 차명의 차 하나 (예: '아이오닉5 정비' → 아이오닉5(NE). 그 안에 든 짧은 '아이오닉'(AE)은 무시)
  const t = normalizeCarSlang(String(menu || "")).replace(/\s+/g, "").toUpperCase();
  const best = new Map();
  for (const { code, names } of codes) {
    for (const n of [code, ...names]) {
      const nn = n.replace(/\s+/g, "").toUpperCase();
      if (nn.length < 3 || !t.includes(nn)) continue;
      const b = code.split(" ")[0];
      best.set(b, Math.max(best.get(b) || 0, nn.length));
    }
  }
  if (!best.size) return "";
  const top = Math.max(...best.values());
  const bases = [...best.keys()].filter((b) => best.get(b) === top);
  if (bases.length !== 1) return "";
  const base = bases[0];
  const hints = String(carHint || "").split("/").map((x) => x.trim()).filter((h) => h.split(" ")[0] === base);
  const yr = findModelYear(yearText || "");
  const y = yr && /(\d{2})/.test(yr) ? 2000 + +yr.match(/(\d{2})/)[1] : 0;
  if (y && hints.length > 1 && state.codeYears) {
    // 연식이 보이면: 그 해에 나온 세대 중 가장 늦게 나온 것 (예: 25년식 아이오닉5 → NE PE)
    const ok = hints.filter((h) => (state.codeYears[h] || 0) <= y).sort((a, b) => (state.codeYears[b] || 0) - (state.codeYears[a] || 0));
    if (ok.length) return ok[0];
  }
  // 연식은 없지만 최근 출고 글(출고 N개월·최근 출고·신차 등)이면 가장 늦게 나온 세대 (담당자 지적 2026-12-11: 아이오닉5 게시판 출고 3개월 글 → NE PE)
  const cy = state.codeYears || codeStartYears(state.settings.carCodes);
  if (!y && hints.length > 1 && RECENT_DELIVERY_RE.test(String(yearText || "").replace(/\s+/g, " "))) {
    const plain = hints.filter((h) => !/ N$/.test(h)); // 고성능 N 은 글에 N 이 있을 때만 (위 guess 단계에서 처리)
    const newest = plain.slice().sort((a, b) => (cy[b] || 0) - (cy[a] || 0))[0];
    if (newest && cy[newest]) return newest;
  }
  return hints[0] || titleCarCodes(String(menu || ""), codes).find((c) => c.split(" ")[0] === base) || base;
}
// 최근 출고 글: 출고 2년 안(N일·N주·N개월·1~2년), 최근·갓 출고, 신차, 인수 N일/N주 (담당자 지적 2026-12-11)
const RECENT_DELIVERY_RE = /(출고|인수|받은\s*지|탄\s*지)\s*(된\s*지\s*)?(\d{1,3}\s*(일|주|개월|달)|한\s*(달|주)|[12]\s*년)|(최근|갓|막|얼마\s*전)\s*(출고|인수)|신차/;
// AI 가 단종 AE(1세대 아이오닉)라고 했는데 글에 분명한 말(아이오닉 하이브리드·플러그인·일렉트릭 구형 등)이 없으면 버리고
// 게시판 이름(아이오닉5 → NE/NE PE) → 그래도 모르면 작성자 글 추적으로 다시 정함 (담당자 지적 2026-12-11: allfm01/2191186·2190992)
function fixRetiredAe(src, items, judged) {
  for (const it of items) {
    const j = judged.get(it.key);
    if (!j || !j.relevant || !isRetiredAe(j.car_code)) continue;
    if (aeAllowed(`${it.title}\n${it.body || ""}`)) continue;
    const codes = state.carCodeList || parseCarCodes(state.settings.carCodes);
    // 순서: 제목·본문에 나온 차 → 작성자 닉네임(예: 가자l아이오닉6l서울, 담당자 지적 2026-12-12 allfm01/2191308) → 게시판 이름 → 작성자 글 추적
    const ok = (c) => (c && !isRetiredAe(c) ? c : "");
    const guess = ok(guessCarCode(`${it.title}\n${it.body || ""}`, codes));
    const nick = it.writer && it.writer.nick ? ok(guessCarCode(it.writer.nick, codes)) : "";
    const board = !guess && !nick && it.menu ? ok(boardCarCode(it.menu, it.carHint, `${it.title}\n${it.body || ""}\n${it.comments || ""}`)) : "";
    const code = guess || nick || board;
    const why = guess ? "글에 나온 차명" : nick ? `작성자 닉네임 '${it.writer.nick}'` : board ? `게시판 '${it.menu}'` : "";
    log(`${src.name}: 「${it.title}」 AI 가 단종 차종 ${j.car_code}(1세대 아이오닉)로 판정 → 근거가 없어 ${code ? `${code} 로 바꿈 (${why})` : "작성자 글로 다시 확인"}`);
    j.car_code = code;
    j.car_uncertain = !code;
  }
}

function applyBoardCars(src, items, judged) {
  for (const it of items) {
    const j = judged.get(it.key);
    if (!j || !j.relevant || (j.car_code && j.car_code.trim() !== "-") || !it.menu) continue;
    const code = boardCarCode(it.menu, it.carHint, `${it.title}\n${it.body || ""}\n${it.comments || ""}`);
    if (!code) continue;
    j.car_code = code;
    j.car_uncertain = false;
    log(`${src.name}: 「${it.title}」 게시판 '${it.menu}' 로 차종을 ${code} 로 정함`);
  }
}

// 출고 전 신차 출고 시작 판단 (담당자 지정 2027-01-02: 출고 시작은 언론에 거의 안 나오고 동호회에서 확인됨)
// ① 동호회 글 목록의 제목·게시판 ("더 뉴 싼타페 출고했습니다", '출고 후기' 게시판) — 본문을 안 열고 AI 도 안 씀
// ② AI 가 읽은 글에서 '실제로 출고 받았다'고 표시한 글 (new_delivery)
// 서로 다른 글 2건(14일 안)이 모이면 가장 이른 글 날짜로 코드표에 'YYYY-MM-DD 출고 시작' 반영
const DELIVERY_TITLE_RE = /(출고|인도)\s*(했|완료|받았|받음|받고|기념|후기|인증|신고|했어요|했습니다|했네요|하고|하던|당일|날|\s*ㅎ|\s*!)|(드디어|오늘|금일|어제|방금|무사히)\s*(출고|인도)|출고\s*했|출고기|(출고|인도)\s*$/;
const DELIVERY_NOT_RE = /(출고|인도)\s*(대기|예정|언제|일정|지연|문의|시기|날짜\s*\?|전|안내|가능|될까|되나|되면|소식|임박|기다)|\?|？|계약|견적|할인|예상|질문|궁금|취소|연기|중고|판매|팝니다|매물/;
const MENU_DELIVERY_RE = /출고\s*(후기|인증|신고|기념|자랑)|인도\s*후기/;
function deliveryTitleVotes(src, posts) {
  const pending = pendingNewCars(state.settings.carCodes);
  if (!pending.length || !posts.length) return [];
  const hints = String(src.car || "").split("/").map((x) => x.trim()).filter(Boolean);
  const norm = (t) => String(t || "").replace(/\s+/g, "").toLowerCase();
  const out = [];
  for (const p of pending) {
    const carCafe = hints.some((h) => h === p.code || (p.prev && h === p.prev));
    // 신차라는 표시: 신차 이름(더 뉴 싼타페, GV90…) 또는 (그 차 카페에서) 페리·PE·부분변경·신형·더 뉴
    const nameHit = (t) => p.names.some((n) => n.replace(/\s/g, "").length >= 3 && norm(t).includes(norm(n))) || new RegExp(`(^|[^A-Z0-9])${p.code.replace(/\s+/g, "\\s*")}([^A-Z0-9]|$)`, "i").test(t);
    const newHit = (t) => nameHit(t) || (carCafe && (p.prev ? /페리|페이스\s*리프트|부분\s*변경|(^|[^A-Z])PE([^A-Z]|$)|신형|더\s*뉴|뉴\s*싼|27\s*년?\s*형|2027/i.test(t) : true));
    for (const post of posts) {
      const t = String(post.title || "");
      const menuHit = MENU_DELIVERY_RE.test(post.menu || "");
      if (!(DELIVERY_TITLE_RE.test(t) || menuHit) || DELIVERY_NOT_RE.test(t)) continue;
      if (!newHit(t)) continue;
      out.push({ code: p.code, url: post.url || `${src.key}:${post.articleId}`, ts: post.ts || Date.now(), title: t, src: src.name, by: menuHit ? "출고 게시판" : "제목" });
    }
  }
  return out;
}
async function recordDeliveryVotes(found) {
  if (!found.length) return;
  const settings = state.settings;
  const pending = pendingNewCars(settings.carCodes);
  const codes = new Set(pending.map((x) => x.code));
  found = found.filter((f) => codes.has(f.code));
  if (!found.length) return;
  const { newCarVotes = [] } = await chrome.storage.local.get("newCarVotes");
  for (const f of found) {
    if (newCarVotes.some((v) => v.url === f.url)) continue;
    newCarVotes.push(f);
    log(`${f.src}: 「${f.title}」 출고 전 신차 ${f.code} 실제 출고 글로 봄 (${f.by || "본문"}, 출고 시작 판단용) ${f.url}`);
  }
  const recent = newCarVotes.filter((v) => Date.now() - v.ts < 14 * 86400000);
  await chrome.storage.local.set({ newCarVotes: recent.slice(-200) });
  for (const p of pending) {
    const vs = recent.filter((v) => v.code === p.code);
    if (vs.length < 2) continue;
    const d = new Date(Math.min(...vs.map((v) => v.ts)));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    settings.carCodes = markDeliveryStart(settings.carCodes, p.code, date); // 같은 설정 객체라 이번 수집의 AI 판정부터 바로 반영
    state.carCodeList = parseCarCodes(settings.carCodes);
    state.codeYears = codeStartYears(settings.carCodes);
    await saveSettings(settings);
    const msg = `🚗 ${p.code} (${p.names[0] || ""}) 출고 시작으로 판단해 차종 코드표에 '${date} 출고 시작'을 반영했습니다 (동호회 실제 출고 글 ${vs.length}건: ${vs.slice(0, 3).map((v) => `「${v.title}」 ${v.url}`).join(" / ")}). 이제 신차 출고·최신 연식 글은 ${p.code} 로 씁니다. 잘못 판단했으면 설정의 차종 코드표에서 그 줄을 '출시·출고 전'으로 되돌려 주세요.`;
    log(msg);
    kakaoNotify(msg);
  }
}
async function noteNewDeliveries(src, items, judged) {
  const found = [];
  for (const it of items) {
    const j = judged.get(it.key);
    const c = j && String(j.new_delivery || "").trim();
    if (c) found.push({ code: c, url: it.url, ts: it.ts || Date.now(), title: it.title, src: src.name, by: "본문" });
  }
  await recordDeliveryVotes(found);
}

// 자동차 커뮤니티 글: 현대차·제네시스 결함인데 글자로는 차종을 알 수 없으면 첨부 사진(최대 3장)으로 AI 가 차종 확인
// (담당자 지적 2026-12-22 clien cm_car/19313107: 싼타페 신차 앞뒤 휠이 다르게 출고 — 차종은 사진에만 있어 수집 안 됨)
// 사진으로도 모르면 차종 "-" 그대로 수집 (담당자가 엑셀에서 채움)
async function carsFromImages(src, items, judged, ai) {
  const targets = items.filter((it) => {
    const j = judged.get(it.key);
    return j && j.relevant && (j.car_uncertain || !j.car_code || j.car_code.trim() === "-") && (it.images || []).length;
  });
  for (const it of targets.slice(0, 8)) {
    if (state.stopRequested) break;
    const j = judged.get(it.key);
    try {
      const imgs = [];
      for (const u of it.images.slice(0, 3)) {
        const img = await imageForAi(u).catch(() => null);
        imgs.push(img || { url: u });
      }
      const code = await ai.carFromImages(it, imgs);
      if (code && code !== "-") {
        log(`${src.name}: 「${it.title}」 글에 차종이 없어 첨부 사진으로 차종 확인 → ${code} ${it.url}`);
        j.car_code = code;
        j.car_uncertain = false;
      } else log(`${src.name}: 「${it.title}」 사진으로도 차종을 알 수 없음 (차종 모르는 글은 제외) ${it.url}`);
    } catch (e) {
      log(`${src.name}: 「${it.title}」 사진으로 차종 확인 실패(${e.message}) ${it.url}`, "err");
    }
  }
}
// 사진을 받아 긴 변 1200px 이하 JPEG(base64)로 (AI 에 보낼 크기)
async function imageForAi(url) {
  const res = await fetch(url, { credentials: "omit", cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const data = cv.toDataURL("image/jpeg", 0.85).split(",")[1];
  return { media_type: "image/jpeg", data };
}

async function refineUncertainCars(src, items, judged, ctx) {
  const targets = items.filter((it) => {
    const j = judged.get(it.key);
    if (!j || !j.relevant || !(j.car_uncertain || !j.car_code || j.car_code.trim() === "-")) return false;
    if (it.writer && (it.writer.href || it.writer.memberKey)) return true;
    log(`${src.name}: 「${it.title}」 차종 확인을 위해 작성자 글을 보려 했지만 작성자 정보를 찾지 못함 ${it.url}`, "err");
    return false;
  });
  if (!targets.length) return;
  const asks = [];
  const codesAll = state.carCodeList || parseCarCodes(state.settings.carCodes);
  const carsIn = (text) => carFamiliesIn(text, codesAll); // 같은 차(차명) 기준으로 센다
  for (const it of targets) {
    if (state.stopRequested) break;
    if (ctx.authorLookups >= AUTHOR_LOOKUP_MAX) {
      if (!ctx.authorCapLogged) log(`⚠ 이번 수집에서 작성자 글 확인이 ${AUTHOR_LOOKUP_MAX}명을 넘어 나머지 글은 작성자 글을 보지 못했습니다 (차종 '-' 이면 직접 확인해 주세요)`, "err");
      ctx.authorCapLogged = true;
      break;
    }
    ctx.authorLookups++;
    try {
      const posts = await ctx.naver.authorPosts(it, src.cafe, it.writer);
      const titles = posts.map((p) => p.title);
      // 작성자의 다른 글을 직접 열어 본문·댓글에서 차를 찾는다 (PPT 제원 확인과 같은 방식, 담당자 지정 2026-11-14 [필수])
      //  - 글 제목들에 나온 차가 딱 한 종류면 그걸로 충분 (열지 않음)
      //  - 아니면(차가 안 보이거나 여러 차가 섞이면) 계약·출고·인수 인증 글 → 차 관련 제목(시승·정비·충전 등) → 나머지 순으로 열어 본다
      //  - 인증 글에서 차가 한 종류로 나오거나, 열어 본 글 전체에서 한 종류로 모이면 그만
      const texts = [];
      // 본문까지 열어 정확히 확인 (담당자 지시 2026-11-18: 본문까지 정확히 체크) — 단 이미 답이 나온 경우만 열지 않음 (시간 절약)
      //  - 차종 '-' 글: 작성자 글 제목들에 나온 차가 딱 한 종류가 아니면 본문을 연다
      //  - 차종은 있고 세대·PE 만 애매한 글: 작성자 글 제목에 연식·세대 표시(더 뉴·PE·페리·디 올 뉴·신형 등)가 없으면 본문을 열어
      //    연식·출고 시기를 확인한다 (출고·계약 인증 글 제목만 있고 연식이 안 보이면 그 인증 글 본문을 연다)
      const nowCar = (judged.get(it.key) || {}).car_code;
      const unknownCar = !nowCar || String(nowCar).trim() === "-";
      const GEN_RE = /\d{2}\s*(년식|연식|년형|my)|20\d{2}\s*(년식|연식|년형)|더\s*뉴|디\s*올\s*뉴|올\s*뉴|페리|페이스\s*리프트|\bPE\b|신형|구형|전기형|후기형|\d세대/i;
      const titleText = titles.join("\n");
      const needBody = unknownCar ? carsIn(titleText).length !== 1 : !GEN_RE.test(titleText);
      if (needBody) {
        const cert = posts.filter((p) => CAR_CERT_RE.test(p.title));
        const hinty = posts.filter((p) => !CAR_CERT_RE.test(p.title) && (CAR_HINT_TITLE_RE.test(p.title) || carsIn(p.title).length));
        const rest = posts.filter((p) => !cert.includes(p) && !hinty.includes(p));
        for (const p of [...cert, ...hinty, ...rest]) {
          if (texts.length >= AUTHOR_POST_READS || state.stopRequested) break;
          if ((ctx.authorPostReads || 0) >= AUTHOR_POST_READS_MAX) {
            if (!ctx.readCapLogged) log(`⚠ 이번 수집에서 작성자 글 열람이 ${AUTHOR_POST_READS_MAX}개를 넘어 더 열지 않습니다`, "err");
            ctx.readCapLogged = true;
            break;
          }
          ctx.authorPostReads = (ctx.authorPostReads || 0) + 1;
          try {
            const t = await ctx.naver.authorPostText(src.cafe, p);
            if (!t) continue;
            t.cert = CAR_CERT_RE.test(p.title);
            texts.push(t);
            const all = texts.map((x) => `${x.title}\n${x.body}\n${x.comments}`).join("\n");
            if (unknownCar) {
              const certCars = carsIn(texts.filter((x) => x.cert).map((x) => `${x.title}\n${x.body}`).join("\n"));
              if (certCars.length === 1) break;
              if (carsIn(all).length === 1 && texts.length >= 2) break;
            } else if (GEN_RE.test(all) || findModelYear(all)) break; // 세대·연식 근거를 찾으면 그만
          } catch (e) {
            if (e instanceof StopError || e instanceof BlockedError) throw e;
          }
        }
      }
      log(`${src.name}: 「${it.title}」 작성자(${it.writer.nick || "닉네임 모름"})의 다른 글 ${titles.length}개 제목${texts.length ? `, ${texts.length}개 본문·댓글` : ""} 확인`);
      asks.push({ key: it.key, needCar: it.needCar, title: it.title, menu: it.menu || "", carNow: judged.get(it.key).car_code, carHint: it.carHint, nick: it.writer.nick, authorTitles: titles, authorTexts: texts, comments: it.comments });
    } catch (e) {
      if (e instanceof StopError || e instanceof BlockedError) throw e;
      log(`${src.name} 작성자 글 확인 실패: ${e.message}`, "err");
    }
  }
  if (!asks.length) return;
  try {
    // AI 를 끈 수집이거나 AI 가 실패해도 아래 '작성자 글에 나온 차로 정하기'는 반드시 한다 (담당자 재지적 2026-11-14)
    let fixed = new Map();
    if (ctx.ai) {
      try {
        fixed = await ctx.ai.refineCars(asks);
      } catch (e) {
        log(`${src.name} AI 차종 재판정 실패 (작성자 글로 직접 정합니다): ${e.message}`, "err");
      }
    }
    let changed = 0;
    let dropped = 0;
    // AI 결과가 없는 글(AI 실패·빈 답)도 아래 '작성자 글에 나온 차' 확인을 하도록 모든 글을 돈다
    for (const a0 of asks) {
      const key = a0.key;
      const r = fixed.get(key) || {};
      const j = judged.get(key);
      if (!j) continue;
      if (r.other_brand) {
        j.relevant = false; // 타사 차 → 보고서에서 뺀다
        dropped++;
        const it = items.find((x) => x.key === key);
        log(`${src.name}: 「${it ? it.title : key}」 작성자의 다른 글로 보아 타사 차(${r.car_code || "현대차·제네시스 아님"}) → 제외`);
        continue;
      }
      if (r.car_code && r.car_code.trim() !== "-" && r.car_code !== j.car_code) {
        j.car_code = r.car_code;
        changed++;
        continue;
      }
      // AI 가 그래도 비워 두면: 작성자의 다른 글(제목·본문·댓글)에 나온 차가 한 종류뿐이면 그 차로 정한다
      // (담당자 지적 2026-10-22: 아이오닉 멤버스 cafeclip/1323002 — 작성자 이전 글로 아이오닉5(NE)가 분명한데 "-")
      if (!j.car_code || j.car_code.trim() === "-") {
        const a = asks.find((x) => x.key === key);
        const codes = state.carCodeList || parseCarCodes(state.settings.carCodes);
        const text = a ? [a.nick, ...(a.authorTitles || []), ...(a.authorTexts || []).map((t) => `${t.title}\n${t.body}\n${t.comments || ""}`)].join("\n") : "";
        let found = carFamiliesIn(text, codes); // 같은 차(차명) 기준
        if (found.length > 1 && a) {
          // 1) 계약·출고·인수 인증 글(제목·본문)에 나온 차가 한 종류면 그 차 (가장 확실한 근거)
          const certCars = carFamiliesIn((a.authorTitles || []).filter((t) => CAR_CERT_RE.test(t)).join("\n") + "\n" + (a.authorTexts || []).filter((t) => t.cert).map((t) => `${t.title}\n${t.body}`).join("\n"), codes);
          if (certCars.length === 1) found = certCars;
        }
        if (found.length > 1 && a) {
          // 2) 이 카페의 기본 차종에 해당하는 차가 하나만 나오면 그 차
          const hintFams = new Set(String(a.carHint || "").split("/").map((x) => x.trim()).filter(Boolean).map(carFamilyOf));
          const inHint = found.filter((f) => hintFams.has(f));
          if (inHint.length === 1) found = inHint;
        }
        if (found.length > 1 && a) {
          // 3) 작성자의 다른 글(제목·본문, 인증 글은 3배)에 가장 많이 나온 차가 절반을 넘으면 그 차
          const cnt = new Map();
          const add = (t, w) => {
            for (const f of carFamiliesIn(t, codes)) cnt.set(f, (cnt.get(f) || 0) + w);
          };
          for (const t of a.authorTitles || []) add(t, CAR_CERT_RE.test(t) ? 3 : 1);
          for (const t of a.authorTexts || []) add(`${t.title}\n${t.body}`, t.cert ? 3 : 1);
          const total = [...cnt.values()].reduce((x, y) => x + y, 0);
          const top = [...cnt.entries()].sort((x, y) => y[1] - x[1])[0];
          if (top && top[1] * 2 > total) found = [top[0]];
        }
        if (found.length === 1 && !(a && a.needCar && !text)) {
          // 세대 고르기: 카페 기본 차종 중 같은 차 → 연식이 보이면 코드표 적용 시기로 (예: 24년식 아이오닉6 → CE) → 글에 나온 그 차의 가장 최신 세대
          const fam = found[0];
          const hints = String((a && a.carHint) || "").split("/").map((x) => x.trim()).filter(Boolean);
          const same = hints.filter((h) => carFamilyOf(h) === fam);
          const famCodes = codes.map((c) => c.code).filter((c) => carFamilyOf(c) === fam && !/\//.test(c));
          const yr = findModelYear(text);
          const y = yr ? 2000 + +yr.slice(0, 2) : 0;
          const byYearIn = (list) => (y && list.length > 1 && state.codeYears ? list.filter((h) => (state.codeYears[h] || 0) <= y).sort((p, q) => (state.codeYears[q] || 0) - (state.codeYears[p] || 0))[0] : null);
          const pick = byYearIn(same) || same[0] || byYearIn(famCodes) || titleCarCodes(text, codes).find((c) => carFamilyOf(c) === fam) || famCodes[0];
          if (pick) {
            j.car_code = pick;
            changed++;
            log(`${src.name}: 「${a.title}」 작성자의 다른 글에 나온 차(${fam})로 차종을 ${pick} 로 정함`);
          }
        }
      }
    }
    log(`${src.name}: 차종을 모르거나 애매한 글 ${asks.length}건 작성자 글 확인 → ${changed}건 차종 코드 수정${dropped ? `, ${dropped}건 타사 차로 제외` : ""}`);
    // 그래도 못 정한 글은 기록에 남긴다 (담당자가 바로 확인할 수 있게)
    for (const a of asks) {
      const j = judged.get(a.key);
      if (j && j.relevant && (!j.car_code || j.car_code.trim() === "-")) log(`⚠ ${src.name}: 「${a.title}」 작성자 글 제목 ${(a.authorTitles || []).length}개·본문 ${(a.authorTexts || []).length}개를 봐도 차종을 정하지 못함 — 직접 확인 필요`, "err");
    }
  } catch (e) {
    log(`${src.name} 작성자 기반 차종 재판정 실패: ${e.message}`, "err");
  }
}

// 한 출처(카페 하나 또는 커뮤니티 하나)의 글 목록 → 후보 고르기 → 본문 읽기 → 판정 → 보고서 행
async function processSource(src, posts, readBody, ctx) {
  const { ai, range, settings, delays } = ctx;
  updateSource(src.key, { listed: posts.length, status: "후보 고르는 중" });
  if (!posts.length) {
    updateSource(src.key, { candidates: 0, read: 0, issues: 0, status: "완료 (기간 내 글 없음)" });
    return;
  }

  posts = posts.filter((p) => !isAttendancePost(p.title));
  if (!ctx.forceAdd) await recordDeliveryVotes(deliveryTitleVotes(src, posts)).catch((e) => log(`신차 출고 글 확인 실패: ${e.message}`, "err"));
  let candidates;
  const retry = ctx.retryPosts && ctx.retryPosts[src.key];
  if (retry) {
    candidates = posts; // 지난번에 건너뛴 글 다시 읽기: 이미 후보였던 글이므로 다시 고르지 않음
  } else if (ai) {
    const picked = await ai.triage(posts.map((p) => ({ key: p.articleId, source: src.name, title: p.title })));
    candidates = posts.filter((p) => picked.has(p.articleId));
  } else {
    candidates = posts.filter((p) => !excluded(p.title) && keywordHits(p.title).length && (src.kind === "cafe" || (mentionsBrand(p.title) && !communityNewsLike(p.title))));
  }
  updateSource(src.key, { candidates: candidates.length, status: `본문 확인 중 0/${candidates.length}` });

  const items = [];
  let read = 0;
  let passed = 0;
  for (const post of candidates) {
    if (state.stopRequested) throw new StopError("중지됨");
    try {
      const info = await readBody(post);
      read++;
      const ts = info.ts || (post.exact ? post.ts : null);
      if (ts && !inRange(new Date(ts), range)) continue; // 날짜만 알던 글이 실제로는 기간 밖
      items.push({
        key: post.articleId,
        source: src.name,
        carHint: src.car || "",
        menu: post.menu || info.board || "",
        needCar: src.kind === "cafe" && requiresCarBoard(src.cafe && src.cafe.id, post.menuId, post.menu),
        title: info.title || post.title,
        body: info.body || "",
        comments: info.comments || "",
        url: post.url,
        ts: ts || post.ts,
        writer: info.writer || null,
        views: info.views ?? post.views ?? null,
        ccount: info.ccount ?? post.ccount ?? null,
        via: info.via || "",
        images: info.images || [],
        keepNoCar: !!info.keepNoCar,
      });
    } catch (e) {
      if (e instanceof StopError || e instanceof BlockedError) throw e;
      if (e instanceof PassError) {
        passed++;
        log(`${src.name} 「${post.title}」 본문 확인 불가 → 패스 (${e.message}) ${post.url}`);
      } else log(`${src.name} ${post.url} 본문 읽기 실패: ${e.message}`, "err");
      // 건너뛴 글은 기록해 두었다가 [건너뛴 곳·글 다시 수집해서 합치기]로 그 글만 다시 읽는다 (담당자 요청 2026-11-18)
      if (state.cp) {
        state.cp.skipped = state.cp.skipped || [];
        if (!state.cp.skipped.some((x) => x.post.url === post.url)) {
          const { articleId, title, url, ts, exact, menu, menuId, views, ccount } = post;
          state.cp.skipped.push({ key: src.key, why: String(e.message || "").slice(0, 80), post: { articleId, title, url, ts, exact, menu, menuId, views, ccount } });
        }
      }
    }
    updateSource(src.key, { read, status: `본문 확인 중 ${read}/${candidates.length}${passed ? ` · 패스 ${passed}` : ""}` });
    if (src.kind === "cafe") await ctx.naverWait(delays.article);
    else await ctx.communityWait(delays.community);
  }

  updateSource(src.key, { status: "판정 중" });
  let added = 0;
  if (ai) {
    let judged = new Map();
    try {
      judged = await ai.classify(items);
    } catch (e) {
      log(`${src.name} AI 판정 실패(${e.message}) → 키워드로 대신 판정`, "err");
    }
    fixRetiredAe(src, items, judged);
    // 게시판 이름(예: '아이오닉5 정비')으로 먼저 정하고, 그래도 모르면 작성자의 다른 글로 추적 (담당자 지정 2026-11-14)
    applyBoardCars(src, items, judged);
    await noteNewDeliveries(src, items, judged);
    if (src.kind === "cafe") await refineUncertainCars(src, items, judged, ctx);
    else await carsFromImages(src, items, judged, ai);
    applyGenTags(src, items, judged);
    applyBoardCars(src, items, judged);
    for (const it of items) {
      const j = judged.get(it.key);
      let row;
      if (j) {
        if (!j.relevant && !ctx.forceAdd) continue;
        if (!j.relevant) log(`${src.name}: 「${it.title}」 AI 는 수집 대상이 아니라고 봤지만 담당자가 주소로 넣은 글이라 추가합니다 ${it.url}`);
        row = { car: j.car_code || (it.needCar ? "" : firstHint(it.carHint)) || "-", category: j.category || "품질", summary: j.summary || (ctx.forceAdd ? it.title : ""), highlight: !!j.highlight, harsh: !!j.harsh, safety: !!j.safety, leak: !!j.leak, year: j.model_year || findModelYear(`${it.title}\n${it.body}\n${it.comments || ""}`) };
      } else {
        const text = `${it.title}\n${it.body}`;
        const cat = keywordCategory(text) || (ctx.forceAdd ? "품질" : "");
        if (!cat) continue;
        const car = guessCarCode(text, parseCarCodes(settings.carCodes)) || boardCarCode(it.menu, it.carHint, text) || (it.needCar ? "" : firstHint(it.carHint)) || "-";
        row = { car, category: cat, summary: it.title, highlight: keywordHighlight(car, text, settings.highlights), byKeyword: true, year: findModelYear(`${text}\n${it.comments || ""}`) };
      }
      const fin = finalizeRow(row, it, src);
      if (!fin || !pushRow(fin)) continue;
      added++;
    }
  } else {
    const codes = parseCarCodes(settings.carCodes);
    for (const it of items) {
      const text = `${it.title}\n${it.body}`;
      const cat = keywordCategory(text) || (ctx.forceAdd ? "품질" : "");
      if (!cat) continue;
      if (src.kind !== "cafe" && !mentionsBrand(text) && !ctx.forceAdd) continue;
      const car = guessCarCode(text, codes) || (it.needCar ? "" : firstHint(it.carHint)) || "-";
      const fin = finalizeRow({ car, category: cat, summary: it.title, highlight: keywordHighlight(car, text, settings.highlights), byKeyword: true, year: findModelYear(`${text}\n${it.comments || ""}`) }, it, src);
      if (!fin || !pushRow(fin)) continue;
      added++;
    }
  }
  sortRows();
  renderResults();
  saveLastResult();
  updateSource(src.key, { issues: added, status: passed ? `완료 (본문 확인 불가 패스 ${passed})` : "완료" });
}

// 이어서 작성한 기존 행은 원래 순서 그대로 앞에, 이번 수집 행은 카페·커뮤니티 순서 → 게시 시각 순
// 엑셀은 항상 카페별로: 설정의 카페 순서 → 자동차 커뮤니티 순서 → (설정에 없는 이름은 처음 나온 순서) → 게시일 순
// 이어서 작성한 기존 행도 같은 카페 자리에 끼워 넣는다 (날짜별로 뒤에 붙이지 않음)
const nameKey = (t) => String(t || "").replace(/\s+/g, "").toLowerCase();
function sortRows() {
  const s = state.settings;
  const cafeIdx = new Map(s.cafes.map((c, i) => [nameKey(c.name || c.id), i]));
  const commIdx = new Map(s.communities.map((c, i) => [nameKey(c.name || c.url), 1000 + i]));
  const unknown = new Map();
  const orderOf = (r) => {
    const k = nameKey(r.community);
    if (cafeIdx.has(k)) return cafeIdx.get(k);
    if (commIdx.has(k)) return commIdx.get(k);
    if (!unknown.has(k)) unknown.set(k, 2000 + unknown.size);
    return unknown.get(k);
  };
  const day = (r) => (r.date ? new Date(r.date.getFullYear(), r.date.getMonth(), r.date.getDate()).getTime() : 0);
  const decorated = state.rows.map((r, i) => ({ r, i, o: orderOf(r) }));
  decorated.sort((a, b) => a.o - b.o || day(a.r) - day(b.r) || (a.r.ts || 0) - (b.r.ts || 0) || a.i - b.i);
  state.rows = decorated.map((x) => x.r);
}

// 같은 게시물(주소)이 이미 있으면 넣지 않는다 (처음 것만 남김)
function pushRow(row) {
  const key = urlKey(row.url);
  if (state.seenKeys.has(key)) return false;
  state.seenKeys.add(key);
  state.rows.push(row);
  return true;
}

// 지금까지 오전 보고서 PPT 로 쓴 글 (데일리 DB 그날 최종본 PPT, 최근 90일) → [{date, code, short, url}]
// 한 번 읽은 PPT 는 결과를 기억해 두고(pptIssueCache), 새로 생긴·바뀐 날만 읽는다 (담당자 지정 2026-12-16)
async function loadPptHistory(days = 90) {
  if (typeof DailyPpt === "undefined" || typeof PptRead === "undefined") return [];
  try {
    const since = DailyPpt.dateKey(new Date(Date.now() - days * 86400000));
    const list = (await DailyPpt.byDate()).filter((d) => d.date >= since && d.final);
    const { pptIssueCache = {} } = await chrome.storage.local.get("pptIssueCache");
    const next = {};
    const out = [];
    for (const d of list) {
      const f = d.final;
      let items = pptIssueCache[f.id];
      if (!items) {
        try {
          const det = await PptRead.read(await DailyPpt.bytesOf(f.id));
          items = det.map((x) => ({ code: x.code || "", short: x.short || String(x.title || "").replace(/^[^)]*\)\s*/, ""), url: x.url || "" }));
        } catch {
          items = [];
        }
      }
      next[f.id] = items;
      for (const it of items) out.push({ date: d.date, ...it });
    }
    await chrome.storage.local.set({ pptIssueCache: next }).catch(() => {});
    return out;
  } catch {
    return [];
  }
}

// 보고 필요 고르기 (네이버 카페 글만): 1인용 4~7건, 전체 8~14건 (담당자 지정 2026-12-16). AI 가 있으면 AI, 없거나 실패하면 키워드
// 지금까지 PPT 로 쓴 글(같은 주소)은 다시 고르지 않고, 많이 다룬 이슈보다 새 이슈 위주로
async function pickReports(cafeRows, ai, settings) {
  if (!cafeRows.length) return 0;
  const fixed = reportCountOf(settings); // 담당자가 정한 개수 (비우면 자동 추천)
  const range = fixed ? [fixed, fixed] : settings.collectMode === "solo" ? [4, 7] : [8, 14]; // 2026-12-28 담당자 지정: 1인용 7·전체 14까지
  if (fixed) log(`보고 필요 개수: 담당자 지정 ${fixed}건`);
  const hist = await loadPptHistory();
  const written = new Set(hist.map((h) => h.url && urlKey(h.url)).filter(Boolean));
  const pool = cafeRows.map((r, i) => ({ r, i })).filter((x) => !written.has(urlKey(x.r.url)));
  if (pool.length < cafeRows.length) log(`이미 PPT 로 작성한 글 ${cafeRows.length - pool.length}건은 보고 필요 후보에서 뺌`);
  const poolRows = pool.map((x) => x.r);
  let pickedPool;
  try {
    pickedPool = ai ? await ai.selectReports(poolRows, settings.priorityCars, { range, hist }) : keywordReportPick(poolRows, settings.priorityCars, { max: range[1], hist });
  } catch (e) {
    log(`AI 보고 필요 선정 실패(${e.message}) → 키워드로 대신 선정`, "err");
    pickedPool = keywordReportPick(poolRows, settings.priorityCars, { max: range[1], hist });
  }
  // 개수를 정해 뒀는데 모자라면 키워드 순으로 채움 (신차 이미지 유출 글은 보고 필요 아님)
  if (fixed) {
    const ok = (k) => !isLeakRow(poolRows[k]);
    pickedPool = new Set([...pickedPool].filter(ok));
    if (pickedPool.size < fixed) {
      const more = [...keywordReportPick(poolRows, settings.priorityCars, { max: poolRows.length, hist })].filter((k) => ok(k) && !pickedPool.has(k));
      for (const k of more) if (pickedPool.size < fixed) pickedPool.add(k);
      if (pickedPool.size < fixed) for (let k = 0; k < poolRows.length && pickedPool.size < fixed; k++) if (ok(k)) pickedPool.add(k);
    }
  }
  const picked = new Set([...pickedPool].map((k) => pool[k].i));
  cafeRows.forEach((r) => (r.report = false));
  picked.forEach((i) => (cafeRows[i].report = !isLeakRow(cafeRows[i]))); // 신차 이미지 유출은 보고 필요 아님
  cafeRows.forEach((r) => (r.aiReport = !!r.report)); // 자동 학습용: AI 가 고른 보고 필요
  log(`보고 필요 ${picked.size}건 선정`);
  return picked.size;
}

// 행이 네이버 카페 글인지 (불러온 엑셀처럼 kind 정보가 없으면 주소로 판단)
const isCafeRow = (r) => (r.kind ? r.kind === "cafe" : /cafe\.naver\.com|naver\.me/.test(r.url || ""));

// 지금 결과 표(또는 불러온 엑셀)에서 보고 필요 다시 고르기
$("#pickReports").addEventListener("click", async () => {
  if (state.running) return;
  const settings = state.settings;
  const rows = state.rows.filter(isCafeRow);
  if (!rows.length) {
    setSummary("보고 필요를 고를 네이버 카페 글이 없습니다.");
    return;
  }
  $("#pickReports").disabled = true;
  setSummary(`보고 필요 고르는 중… (네이버 카페 글 ${rows.length}건)`);
  try {
    const ai = settings.apiKey ? new AiClassifier(settings, log) : null;
    const n = await pickReports(rows, ai, settings);
    renderResults();
    await saveLastResult();
    setSummary(`보고 필요 ${n}건을 골랐습니다${ai ? ` (AI 비용 약 $${ai.costUsd().toFixed(3)})` : " (키워드 기준)"}. '엑셀 받기'로 G열 + 가 들어간 파일을 받으세요.`);
  } finally {
    $("#pickReports").disabled = false;
  }
});

// 엑셀 파일을 불러와 결과 표로 보기 (파일 이름 앞 날짜를 그대로 씀)
$("#viewFile").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  ev.target.value = "";
  if (!f || state.running) return;
  try {
    const rows = await ReportXlsx.read(new Uint8Array(await f.arrayBuffer()));
    if (!rows.length) throw new Error("이 파일에서 보고서 행을 찾지 못했습니다");
    state.rows = rows.map((r, i) => ({ ...r, ts: r.date ? r.date.getTime() : 0, kind: /cafe\.naver\.com|naver\.me/.test(r.url) ? "cafe" : "community", fromBase: true, baseIdx: i }));
    sortRows();
    const m = f.name.match(/^(\d{2})(\d{2})(\d{2})/);
    const [ch, cm] = cutoffHM(state.settings);
    const end = m ? new Date(2000 + +m[1], +m[2] - 1, +m[3], ch, cm) : new Date();
    state.range = { start: new Date(end.getTime() - 86400000), end };
    state.dbEntryId = "none"; // 불러온 엑셀은 데일리 DB 항목이 아님 (DB 를 덮어쓰지 않음)
    renderResults();
    await saveLastResult();
    setSummary(`불러온 엑셀: ${f.name} · ${rows.length}건 (노란색 ${rows.filter((r) => r.highlight).length}, 보고 필요 ${rows.filter((r) => r.report).length})`);
  } catch (e) {
    setSummary(`엑셀을 불러오지 못했습니다: ${e.message}`);
  }
});

// 근무일 보고서: 지난 보고서 이후 자동 수집한 회차(휴일 수집분 포함)를 하나로 합친다
// (같은 게시물은 처음 것만, 보고 필요는 합친 전체에서 다시 고름 (1인용 4~7건, 전체 8~14건))
async function buildWorkdayReport(ai, settings) {
  const { lastReportAt = 0 } = await chrome.storage.local.get("lastReportAt");
  const since = Math.max(lastReportAt, Date.now() - 10 * 86400000); // 처음이거나 오래 비었으면 최근 10일까지만
  const runs = (await dbList()).filter((e) => e.auto && !e.workdayReport && e.finishedAt > since).sort((a, b) => a.finishedAt - b.finishedAt);
  if (runs.length <= 1) return; // 이번 회차뿐이면 그대로
  state.rows = [];
  state.seenKeys = new Set();
  let idx = 0;
  for (const e of runs) for (const r of deserializeRows(e.rows)) pushRow({ ...r, fromBase: true, baseIdx: idx++ });
  state.range = { start: new Date(runs[0].range.start), end: new Date(runs[runs.length - 1].range.end) };
  log(`근무일 보고서: 자동 수집 ${runs.length}회 합본 (${fmtDateTime(state.range.start)} ~ ${fmtDateTime(state.range.end)}, ${state.rows.length}건)`);
  await pickReports(state.rows.filter(isCafeRow), ai, settings);
  sortRows();
  renderResults();
  await saveLastResult();
  await dbSave({
    id: `report-${Date.now()}`,
    startedAt: runs[0].startedAt,
    finishedAt: Date.now(),
    range: { start: state.range.start.getTime(), end: state.range.end.getTime() },
    count: state.rows.length,
    costUsd: runs.reduce((s, e) => s + (e.costUsd || 0), 0),
    model: settings.model,
    base: `근무일 합본 ${runs.length}회`,
    workdayReport: true,
    rows: serializeRows(state.rows),
  });
}

// ---------------------------------------------------------------------------
// 수집 이어하기 (담당자 요청 2026-10-20): 수집 중 15초마다 '어디까지 끝났는지 + 지금까지 결과'를 저장해 두고,
// 실패·중지·창 닫힘·컴퓨터 꺼짐 등으로 끝까지 못 마치면 다음에 남은 곳만 이어서 수집한다 (처음부터 다시 하지 않음)
// ---------------------------------------------------------------------------
async function saveCheckpoint(final = false) {
  if (!state.cp) return;
  const doneNow = [...sourceRows].filter(([, tr]) => /^완료/.test(tr.children[5].textContent)).map(([k]) => k);
  const done = [...new Set([...(state.cp.done || []), ...doneNow])];
  // 못 마친 곳의 이름·상태(이유)도 남겨 안내 상자에 보여 준다 (담당자 요청 2026-11-20)
  const sourceInfo = {};
  for (const [k, tr] of sourceRows) if (!done.includes(k)) sourceInfo[k] = { name: tr.children[0].textContent.trim(), status: tr.children[5].textContent.trim() };
  const cp = { ...state.cp, at: Date.now(), done, rows: serializeRows(state.rows), count: state.rows.length, skipped: state.cp.skipped || [], sourceInfo };
  if (final && cp.keys.every((k) => done.includes(k)) && !cp.skipped.length) {
    await chrome.storage.local.remove("runCheckpoint"); // 모두 끝남 → 이어서 할 것 없음
  } else {
    await chrome.storage.local.set({ runCheckpoint: cp });
  }
}

async function loadCheckpoint() {
  const { runCheckpoint: cp } = await chrome.storage.local.get("runCheckpoint");
  if (!cp || !cp.keys || !cp.range) return null;
  if (Date.now() - cp.at > 3 * 86400000) return null; // 사흘 지난 건 이어 하지 않음
  return cp;
}

async function renderResumeBox() {
  const box = $("#resumeBox");
  if (!box) return;
  const cp = state.running ? null : await loadCheckpoint();
  box.hidden = !cp;
  if (!cp) return;
  const left = cp.keys.filter((k) => !cp.done.includes(k)).length;
  const skipped = (cp.skipped || []).length;
  const parts = [left ? `건너뛰거나 못 마친 곳 ${left}곳` : "", skipped ? `건너뛴 글 ${skipped}건` : ""].filter(Boolean).join(" · ");
  $("#resumeText").textContent = `⚠ 지난 수집에서 ${parts}이 남았습니다 (${fmtDateTime(new Date(cp.startedAt))} 시작 · 기간 ${fmtDateTime(new Date(cp.range.start))} ~ ${fmtDateTime(new Date(cp.range.end))} · ${cp.keys.length}곳 중 ${cp.done.length}곳 완료 · 지금까지 ${cp.count || 0}건). 아래 버튼을 누르면 그 곳·글만 다시 수집해서 지금 결과에 중복 없이 합칩니다.`;
  // 어떤 곳·글을 왜 건너뛰었는지 목록 (담당자 요청 2026-11-20)
  const list = $("#resumeList");
  if (list) {
    list.textContent = "";
    const nameOf = (k) => {
      if (cp.sourceInfo && cp.sourceInfo[k] && cp.sourceInfo[k].name) return cp.sourceInfo[k].name;
      const c = (state.settings.cafes || []).find((x) => `cafe:${x.id}` === k);
      if (c) return c.name || c.id;
      const m = (state.settings.communities || []).find((x) => `comm:${x.url}` === k);
      return m ? m.name || m.url : k.replace(/^(cafe|comm):/, "");
    };
    for (const k of cp.keys.filter((k) => !cp.done.includes(k))) {
      const st = (cp.sourceInfo && cp.sourceInfo[k] && cp.sourceInfo[k].status) || "끝까지 못 마침";
      list.append(el("li", {}, el("b", { text: `🏷 ${nameOf(k)}` }), ` — 카페/커뮤니티 전체 · ${st}`));
    }
    for (const x of cp.skipped || []) {
      const p = x.post || {};
      list.append(
        el("li", {},
          el("b", { text: `📝 ${nameOf(x.key)}` }),
          ` 「${p.title || "(제목 없음)"}」 · 이유: ${x.why || "본문 확인 불가"} · `,
          el("a", { href: p.url, target: "_blank", text: p.url || "" })
        )
      );
    }
    list.hidden = !list.children.length;
  }
  $("#resumeRun").textContent = `💰 ↻ 건너뛴 ${[left ? `${left}곳` : "", skipped ? `글 ${skipped}건` : ""].filter(Boolean).join("·")} 다시 수집해서 합치기`;
}

async function resumeCollection() {
  const cp = await loadCheckpoint();
  if (!cp) return renderResumeBox();
  state.resume = cp;
  setRange(new Date(cp.range.start), new Date(cp.range.end));
  await runCollection();
}

async function runCollection() {
  if (state.running) return;
  const resume = state.resume || null;
  state.resume = null;
  const settings = state.settings;
  let range;
  try {
    range = resume ? { start: new Date(resume.range.start), end: new Date(resume.range.end) } : readRange();
  } catch (e) {
    setSummary(e.message);
    return;
  }
  let { cafes, communities } = pickedSources();
  if (resume) {
    // 이어하기: 지난번에 고른 곳 중 아직 못 끝낸 곳만
    const left = new Set(resume.keys.filter((k) => !resume.done.includes(k)));
    // 끝난 곳이라도 건너뛴 글이 있으면 그 글만 다시 읽는다
    for (const x of resume.skipped || []) if (!left.has(x.key)) left.add(x.key);
    cafes = (settings.cafes || []).filter((c) => left.has(`cafe:${c.id}`));
    communities = (settings.communities || []).filter((c) => left.has(`comm:${c.url}`));
  }
  if (!cafes.length && !communities.length && !resume) {
    setSummary("수집할 곳을 하나 이상 골라 주세요.");
    return;
  }
  // 네이버 카페를 수집하려는데 로그인이 풀려 있으면 시작하지 않고 강력하게 안내 (로그인되면 이어서 시작)
  if (cafes.length && !(await naverLoggedIn())) {
    log("⚠ 네이버 로그인이 풀려 있어 수집을 시작하지 않고 로그인을 기다립니다", "err");
    setSummary("🚨 네이버 로그인이 풀려 있습니다 — 로그인하면 수집을 시작합니다");
    const ok = await naverLoginGate({ auto: AUTO });
    if (!ok) {
      setSummary("네이버 로그인이 안 돼 있어 수집을 시작하지 않았습니다. 네이버에 로그인한 뒤 [수집 시작]을 눌러 주세요.");
      return;
    }
    log("네이버 로그인 확인 → 수집을 시작합니다");
  }
  const useAi = $("#useAi").checked && !!settings.apiKey;
  // 두 탭에서 동시에 수집하면 네이버에 두 배로 접속하고 서로 방해하므로 막는다
  const other = await otherRunActive();
  if (other) {
    const msg = `다른 탭에서 이미 수집 중입니다 (마지막 진행: ${fmtDateTime(new Date(other.at))} ${other.msg || ""}). 그 탭이 끝난 뒤 다시 시작해 주세요. 확장 아이콘을 누르면 수집 중인 탭으로 이동합니다.`;
    setSummary(msg);
    log(msg, "err");
    return;
  }

  state.running = true;
  state.stopRequested = false;
  state.dbEntryId = "none"; // 이번 수집은 끝날 때 새 DB 항목으로 저장 (그 전엔 DB 를 건드리지 않음)
  await runGuard(true);
  await loadLearned(); // 담당자 수정 사례를 최신으로
  // 이어서 작성: 기존 행을 먼저 넣고(중복은 처음 것만), 이번 수집 결과를 뒤에 붙인다
  state.rows = [];
  state.seenKeys = new Set();
  if (state.base) {
    state.base.rows.forEach((r, i) => pushRow({ ...r, fromBase: true, baseIdx: i, kind: r.kind && r.kind !== "base" ? r.kind : /cafe\.naver\.com|naver\.me/.test(r.url || "") ? "cafe" : "community", ts: r.ts || (r.date ? r.date.getTime() : 0) }));
  }
  if (resume) {
    // 지난번에 모은 결과(이어서 작성한 기존 행 포함)를 그대로 다시 넣는다
    for (const r of deserializeRows(resume.rows)) pushRow(r);
    if (resume.autoBaseUsed) state.autoBaseUsed = true;
    if (resume.baseLabel && !state.base) state.base = { label: resume.baseLabel, rows: [] };
  }
  const baseMsg = state.base ? `이어서 작성: ${state.base.label} ${state.base.rows.length}건 → 중복 뺀 ${state.rows.length}건 뒤에 붙입니다` : "";
  state.range = range;
  state.codeYears = codeStartYears(settings.carCodes);
  state.termPairs = parseTermReplacements(settings.terms);
  state.carCodeList = parseCarCodes(settings.carCodes);
  renderResults();
  $("#start").disabled = true;
  $("#stop").disabled = false;
  $("#download").disabled = true;
  $("#log").textContent = "";
  const startedAt = Date.now();
  $("#runTimes").hidden = false;
  $("#runTimes").textContent = `수집 시작 ${fmtDateTime(new Date(startedAt))}:${pad2(new Date(startedAt).getSeconds())} · 수집 중…`;
  log(`v${chrome.runtime.getManifest().version} 수집 시작: ${fmtDateTime(range.start)} ~ ${fmtDateTime(range.end)}, 카페 ${cafes.length}곳, 커뮤니티 ${communities.length}곳, ${useAi ? `AI(${settings.model})` : "키워드 모드"}`);
  if (baseMsg) log(baseMsg);
  setSummary("수집 중…");
  kakaoNotify(`🚀 ${AUTO ? "자동 " : WEB_RUN ? "웹 요청 " : ""}수집 시작${resume ? " (멈춘 곳부터 이어서)" : ""}\n${kakaoHm(new Date(startedAt))} 시작 · 기간 ${fmtDateTime(range.start)} ~ ${fmtDateTime(range.end)}\n카페 ${cafes.length}곳 · 커뮤니티 ${communities.length}곳${settings.collectMode === "solo" ? " · 1인용" : ""}`);

  const delays = DELAYS[settings.speed] || DELAYS.normal;
  const ai = useAi ? new AiClassifier(settings, log) : null;
  const isStopped = () => state.stopRequested;

  // 엑셀 행 순서: 설정에 적힌 카페 순서 → 커뮤니티 순서
  const cafeSources = cafes.map((c) => ({ kind: "cafe", key: `cafe:${c.id}`, name: c.name || c.id, car: c.car, cafe: c, order: settings.cafes.indexOf(c), requireCar: REQUIRE_CAR_CAFES.includes(c.id) }));
  const commSources = communities.map((c) => ({ kind: "community", key: `comm:${c.url}`, name: c.name || c.url, site: c, order: 1000 + settings.communities.indexOf(c), requireCar: true }));
  initSourceTable([...cafeSources, ...commSources]);
  if (resume) log(`지난 수집 이어하기: ${resume.keys.length}곳 중 끝난 ${resume.done.length}곳은 건너뛰고 남은 ${cafeSources.length + commSources.length}곳만 수집합니다 (지금까지 ${state.rows.length}건)`);
  state.cp = {
    startedAt: resume ? resume.startedAt : startedAt,
    range: { start: range.start.getTime(), end: range.end.getTime() },
    keys: resume ? resume.keys : [...cafeSources, ...commSources].map((x) => x.key),
    done: resume ? resume.done : [],
    auto: AUTO,
    autoBaseUsed: !!state.autoBaseUsed,
    baseLabel: state.base ? state.base.label : "",
    skipped: [], // 이번에 건너뛴 글 (다시 읽기에서 또 건너뛰면 다시 쌓임)
  };
  await saveCheckpoint();
  const cpTimer = setInterval(() => saveCheckpoint().catch(() => {}), 15000);

  const naver = new NaverCollector({ delays, log, isStopped });
  const community = new CommunityCollector({ delays, log, isStopped });
  const ctx = {
    ai,
    range,
    settings,
    delays,
    naver,
    authorLookups: 0,
    // 다시 읽을 건너뛴 글 (끝난 곳은 목록을 다시 읽지 않고 이 글만): { sourceKey: [post] }
    retryPosts: (() => {
      if (!resume) return null;
      const notDone = new Set(resume.keys.filter((k) => !resume.done.includes(k)));
      const m = {};
      for (const x of resume.skipped || []) if (!notDone.has(x.key)) (m[x.key] = m[x.key] || []).push(x.post);
      return Object.keys(m).length ? m : null;
    })(),
    naverWait: (r) => naver.wait(r),
    communityWait: (r) => community.wait(r),
  };

  const naverTask = async () => {
    if (!cafeSources.length) return;
    if (!(await checkLogin())) {
      for (const s of cafeSources) updateSource(s.key, { status: "건너뜀 (네이버 로그인 필요)", error: true });
      log("네이버 로그인이 안 돼 있어 카페 수집을 건너뜁니다", "err");
      return;
    }
    await naver.start();
    // 매일 같은 순서로 열지 않도록 카페 순서를 섞는다
    const order = shuffle(cafeSources);
    try {
      for (let i = 0; i < order.length; i++) {
        const src = order[i];
        updateSource(src.key, { status: "글 목록 읽는 중" });
        try {
          const retryList = ctx.retryPosts && ctx.retryPosts[src.key];
          const posts = retryList || (await naver.listCafe(src.cafe, range));
          log(retryList ? `${src.name}: 지난번에 건너뛴 글 ${posts.length}건 다시 읽기` : `${src.name}: 기간 내 글 ${posts.length}개`);
          await processSource(src, posts, (post) => naver.readArticle(post, src.cafe), ctx);
        } catch (e) {
          if (e instanceof StopError || e instanceof BlockedError) throw e;
          updateSource(src.key, { status: `실패: ${e.message}`, error: true });
          log(`${src.name} 실패: ${e.message}`, "err");
        }
        if (i < order.length - 1) {
          await naver.wait(delays.cafeGap);
          if ((i + 1) % delays.restEvery === 0) {
            log("잠깐 쉬는 중 (네이버 계정 보호)");
            await naver.wait(delays.rest);
          }
        }
      }
    } catch (e) {
      if (e instanceof BlockedError) {
        log(`⚠ ${e.message}`, "err");
        // 수집 도중 로그인이 풀렸으면 같은 경고 (사이렌 + 안내). 로그인하면 [남은 곳 이어서 수집]으로 이어 가면 됨
        if (/로그인/.test(e.message) && !(await naverLoggedIn())) {
          naverLoginGate({ auto: AUTO, reason: "수집 도중 네이버 로그인이 풀렸습니다. 로그인한 뒤 [남은 곳 이어서 수집]을 눌러 주세요." }).then(() => {});
        }
        for (const s of cafeSources) {
          const st = sourceRows.get(s.key).children[5].textContent;
          if (!/^완료|^실패/.test(st)) updateSource(s.key, { status: "건너뜀 (네이버 수집 중단)", error: true });
        }
        state.naverBlocked = e.message;
      } else if (!(e instanceof StopError)) {
        throw e;
      }
    } finally {
      await naver.finish();
    }
  };

  const communityTask = async () => {
    for (const src of commSources) {
      if (state.stopRequested) return;
      updateSource(src.key, { status: "글 목록 읽는 중" });
      try {
        const retryList = ctx.retryPosts && ctx.retryPosts[src.key];
        const posts = retryList || (await community.list(src.site, range));
        log(retryList ? `${src.name}: 지난번에 건너뛴 글 ${posts.length}건 다시 읽기` : `${src.name}: 기간 내 글 ${posts.length}개`);
        await processSource(src, posts, (post) => community.readArticle(src.site, post), ctx);
      } catch (e) {
        if (e instanceof StopError) return;
        updateSource(src.key, { status: `실패: ${e.message}`, error: true });
        log(`${src.name} 실패: ${e.message}`, "err");
      }
    }
  };

  state.naverBlocked = null;
  const results = await Promise.allSettled([naverTask(), communityTask()]);
  for (const r of results) if (r.status === "rejected") log(`오류: ${r.reason && r.reason.message}`, "err");

  for (const [key, tr] of sourceRows) {
    const st = tr.children[5].textContent;
    if (!/^완료|^실패|^건너뜀/.test(st)) updateSource(key, { status: state.stopRequested ? "중지됨" : st });
  }

  clearInterval(cpTimer);
  await saveCheckpoint(true).catch(() => {});
  state.cp = null;

  // 보고 필요: 이번에 수집한 네이버 카페 글 중 심각한 4~6개 (신차 우선, 단순 정보 공유 제외)
  // 보고 필요: 이어서 작성한 합본이면 기존 행까지 합친 전체 카페 글에서 다시 고름 (1인용 4~7건, 전체 8~14건) (기존 체크는 다시 정함)
  await pickReports(state.rows.filter((r) => (state.base ? isCafeRow(r) : r.kind === "cafe" && !r.fromBase)), ai, settings);

  sortRows();
  renderResults();
  await saveLastResult();
  state.costUsd = ai ? ai.costUsd() : 0;
  const finishedAt = Date.now();
  const mins = Math.round((finishedAt - startedAt) / 60000);
  const sec = (d) => `${fmtDateTime(d)}:${pad2(d.getSeconds())}`;
  $("#runTimes").textContent = `수집 시작 ${sec(new Date(startedAt))}  ·  수집 완료 ${sec(new Date(finishedAt))}  ·  소요 ${fmtDuration(finishedAt - startedAt)}`;
  log($("#runTimes").textContent);
  const costText = ai ? ` · AI 비용 약 $${state.costUsd.toFixed(2)} (입력 ${ai.usage.input + ai.usage.cacheRead + ai.usage.cacheWrite} / 출력 ${ai.usage.output} 토큰)` : "";
  const msg = `${state.stopRequested ? "중지됨" : "완료"}: 부정 이슈 ${state.rows.length}건 · ${mins}분${costText}${state.naverBlocked ? ` · ⚠ ${state.naverBlocked}` : ""}`;
  setSummary(msg);
  log(msg);
  await dbSave({
    id: `run-${finishedAt}`,
    startedAt,
    finishedAt,
    range: { start: range.start.getTime(), end: range.end.getTime() },
    count: state.rows.length,
    costUsd: state.costUsd,
    model: ai ? settings.model : "키워드",
    base: state.base ? state.base.label : "",
    stopped: state.stopRequested,
    blocked: state.naverBlocked || "",
    auto: AUTO,
    solo: settings.collectMode === "solo", // 1인용 수집 (안전 우려 모음은 그날 전체 엑셀 기준)
    rows: serializeRows(state.rows),
  });
  // 온라인 이슈 모니터링 시스템과 결과 맞춤 (hdsync.js · 설정에서 켠 경우만)
  if (typeof HdSync !== "undefined") await HdSync.send({ rows: state.rows, done: [...sourceRows].filter(([, tr]) => /^완료/.test(tr.children[5].textContent)).map(([k]) => k), range, stopped: state.stopRequested, log }).catch(() => {});
  await renderBaseOptions();
  renderResumeBox();
  await chrome.storage.local.set({
    lastRun: { at: Date.now(), count: state.rows.length, costUsd: state.costUsd, blocked: state.naverBlocked, stopped: state.stopRequested },
  });

  state.running = false;
  runGuard(false);
  updateSourceTotal(); // 합계 줄: 전체 수집 완료
  if (!state.stopRequested) Celebrate.ding(); // 수집 끝: 딩동댕 (담당자 요청 2026-11-02)
  $("#mergeBase").disabled = !state.base || !state.base.rows.length;
  $("#start").disabled = false;
  $("#stop").disabled = true;
  $("#download").disabled = false;

  if (AUTO) {
    if (!state.stopRequested) await chrome.storage.local.set({ lastAutoRangeEnd: range.end.getTime() });
    const off = settings.workdayReport ? dayOffReason(new Date(), settings) : "";
    if (off) {
      // 휴일: 수집만 해 두고 다음 근무일 아침 보고서에 합친다
      log(`오늘은 ${off} → 엑셀은 받지 않고 데일리 DB 에 저장했습니다. 다음 근무일 아침 보고서에 합쳐집니다.`);
      chrome.runtime.sendMessage({ type: "autoRunDone", count: state.rows.length, holiday: off }).catch(() => {});
      kakaoNotify(`${state.stopRequested ? "⏹ 휴일 수집 중지됨" : "✅ 휴일 수집 끝"} (${off})\n${kakaoHm(new Date(finishedAt))} 끝 · ${mins}분\n${kakaoCounts()}\n다음 근무일 아침 보고서에 합쳐집니다${state.naverBlocked ? `\n⚠ ${state.naverBlocked}` : ""}`);
    } else {
      let where = "";
      try {
        // 이전 기록을 이미 이어서 작성했으면 결과가 완성본이라 다시 합치지 않음
        if (settings.workdayReport && !state.autoBaseUsed) await buildWorkdayReport(ai, settings);
        where = await downloadReport(state.rows, state.range, false);
        await chrome.storage.local.set({ lastReportAt: finishedAt });
        log(`엑셀을 ${where}에 저장했습니다`);
        setSummary(`${$("#summary").textContent} · 엑셀을 ${where}에 저장했습니다`);
      } catch (e) {
        log(`엑셀 저장 실패: ${e.message}`, "err");
      }
      chrome.runtime.sendMessage({ type: "autoRunDone", count: state.rows.length, blocked: state.naverBlocked, where }).catch(() => {});
      kakaoNotify(`${state.stopRequested ? "⏹ 자동 수집 중지됨" : "✅ 자동 수집 끝"}\n${kakaoHm(new Date(finishedAt))} 끝 · ${mins}분\n${kakaoCounts()}\n${where ? "엑셀 저장 완료" : "⚠ 엑셀 저장 실패 — PC 확인"}${state.naverBlocked ? `\n⚠ ${state.naverBlocked}` : ""}`);
      if (where) savedAlert(where, true);
    }
  } else {
    kakaoNotify(`${state.stopRequested ? `⏹ ${WEB_RUN ? "웹 요청 " : ""}수집 중지됨` : `✅ ${WEB_RUN ? "웹 요청 " : ""}수집 끝`}\n${kakaoHm(new Date(finishedAt))} 끝 · ${mins}분\n${kakaoCounts()}${state.naverBlocked ? `\n⚠ ${state.naverBlocked}` : ""}`);
  }
}

// 글 주소로 한 건 직접 추가 (담당자 요청 2026-12-22): 수집에서 빠진 글을 열어 AI 로 판정해 지금 결과에 넣는다.
// 목록·제목 선별은 건너뛰고 그 글만 읽는다 ('건너뛴 글 다시 읽기'와 같은 길). AI 가 대상 아니라고 해도 담당자가 넣은 글이라 넣는다.
async function addPostByUrl(raw) {
  const url = String(raw || "").trim();
  if (state.running) return setSummary("수집 중에는 글을 추가할 수 없습니다. 수집이 끝난 뒤에 해 주세요.");
  if (!/^https?:\/\//i.test(url)) return setSummary("글 주소(https://…)를 넣어 주세요.");
  const settings = state.settings;
  state.seenKeys = new Set(state.rows.map((r) => urlKey(r.url)));
  if (state.seenKeys.has(urlKey(url))) return setSummary("이미 결과에 있는 글입니다.");
  const delays = DELAYS[settings.speed] || DELAYS.normal;
  const isStopped = () => state.stopRequested;
  let src;
  let post;
  let naver = null;
  let community = null;
  const cm = url.match(/cafe\.naver\.com\/([A-Za-z0-9_\-]+)\/(\d+)/i);
  if (/naver\.me\//i.test(url) || /cafe\.naver\.com\/(f-e|ca-fe)\//i.test(url)) return setSummary("네이버 카페 글은 'https://cafe.naver.com/카페주소/글번호' 모양의 주소를 넣어 주세요 (글의 'URL 복사' 주소).");
  if (cm) {
    const cafe = (settings.cafes || []).find((c) => String(c.id).toLowerCase() === cm[1].toLowerCase());
    if (!cafe) return setSummary(`설정의 카페 목록에 없는 카페입니다 (${cm[1]}). 설정 → 카페 목록에 넣은 뒤 다시 해 주세요.`);
    src = { kind: "cafe", key: `cafe:${cafe.id}`, name: cafe.name || cafe.id, car: cafe.car, cafe, order: settings.cafes.indexOf(cafe), requireCar: REQUIRE_CAR_CAFES.includes(cafe.id) };
    post = { articleId: cm[2], title: "", url: `https://cafe.naver.com/${cafe.id}/${cm[2]}`, ts: null, exact: false };
  } else {
    let site = (settings.communities || []).find((c) => {
      try {
        return new URL(c.url).hostname.replace(/^m\./, "www.") === new URL(url).hostname.replace(/^m\./, "www.") && communityAdapter(c.url).articleId(url);
      } catch {
        return false;
      }
    });
    // 설정에 없는 게시판이라도 같은 사이트(보배드림·클리앙·뽐뿌)면 그 글의 게시판으로 읽는다
    // (담당자 지적 2026-12-28: 보배드림 자유게시판 freeb 글이 설정엔 national 만 있어 추가 안 됨)
    if (!site) {
      const host = (h) => String(h || "").replace(/^m\./, "www.");
      let same = null;
      try {
        same = (settings.communities || []).find((c) => host(new URL(c.url).hostname) === host(new URL(url).hostname));
      } catch {
        same = null;
      }
      const known = /(^|\.)(bobaedream\.co\.kr|clien\.net|ppomppu\.co\.kr)$/i.test(new URL(url).hostname);
      const asSite = { name: same ? same.name : new URL(url).hostname, url: url.replace(/^https?:\/\/m\./i, "https://www.") };
      if ((same || known) && !communityAdapter(asSite.url).generic && communityAdapter(asSite.url).articleId(asSite.url)) {
        site = { ...asSite, order: same ? settings.communities.indexOf(same) : (settings.communities || []).length };
        log(`주소로 추가: 설정에 없는 게시판이라 그 글의 게시판으로 읽습니다 (${site.name})`);
      }
    }
    if (!site) return setSummary("보배드림·클리앙·뽐뿌 게시판 글 주소가 아닙니다 (글 주소를 그대로 넣어 주세요).");
    const ad = communityAdapter(site.url);
    const id = ad.articleId(url);
    src = { kind: "community", key: `comm:${site.url}`, name: site.name || site.url, site, order: 1000 + (site.order ?? settings.communities.indexOf(site)), requireCar: true };
    post = { articleId: id, title: "", url: ad.articleUrl(id), ts: null, exact: false };
  }
  const useAi = !!settings.apiKey;
  const ai = useAi ? new AiClassifier(settings, log) : null;
  state.running = true;
  state.stopRequested = false;
  $("#addUrlBtn").disabled = true;
  $("#start").disabled = true;
  setSummary(`글 1건 읽는 중… (${post.url})`);
  log(`주소로 한 건 추가: ${src.name} ${post.url}`);
  state.codeYears = state.codeYears || codeStartYears(settings.carCodes);
  state.termPairs = state.termPairs || parseTermReplacements(settings.terms);
  state.carCodeList = state.carCodeList || parseCarCodes(settings.carCodes);
  const before = state.rows.length;
  try {
    if (src.kind === "cafe") {
      if (!(await naverLoggedIn())) throw new Error("네이버 로그인이 풀려 있습니다. 로그인한 뒤 다시 해 주세요");
      naver = new NaverCollector({ delays, log, isStopped });
      await naver.start();
    } else community = new CommunityCollector({ delays, log, isStopped });
    const ctx = {
      ai,
      range: { start: new Date(0), end: new Date(8.64e15) }, // 기간과 상관없이 그 글
      settings,
      delays,
      naver,
      authorLookups: 0,
      retryPosts: { [src.key]: [post] }, // 제목 선별 없이 그 글만
      forceAdd: true,
      naverWait: (r) => (naver ? naver.wait(r) : Promise.resolve()),
      communityWait: () => Promise.resolve(),
    };
    const readBody = src.kind === "cafe" ? (p) => naver.readArticle(p, src.cafe) : (p) => community.readArticle(src.site, p);
    // 직접 넣은 글은 차종을 몰라도 '-' 로 넣음 (담당자가 채움)
    // 목록 제목이 없어 페이지 제목을 쓰므로 끝에 붙는 사이트 이름(" : 클리앙" 등)은 뗀다
    const cleanTitle = (t) => String(t || "").split(/\s+\|\s+/)[0].replace(/\s*[:|\-–]\s*(클리앙|보배드림|뽐뿌|네이버\s*카페|naver\s*cafe)[^:|]*$/i, "").trim();
    await processSource(src, [post], async (p) => {
      const info = await readBody(p);
      return { ...info, title: cleanTitle(info.title), keepNoCar: true };
    }, ctx);
    const added = state.rows.slice(before).length ? state.rows.length - before : 0;
    const row = state.rows.find((r) => urlKey(r.url) === urlKey(post.url));
    if (row) {
      row.manual = true;
      await saveLastResult();
      renderResults();
      $("#addUrl").value = "";
      setSummary(`✅ 추가했습니다: [${row.community}] 차종 ${row.car} · ${row.category} · ${row.summary}${row.car === "-" ? " — 차종을 알 수 없어 '-' 로 넣었습니다. 직접 채워 주세요" : ""}${ai ? ` (AI 비용 약 $${ai.costUsd().toFixed(3)})` : " (키워드 기준)"}`);
      log(`주소로 추가 완료: [${row.community}] ${row.car} · ${row.summary} ${row.url}`);
    } else setSummary(`추가하지 못했습니다${added ? "" : " (글을 읽지 못했거나 판정에서 빠짐 — 아래 기록을 확인해 주세요)"}.`);
  } catch (e) {
    setSummary(`추가하지 못했습니다: ${e.message || e}`);
    log(`주소로 추가 실패: ${e.message || e}`, "err");
  } finally {
    if (naver) await naver.finish().catch(() => {});
    state.running = false;
    $("#addUrlBtn").disabled = false;
    $("#start").disabled = false;
  }
}
$("#addUrlBtn").addEventListener("click", () => addPostByUrl($("#addUrl").value));
$("#addUrl").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addPostByUrl($("#addUrl").value);
});

$("#resumeRun").addEventListener("click", () => {
  $("#resumeBox").hidden = true;
  resumeCollection().catch((e) => {
    log(`오류: ${e.message}`, "err");
    kakaoNotify(`❌ 수집이 오류로 멈췄습니다 (${kakaoHm()})\n${String(e.message || e).slice(0, 100)}\nPC 에서 [이어서 수집] 해 주세요`);
    state.running = false;
    runGuard(false);
    $("#start").disabled = false;
    $("#stop").disabled = true;
  });
});
$("#resumeDrop").addEventListener("click", async () => {
  if (!confirm("지난 수집 이어하기 기록을 지울까요? (이미 저장된 데일리 DB·결과는 그대로 남습니다)")) return;
  await chrome.storage.local.remove("runCheckpoint");
  renderResumeBox();
});

$("#start").addEventListener("click", () => {
  const { cafes } = pickedSources();
  if (cafes.length > 25 && !AUTO) {
    // 전체 수집은 시간이 오래 걸린다는 안내만
    log(`카페 ${cafes.length}곳 수집은 30~60분 정도 걸립니다. 이 탭을 닫지 마세요.`);
  }
  runCollection().catch((e) => {
    log(`오류: ${e.message}`, "err");
    kakaoNotify(`❌ 수집이 오류로 멈췄습니다 (${kakaoHm()})\n${String(e.message || e).slice(0, 100)}\nPC 에서 [이어서 수집] 해 주세요`);
    state.running = false;
    runGuard(false);
    $("#start").disabled = false;
    $("#stop").disabled = true;
  });
});
$("#stop").addEventListener("click", () => {
  state.stopRequested = true;
  $("#stop").disabled = true;
  setSummary("중지하는 중… (지금까지 모은 결과로 정리합니다)");
});

$("#copyLog").addEventListener("click", async () => {
  const text = `부정 이슈 모니터링 ${chrome.runtime.getManifest().version}\n${$("#summary").textContent}\n${$("#log").textContent}`;
  try {
    await navigator.clipboard.writeText(text);
    $("#copyResult").textContent = "복사했습니다. 메신저 등에 붙여넣어 보내 주세요.";
  } catch {
    $("#copyResult").textContent = "복사하지 못했습니다. 기록을 직접 드래그해 복사해 주세요.";
  }
});

window.addEventListener("beforeunload", (e) => {
  if (state.running) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ---------------------------------------------------------------------------
// 명령 프롬프트: 현재 AI 에 보내는 프롬프트 보기 + 추가 지시사항 수정 (최종 업데이트 시각·이력)
// ---------------------------------------------------------------------------

async function renderLearned() {
  const list = await loadLearned();
  const { learnedUpdatedAt, pptLearnedUpdatedAt, pptLearned = [], pptExamples = [], pptPickLearned = [] } = await chrome.storage.local.get(["learnedUpdatedAt", "pptLearnedUpdatedAt", "pptLearned", "pptExamples", "pptPickLearned"]);
  const last = Math.max(learnedUpdatedAt || 0, pptLearnedUpdatedAt || 0);
  $("#learnedInfo").textContent =
    list.length || pptLearned.length || pptExamples.length || pptPickLearned.length
      ? `수집 ${list.length}건 · PPT ${pptLearned.length}건 · PPT 확정 예시 ${pptExamples.length}건 · 댓글·사진 선택 ${pptPickLearned.length}건${last ? ` · 최종 업데이트 ${fmtDateTime(new Date(last))}` : ""}`
      : "아직 없습니다. 결과 표나 PPT 미리보기에서 고치면 여기에 쌓입니다.";
  const box = $("#learnedList");
  box.textContent = "";
  // PPT 미리보기 수정 사례
  pptLearned.forEach((x, i) => {
    const ch = Object.entries(x.ch || {}).map(([k, [a, b]]) => `${({ title: "페이지 제목", code: "차종", spec: "제원", level: "불만 구분", progress: "경과", short: "요약표 내용", body: "본문 요약", reaction: "댓글 반응", duplicate: "신규/중복", region: "입고/운행지역", focus: "집중관리고객" })[k] || k} "${a}" → "${b}"`).join(" / ");
    box.append(
      el("div", { class: "item" },
        el("span", { class: "hint", text: `${fmtDateTime(new Date(x.at))} ` }),
        `📊 PPT [${x.cafe}] ${x.car}: ${ch}`,
        el("button", { class: "del", text: "삭제", title: "이 사례는 학습에서 뺍니다", onclick: async () => { const { pptLearned: all = [] } = await chrome.storage.local.get("pptLearned"); all.splice(i, 1); await chrome.storage.local.set({ pptLearned: all, pptLearnedUpdatedAt: Date.now() }); renderPrompt(); } })
      )
    );
  });
  // PPT 미리보기 카드 댓글·사진 선택 사례
  const PICK_TYPE = { video: "동영상", small: "작은 이미지", banner: "가로 배너형", tall: "세로로 긴 이미지", photo: "일반 사진" };
  pptPickLearned.forEach((x, i) => {
    const parts = [];
    if (x.comments) parts.push(`댓글 ${x.comments.ai.map((t) => `"${t}"`).join(", ") || "(없음)"} → ${x.comments.mine.map((t) => `"${t}"`).join(", ") || "(안 넣음)"}`);
    if (x.images) parts.push(`사진 ${x.images.count}장${x.images.removed.length ? ` · 뺌: ${x.images.removed.map((t) => PICK_TYPE[t] || t).join(", ")}` : ""}${x.images.added.length ? ` · 넣음: ${x.images.added.map((t) => PICK_TYPE[t] || t).join(", ")}` : ""}`);
    box.append(
      el("div", { class: "item" },
        el("span", { class: "hint", text: `${fmtDateTime(new Date(x.at))} ` }),
        `🖼 PPT 선택 [${x.cafe}] ${x.car}: ${parts.join(" / ")}`,
        el("button", { class: "del", text: "삭제", title: "이 사례는 학습에서 뺍니다", onclick: async () => { const { pptPickLearned: all = [] } = await chrome.storage.local.get("pptPickLearned"); all.splice(i, 1); await chrome.storage.local.set({ pptPickLearned: all, pptLearnedUpdatedAt: Date.now() }); renderPrompt(); } })
      )
    );
  });
  list.forEach((x, i) => {
    const line = learnLine(x).replace(/^- /, "") || `[${x.community}] 「${x.title}」 →`;
    const text = x.type === "delete" ? `🗑 [${x.community}] 「${x.title}」 → 보고서에서 뺌 (${x.car} · ${x.summary})` : `✏️ ${line}${x.ch && x.ch.report ? `${/→$/.test(line) ? "" : " /"} 보고 필요 ${x.ch.report[1] ? "추가" : "해제"}` : ""}`;
    box.append(
      el("div", { class: "item" },
        el("span", { class: "hint", text: `${fmtDateTime(new Date(x.at))} ` }),
        text,
        el("button", { class: "del", text: "삭제", title: "이 사례는 학습에서 뺍니다", onclick: async () => { const all = await loadLearned(); all.splice(i, 1); await saveLearned(all); renderPrompt(); } })
      )
    );
  });
}

// 담당자 규칙 (PPT 미리보기 카드 '수정 요청'에서 저장) · 본문 캡처 제외 문구
async function renderRules() {
  const { pptRules = [], captureExcludes = [] } = await chrome.storage.local.get(["pptRules", "captureExcludes"]);
  $("#rulesInfo").textContent = pptRules.length || captureExcludes.length ? `규칙 ${pptRules.length}개 · 캡처 제외 문구 ${captureExcludes.length}줄` : "아직 없습니다. 아래 칸에 직접 적어 추가하거나, PPT 미리보기 카드의 '✍ 수정 요청'에 적으면 여기에 쌓입니다.";
  const box = $("#rulesList");
  box.textContent = "";
  pptRules.forEach((x, i) => {
    box.append(
      el("div", { class: "item" },
        el("span", { class: "hint", text: `${fmtDateTime(new Date(x.at))} ` }),
        `📌 ${x.rule}`,
        el("span", { class: "hint", text: `  (요청: ${x.request}${x.car ? ` · ${x.car}` : ""})` }),
        el("button", { class: "del", text: "삭제", title: "이 규칙을 지웁니다", onclick: async () => { const { pptRules: all = [] } = await chrome.storage.local.get("pptRules"); all.splice(i, 1); await chrome.storage.local.set({ pptRules: all, pptLearnedUpdatedAt: Date.now() }); renderRules(); } })
      )
    );
  });
  captureExcludes.forEach((x, i) => {
    box.append(
      el("div", { class: "item" },
        el("span", { class: "hint", text: `${x.at ? fmtDateTime(new Date(x.at)) : ""} ` }),
        `✂ 본문 캡처 제외: "${x.text || x}"`,
        el("span", { class: "hint", text: x.url ? `  (${x.url.replace(/^https?:\/\//, "")})` : "" }),
        el("button", { class: "del", text: "삭제", title: "이 문구를 다시 캡처에 넣습니다", onclick: async () => { const { captureExcludes: all = [] } = await chrome.storage.local.get("captureExcludes"); all.splice(i, 1); await chrome.storage.local.set({ captureExcludes: all }); renderRules(); } })
      )
    );
  });
  box.hidden = !box.children.length; // 규칙이 없으면 빈 상자를 숨김 (담당자 요청 2026-11-20)
}
// 규칙 직접 추가 (담당자 요청 2026-11-20): 카드 수정 요청을 거치지 않고 바로 규칙·캡처 제외 문구를 넣는다 → 다음 PPT 작성부터 반영
$("#ruleAdd").addEventListener("click", async () => {
  const text = $("#ruleText").value.trim();
  if (!text) return $("#ruleText").focus();
  if ($("#ruleKind").value === "exclude") {
    const { captureExcludes: all = [] } = await chrome.storage.local.get("captureExcludes");
    const lines = text.split(/\n+/).map((t) => t.trim()).filter(Boolean);
    for (const t of lines) if (!all.some((x) => (x.text || x) === t)) all.unshift({ at: Date.now(), text: t, url: "", manual: true });
    await chrome.storage.local.set({ captureExcludes: all });
  } else {
    const { pptRules: all = [] } = await chrome.storage.local.get("pptRules");
    all.unshift({ at: Date.now(), rule: text, request: "직접 입력", car: "", cafe: "", url: "", manual: true });
    await chrome.storage.local.set({ pptRules: all, pptLearnedUpdatedAt: Date.now() });
  }
  $("#ruleText").value = "";
  renderRules();
  Celebrate.done($("#ruleAdd"), "✔ 추가됨");
});
$("#rulesMd").addEventListener("click", async () => {
  const { pptRules = [], captureExcludes = [] } = await chrome.storage.local.get(["pptRules", "captureExcludes"]);
  const d = new Date();
  const md = [
    `# 담당자 규칙 메모 (${fmtDateTime(d)} 받음)`,
    "",
    "PPT 미리보기 카드 '✍ 수정 요청'에서 저장한 규칙입니다. 다음 작성부터 AI 가 반드시 지킵니다.",
    "",
    "## 규칙",
    ...(pptRules.length ? pptRules.map((x) => `- ${x.rule}  \n  (${fmtDateTime(new Date(x.at))} · 요청: ${x.request}${x.car ? ` · ${x.car}` : ""}${x.url ? ` · ${x.url}` : ""})`) : ["- (없음)"]),
    "",
    "## 본문 캡처 제외 문구",
    ...(captureExcludes.length ? captureExcludes.map((x) => `- "${x.text || x}"${x.url ? ` (${x.url})` : ""}`) : ["- (없음)"]),
    "",
  ].join("\n");
  const name = `담당자규칙_${String(d.getFullYear()).slice(2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.md`;
  const where = await saveBytesFile(name, new TextEncoder().encode(md), "text/markdown");
  alert(`✅ 규칙 메모 저장 완료\n\n저장 위치: ${where}`);
});

$("#clearLearned").addEventListener("click", async () => {
  if (!confirm("자동 학습 메모(수집·PPT)를 모두 지울까요? (다음 판정·작성부터 담당자 수정 사례가 빠집니다)")) return;
  await saveLearned([]);
  await chrome.storage.local.set({ pptLearned: [], pptPickLearned: [], pptLearnedUpdatedAt: Date.now() });
  renderPrompt();
});

function renderPrompt() {
  renderRules();
  renderLearned().then(() => {
    $("#promptTriage").textContent = triageSystem(state.settings);
    $("#promptClassify").textContent = classifySystem(state.settings);
    $("#promptReport").textContent = reportSystem(state.settings.priorityCars, state.settings);
  });
  // PPT 문구 작성 프롬프트 (PPT·RAW 작성 탭 화면에서 가져옴)
  const pw = $("#pptFrame").contentWindow;
  if (pw && pw.PptLearn) pw.PptLearn.load().then(() => ($("#promptPpt").textContent = pw.PptLearn.system()));
  else $("#promptPpt").textContent = "PPT·RAW 작성 탭을 한 번 연 뒤 다시 보면 표시됩니다.";
  const s = state.settings;
  $("#customPrompt").value = s.customPrompt || "";
  $("#promptUpdated").textContent = s.customPromptUpdatedAt ? `최종 업데이트: ${fmtDateTime(new Date(s.customPromptUpdatedAt))}` : "아직 추가 지시사항 없음";
  $("#promptBuilt").textContent = `(기본 규칙 업데이트: ${PROMPT_BUILT_AT}${typeof PromptPack !== "undefined" && PromptPack.active() ? ` · 서버에서 받은 최신 묶음 ${PromptPack.active()}` : ""})`;
  $("#collectRules").textContent = COLLECT_RULES.map((r, i) => `${i + 1}. ${r}`).join("\n");
  $("#promptTriage").textContent = triageSystem(s);
  $("#promptClassify").textContent = classifySystem(s);
  $("#promptReport").textContent = reportSystem(s.priorityCars, s);
  const box = $("#promptHistory");
  box.textContent = "";
  for (const h of s.promptHistory || []) {
    box.append(el("div", { class: "item" }, el("b", { text: fmtDateTime(new Date(h.at)) }), `\n${h.text || "(비움)"}`));
  }
  if (!(s.promptHistory || []).length) box.append(el("div", { class: "hint", text: "이력이 없습니다." }));
}

$("#savePrompt").addEventListener("click", async () => {
  const text = $("#customPrompt").value.trim();
  const s = await loadSettings();
  if (text === (s.customPrompt || "").trim()) {
    $("#promptUpdated").textContent = "바뀐 내용이 없습니다.";
    return;
  }
  s.customPrompt = text;
  s.customPromptUpdatedAt = Date.now();
  s.promptHistory = [{ at: s.customPromptUpdatedAt, text }, ...(s.promptHistory || [])].slice(0, 50);
  await saveSettings(s);
  state.settings = s;
  draft = structuredClone(s);
  renderPrompt();
});

// ---------------------------------------------------------------------------
// 설정 화면
// ---------------------------------------------------------------------------

function textInput(obj, key, placeholder = "") {
  return el("input", { type: "text", value: obj[key] || "", placeholder, oninput: (e) => (obj[key] = e.target.value.trim()) });
}

function delButton(list, i, rerender) {
  return el("button", {
    class: "del",
    text: "삭제",
    onclick: () => {
      list.splice(i, 1);
      rerender();
    },
  });
}

let draft = null; // 저장 전 설정

function renderSettings() {
  const s = draft;
  $("#apiKey").value = s.apiKey || "";
  const sel = $("#model");
  sel.textContent = "";
  for (const m of MODELS) sel.append(el("option", { value: m.id, text: `${m.label} — 100만 토큰당 입력 $${m.price[0]} / 출력 $${m.price[1]}`, selected: m.id === s.model }));
  $("#autoRun").checked = !!s.autoRun;
  $("#autoRunTime").value = s.autoRunTime || "06:00";
  $("#kakaoOn").checked = !!s.kakaoOn;
  $("#kakaoManual").checked = !!s.kakaoManual;
  $("#kakaoRestKey").value = s.kakaoRestKey || "";
  $("#kakaoSecret").value = s.kakaoSecret || "";
  renderKakaoStatus();
  $("#cutoffTime").value = s.cutoffTime || "07:30";
  $("#rangeStartTime").value = s.rangeStartTime || s.cutoffTime || "07:30";
  $("#workdayReport").checked = s.workdayReport !== false;
  $("#collectOnHolidays").checked = s.collectOnHolidays !== false;
  $("#holidays").value = s.holidays || "";
  const days = String(s.workdays || "1,2,3,4,5").split(",").map((x) => +x);
  const box = $("#workdayBoxes");
  box.textContent = "";
  [1, 2, 3, 4, 5, 6, 0].forEach((d) => box.append(el("label", { class: "check", style: "display:inline-flex;margin:0 8px 0 0" }, el("input", { type: "checkbox", "data-day": d, checked: days.includes(d) }), "일월화수목금토"[d])));
  $("#speed").value = s.speed || "normal";
  $("#carCodes").value = s.carCodes || "";
  $("#keywords").value = s.keywords || "";
  $("#terms").value = s.terms || "";
  $("#fileName").value = s.fileName || "";
  renderSaveDir();
  renderSafetyDir();
  $("#priorityCars").value = s.priorityCars || "";
  renderCafeTable();
  renderCommunityTable();
  renderHighlightTable();
}

// 카페 순서 끌어서 바꾸기 (담당자 요청 2026-11-04): 왼쪽 ⠿ 손잡이를 잡고 원하는 줄 위·아래로 놓는다
let cafeDragFrom = -1;
function cafeDragRow(tr, i) {
  const handle = el("td", { class: "drag-handle", text: "⠿", title: "끌어서 순서 바꾸기" });
  handle.addEventListener("mousedown", () => (tr.draggable = true));
  tr.addEventListener("dragstart", (e) => {
    cafeDragFrom = i;
    tr.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(i));
  });
  tr.addEventListener("dragend", () => {
    tr.draggable = false;
    tr.classList.remove("dragging");
    for (const x of document.querySelectorAll("#cafeTable tr.drop-before, #cafeTable tr.drop-after")) x.classList.remove("drop-before", "drop-after");
  });
  tr.addEventListener("dragover", (e) => {
    if (cafeDragFrom < 0) return;
    e.preventDefault();
    const r = tr.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    tr.classList.toggle("drop-after", after);
    tr.classList.toggle("drop-before", !after);
  });
  tr.addEventListener("dragleave", () => tr.classList.remove("drop-before", "drop-after"));
  tr.addEventListener("drop", (e) => {
    e.preventDefault();
    const from = cafeDragFrom;
    cafeDragFrom = -1;
    if (from < 0) return;
    const r = tr.getBoundingClientRect();
    let to = i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
    const [moved] = draft.cafes.splice(from, 1);
    if (from < to) to--;
    delete moved._new; // 직접 옮긴 카페는 저장할 때 자동으로 다시 옮기지 않는다
    draft.cafes.splice(to, 0, moved);
    renderCafeTable();
    $("#saveResult").textContent = "순서를 바꿨습니다 — [저장]을 눌러 주세요";
  });
  return handle;
}

// 설정 제목 옆 총 개수 (담당자 요청 2026-11-13): "총 52곳 · 사용 49곳"
function showSourceTotals() {
  const put = (id, list) => {
    const n = list.length;
    const on = list.filter((x) => x.on !== false).length;
    const box = $(id);
    if (box) box.textContent = `총 ${n}곳${on !== n ? ` · 사용 ${on}곳` : ""}`;
  };
  put("#cafeTotal", draft.cafes || []);
  put("#commTotal", draft.communities || []);
}

function renderCafeTable() {
  showSourceTotals();
  const tbody = $("#cafeTable tbody");
  tbody.textContent = "";
  draft.cafes.forEach((c, i) => {
    const tr = el("tr", {});
    tbody.append(tr);
    tr.append(
        cafeDragRow(tr, i),
        el("td", {}, el("input", { type: "checkbox", checked: c.on !== false, onchange: (e) => { c.on = e.target.checked; showSourceTotals(); } })),
        el("td", {}, textInput(c, "name", "예: 팰리세이드 피플")),
        el("td", {}, textInput(c, "id", "예: allumpc")),
        el("td", {}, textInput(c, "car", "예: LX3 (여러 차종이면 비움)")),
        el("td", { style: "text-align:center" }, el("input", { type: "checkbox", checked: !!c.viaSearch, onchange: (e) => (c.viaSearch = e.target.checked) })),
        el("td", { style: "min-width:260px" }, textInput(c, "boards", "비우면 전체 · 예: 101, 31, 그룹:현대차 EV")),
        el("td", {}, delButton(draft.cafes, i, renderCafeTable))
    );
  });
}

function renderCommunityTable() {
  showSourceTotals();
  const tbody = $("#communityTable tbody");
  tbody.textContent = "";
  draft.communities.forEach((c, i) => {
    tbody.append(
      el(
        "tr",
        {},
        el("td", {}, el("input", { type: "checkbox", checked: c.on !== false, onchange: (e) => { c.on = e.target.checked; showSourceTotals(); } })),
        el("td", {}, textInput(c, "name", "예: 보배드림")),
        el("td", {}, textInput(c, "url", "https://…")),
        el("td", {}, delButton(draft.communities, i, renderCommunityTable))
      )
    );
  });
}

function renderHighlightTable() {
  const tbody = $("#highlightTable tbody");
  tbody.textContent = "";
  draft.highlights.forEach((h, i) => {
    tbody.append(
      el(
        "tr",
        {},
        el("td", {}, textInput(h, "car", "예: LX3")),
        el("td", {}, textInput(h, "topic", "예: 전동 시트 관련 불만")),
        el("td", {}, delButton(draft.highlights, i, renderHighlightTable))
      )
    );
  });
}

$("#addCafe").addEventListener("click", () => {
  draft.cafes.push({ name: "", id: "", car: "", on: true, _new: true });
  renderCafeTable();
});
$("#addCommunity").addEventListener("click", () => {
  draft.communities.push({ name: "", url: "", on: true });
  renderCommunityTable();
});
$("#addHighlight").addEventListener("click", () => {
  draft.highlights.push({ car: "", topic: "" });
  renderHighlightTable();
});

function readSettingsForm() {
  draft.apiKey = $("#apiKey").value.trim();
  draft.model = $("#model").value;
  draft.autoRun = $("#autoRun").checked;
  draft.autoRunTime = $("#autoRunTime").value || "06:00";
  draft.kakaoOn = $("#kakaoOn").checked;
  draft.kakaoManual = $("#kakaoManual").checked;
  draft.kakaoRestKey = $("#kakaoRestKey").value.trim();
  draft.kakaoSecret = $("#kakaoSecret").value.trim();
  draft.cutoffTime = $("#cutoffTime").value || "07:30";
  draft.rangeStartTime = $("#rangeStartTime").value || draft.cutoffTime;
  draft.workdayReport = $("#workdayReport").checked;
  draft.collectOnHolidays = $("#collectOnHolidays").checked;
  draft.holidays = $("#holidays").value;
  draft.workdays = [...document.querySelectorAll("#workdayBoxes input:checked")].map((x) => x.dataset.day).join(",") || "1,2,3,4,5";
  draft.speed = $("#speed").value;
  draft.carCodes = $("#carCodes").value;
  draft.keywords = $("#keywords").value;
  draft.terms = $("#terms").value;
  draft.fileName = $("#fileName").value.trim() || DEFAULT_SETTINGS.fileName;
  draft.priorityCars = $("#priorityCars").value.trim();
  // 카페 ID 에 주소 전체를 붙여넣은 경우 ID 만 남긴다
  for (const c of draft.cafes) {
    const m = String(c.id || "").match(/cafe\.naver\.com\/([A-Za-z0-9_\-]+)/);
    if (m) c.id = m[1];
  }
  draft.cafes = draft.cafes.filter((c) => c.id || c.name);
  // 새로 추가한 카페는 [저장] 때 같은 차종 카페 옆으로 (담당자 요청 2026-11-04). 끌어서 정한 순서는 그대로
  draft.cafes = regroupCafes(draft.cafes, draft.carCodes, true);
  for (const c of draft.cafes) delete c._new;
  draft.communities = draft.communities.filter((c) => c.url || c.name);
  draft.highlights = draft.highlights.filter((h) => h.car || h.topic);
}

async function ensureHostPermissions(communities) {
  const known = /(^|\.)(bobaedream\.co\.kr|clien\.net|ppomppu\.co\.kr)$/;
  const origins = [];
  for (const c of communities) {
    try {
      const u = new URL(c.url);
      if (!known.test(u.hostname)) origins.push(`${u.protocol}//${u.hostname}/*`);
    } catch {
      throw new Error(`커뮤니티 주소가 올바르지 않습니다: ${c.url}`);
    }
  }
  if (origins.length) {
    const ok = await chrome.permissions.request({ origins });
    if (!ok) throw new Error("새 커뮤니티 사이트 접근 권한을 허용해야 수집할 수 있습니다");
  }
}

$("#saveSettings").addEventListener("click", async () => {
  try {
    readSettingsForm();
    await ensureHostPermissions(draft.communities.filter((c) => c.on !== false));
    await saveSettings(draft);
    state.settings = structuredClone(draft);
    setIssueKeywords(state.settings.keywords);
    renderRangeDefaultLabel();
    renderSettings();
    renderPickList();
    updateAiInfo();
    updateAutoInfo();
    $("#saveResult").textContent = "저장했습니다 ✓";
    $("#saveResult").className = "hint ok";
  } catch (e) {
    $("#saveResult").textContent = e.message;
    $("#saveResult").className = "hint err";
  }
});

$("#resetSettings").addEventListener("click", () => {
  if (!confirm("카페·커뮤니티 목록, 키워드, 코드표, 노란색 항목을 처음 기본값으로 되돌릴까요? (API 키는 유지)")) return;
  const key = $("#apiKey").value.trim();
  draft = structuredClone(DEFAULT_SETTINGS);
  draft.apiKey = key;
  renderSettings();
  $("#saveResult").textContent = "기본값을 불러왔습니다. '설정 저장'을 눌러야 적용됩니다.";
  $("#saveResult").className = "hint";
});

$("#testKey").addEventListener("click", async () => {
  const out = $("#keyResult");
  out.textContent = "확인 중…";
  out.className = "hint";
  try {
    const key = $("#apiKey").value.trim();
    if (!key) throw new Error("API 키를 넣어 주세요");
    await new AiClassifier({ ...draft, apiKey: key, model: $("#model").value }, () => {}).ping();
    out.textContent = "정상입니다 ✓ ('설정 저장'을 눌러 주세요)";
    out.className = "hint ok";
  } catch (e) {
    let msg = e.message;
    if (e instanceof Anthropic.AuthenticationError) msg = "키가 올바르지 않습니다";
    else if (e instanceof Anthropic.PermissionDeniedError) msg = "이 키로는 사용할 수 없습니다 (권한 확인)";
    else if (e instanceof Anthropic.RateLimitError) msg = "요청 한도 초과 — 잠시 후 다시 시도";
    else if (e instanceof Anthropic.BadRequestError && /credit|balance/i.test(e.message)) msg = "크레딧이 부족합니다 (Billing 에서 충전)";
    out.textContent = `실패: ${msg}`;
    out.className = "hint err";
  }
});

// ---------------------------------------------------------------------------
// 시작
// ---------------------------------------------------------------------------

// 끊긴 수집이 남긴 수집용 창 정리 (다른 화면에서 수집 중이 아닐 때만)
async function cleanStrayWorker() {
  const { workerWinId } = await chrome.storage.local.get("workerWinId");
  if (!workerWinId || state.running || (await otherRunActive())) return;
  await chrome.windows.remove(workerWinId).catch(() => {});
  await chrome.storage.local.remove("workerWinId");
}

// 월간 실적 보고일 알림 (담당자 요청 2026-11-13): 매월 25일(주말·휴일이면 바로 전 근무일) 당일에
// ⑤ 월간 실적 보고 메뉴를 금색으로 반짝이며 "오늘 보고일" 표시, 그 달 보고서를 만들면 "✓ 작성 완료"
function monthlyReportDay(y, m, s) {
  const d = new Date(y, m - 1, 25);
  for (let i = 0; i < 15 && dayOffReason(d, s); i++) d.setDate(d.getDate() - 1);
  return d;
}
// 그 주 마지막 근무일 (주간 보고서 탭과 같은 기준: 보통 금요일, 금요일이 휴일이면 목요일)
function weeklyReportDay(d, s) {
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  let end = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 4);
  for (let i = 6; i >= 0; i--) {
    const x = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
    if (isWorkday(x, s)) { end = x; break; }
  }
  return end;
}
// 보고일 메뉴 표시 공통: 보고일이면 금색 반짝임 + "오늘 보고일", 메뉴를 눌러 확인하면 반짝임 끔(그날만), 만들었으면 "✓ 작성 완료"
function setDueTab(name, { isDue, done, dayKey, label }) {
  const tab = document.querySelector(`nav .tab.work[data-tab="${name}"]`);
  if (!tab) return;
  const seenKey = `dueSeen:${name}`;
  chrome.storage.local.get(seenKey).catch(() => ({})).then((r) => {
    const seen = r[seenKey] === dayKey;
    if (isDue && !tab.dataset.dueBound) {
      tab.dataset.dueBound = "1";
      tab.addEventListener("click", () => {
        if (!tab.classList.contains("due")) return;
        chrome.storage.local.set({ [seenKey]: ymdKey(new Date()) }).catch(() => {});
        tab.classList.remove("due");
        tab.classList.add("due-seen");
      });
    }
    tab.classList.toggle("due", isDue && !done && !seen);
    tab.classList.toggle("due-seen", isDue && !done && seen);
    tab.classList.toggle("due-done", isDue && done);
    let badge = tab.querySelector(".due-badge");
    if (isDue) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "due-badge";
        tab.append(badge);
      }
      badge.textContent = done ? "✓ 작성 완료" : "오늘 보고일";
      tab.title = done ? `오늘(${dayKey})은 ${label} 보고일 — 보고서를 만들었습니다` : `오늘(${dayKey})은 ${label} 보고일입니다`;
    } else {
      if (badge) badge.remove();
      tab.removeAttribute("title");
    }
  });
}
async function markMonthlyDue() {
  if (!state.settings) return;
  const now = new Date();
  const today = ymdKey(now);
  // 월간: 매월 25일(주말·휴일이면 바로 전 근무일)
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  // 일찍 보고로 보고일을 바꿔 두었으면 그 날 (월간 탭 ①의 보고일)
  const ov = await pptKv("readonly", (st) => st.get(`moDateOverride:${ym}`)).catch(() => null);
  const due = ov && /^\d{4}-\d{2}-\d{2}$/.test(ov) ? new Date(`${ov}T00:00`) : monthlyReportDay(now.getFullYear(), now.getMonth() + 1, state.settings);
  const hist = (await pptKv("readonly", (st) => st.get("moHistory")).catch(() => null)) || [];
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const moDone = hist.some((h) => h.ym === ym && (!h.uploaded || h.at >= startOfDay));
  // 보고일이 지났는데 작성·다운로드 안 한 달(지난달·이번 달)이 있으면 빨간 강한 효과 + D+N (담당자 지시 2026-11-20)
  let overdue = null;
  {
    const pm = now.getMonth() === 0 ? [now.getFullYear() - 1, 12] : [now.getFullYear(), now.getMonth()];
    for (const [yy, mm] of [pm, [now.getFullYear(), now.getMonth() + 1]]) {
      const k = `${yy}-${String(mm).padStart(2, "0")}`;
      const o = await pptKv("readonly", (st) => st.get(`moDateOverride:${k}`)).catch(() => null);
      const d = o && /^\d{4}-\d{2}-\d{2}$/.test(o) ? new Date(`${o}T00:00`) : monthlyReportDay(yy, mm, state.settings);
      if (ymdKey(d) < today && !hist.some((h) => h.ym === k)) {
        overdue = { m: mm, days: Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - d) / 86400000) };
        break;
      }
    }
  }
  const mt = document.querySelector('nav .tab.work[data-tab="monthly"]');
  if (mt) {
    mt.classList.toggle("overdue", !!overdue);
    let ob = mt.querySelector(".overdue-badge");
    if (overdue) {
      if (!ob) {
        ob = document.createElement("span");
        ob.className = "overdue-badge";
        mt.append(ob);
      }
      ob.textContent = `🚨 ${overdue.m}월 미작성 D+${overdue.days}`;
      mt.title = `${overdue.m}월 월간 실적 보고일이 ${overdue.days}일 지났는데 아직 작성·다운로드하지 않았습니다`;
    } else if (ob) ob.remove();
  }
  setDueTab("monthly", { isDue: today === ymdKey(due), done: moDone, dayKey: today, label: "월간 실적" });
  // 주간: 그 주 마지막 근무일, 그 주 보고서를 만들었으면 완료
  const wEnd = ymdKey(weeklyReportDay(now, state.settings));
  const { weeklyLastBuilt } = await chrome.storage.local.get("weeklyLastBuilt").catch(() => ({}));
  setDueTab("weekly", { isDue: today === wEnd, done: weeklyLastBuilt === wEnd, dayKey: today, label: "주간" });
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && (ch.moUpdatedAt || ch.weeklyLastBuilt)) markMonthlyDue();
});
setInterval(() => markMonthlyDue(), 10 * 60 * 1000); // 날짜가 바뀌어도 맞게

// 웹(모니터링 시스템 수집·결과 화면)에서 고친 노란색 · 보고 필요가 들어오면 지금 결과 표를 다시 그림 (hdbackup.js 가 lastResult 에 넣음)
chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area !== "local" || !ch.webEditsAt || state.running) return;
  const v = ch.webEditsAt.newValue;
  if (!v || String(v.id) !== String(state.dbEntryId)) return;
  const { lastResult } = await chrome.storage.local.get("lastResult");
  if (!lastResult || String(lastResult.dbEntryId) !== String(state.dbEntryId)) return;
  const byUrl = new Map(deserializeRows(lastResult.rows).map((r) => [r.url, r]));
  for (const r of state.rows) { const n = byUrl.get(r.url); if (n) { r.highlight = n.highlight; r.report = n.report; if (n.highlightOff) r.highlightOff = true; else delete r.highlightOff; } }
  renderResults();
  $("#autoSaved").textContent = `✓ 웹에서 고친 노란색·보고 필요 반영 ${new Date().toTimeString().slice(0, 8)}`;
});

// 다른 PC·웹에서 더 최근에 고친 추가 지시사항 · 학습 메모가 들어오면 (hdbackup.js) 이 화면의 기억도 바꿈 (예전 것으로 덮어쓰지 않게)
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !state.settings) return;
  const ns = ch.settings && ch.settings.newValue;
  if (ns && ns.customPromptUpdatedAt && ns.customPromptUpdatedAt !== state.settings.customPromptUpdatedAt) {
    Object.assign(state.settings, { customPrompt: ns.customPrompt, customPromptUpdatedAt: ns.customPromptUpdatedAt, promptHistory: ns.promptHistory });
    if (typeof draft !== "undefined" && draft) Object.assign(draft, { customPrompt: ns.customPrompt, customPromptUpdatedAt: ns.customPromptUpdatedAt, promptHistory: ns.promptHistory });
    if (!$("#tab-prompt").hidden) renderPrompt();
  }
  if (ch.learned) loadLearned().then(() => { if (!$("#tab-prompt").hidden) renderPrompt(); });
  // 웹 일일동향 설정에서 고친 칸이 들어오면 (수집 중에는 들어오지 않음) 이 화면 설정도 새로
  if (ch.webSettingsAt && ch.webSettingsAt.newValue && !state.running) {
    loadSettings().then((s) => {
      state.settings = s;
      draft = structuredClone(s);
      setIssueKeywords(s.keywords);
      renderSettings();
      renderPickList();
      updateAutoInfo();
      if (!$("#tab-prompt").hidden) renderPrompt();
      const w = ch.webSettingsAt.newValue;
      log(`웹 일일동향 설정에서 고친 칸을 반영했습니다 (${(w.keys || []).join(", ")}${w.by ? ` · ${w.by}` : ""})`);
    });
  }
});

(async function init() {
  $("#version").textContent = `v${chrome.runtime.getManifest().version}`;
  state.settings = await loadSettings();
  markMonthlyDue();
  setIssueKeywords(state.settings.keywords);
  await loadLearned();
  draft = structuredClone(state.settings);
  renderSettings();
  renderMode();
  renderPickList();
  updateAiInfo();
  updateAutoInfo();
  const r = defaultRange(new Date(), state.settings);
  setRange(r.start, r.end);
  renderRangeDefaultLabel();
  await checkLogin();
  await renderBaseOptions();
  const autoCp = AUTO ? await loadCheckpoint() : null;
  const autoResume = AUTO && autoCp && autoCp.auto && Date.now() - autoCp.at < 12 * 3600000;
  if (AUTO && !autoResume) {
    // 이 화면(같은 자동 수집 요청)으로 이미 자동 수집을 시작했으면 → 새로고침이므로 다시 수집하지 않고 보통 화면으로
    const { autoTokens = [], lastAutoStartAt = 0 } = await chrome.storage.local.get(["autoTokens", "lastAutoStartAt"]);
    const handled = AUTO_TOKEN ? autoTokens.includes(AUTO_TOKEN) : Date.now() - lastAutoStartAt < 20 * 3600000;
    if (handled) {
      AUTO = false;
      history.replaceState(null, "", location.pathname);
      log("이 화면의 자동 수집은 이미 끝났습니다. 새로고침해도 다시 수집하지 않습니다 (다시 하려면 [수집 시작]).");
    } else {
      await chrome.storage.local.set({ autoTokens: [AUTO_TOKEN || `none-${Date.now()}`, ...autoTokens].slice(0, 20), lastAutoStartAt: Date.now() });
    }
  }
  if (autoResume) {
    // 자동 수집이 중간에 멈췄던 경우: 처음부터 다시 하지 않고 남은 곳만 이어서
    log("지난 자동 수집이 중간에 멈춰서, 끝난 곳은 건너뛰고 남은 곳만 이어서 수집합니다");
    await sleep(3000);
    resumeCollection().catch((e) => {
      log(`오류: ${e.message}`, "err");
      kakaoNotify(`❌ 자동 수집(이어하기)이 오류로 멈췄습니다 (${kakaoHm()})\n${String(e.message || e).slice(0, 100)}`);
    });
  } else if (AUTO) {
    // 끝: 오늘 기준 시각(07:30)이 지났으면 그 시각, 아니면 지금 (기간을 07:30 ~ 07:30 으로 맞춤)
    const now = new Date();
    now.setSeconds(0, 0);
    const [ch, cm] = cutoffHM(state.settings);
    const cut = new Date(now.getFullYear(), now.getMonth(), now.getDate(), ch, cm, 0);
    const end = now >= cut && now - cut < 3 * 3600 * 1000 ? cut : now;
    const { lastAutoRangeEnd, lastReportAt = 0 } = await chrome.storage.local.get(["lastAutoRangeEnd", "lastReportAt"]);
    const prev = lastAutoRangeEnd ? new Date(lastAutoRangeEnd) : null;
    // 지난 자동 수집이 끝난 시각부터 이어서 (주말에 못 돌린 경우도 포함, 7일 넘게 비었으면 최근 24시간)
    let start = prev && end - prev <= 7 * 86400000 && prev < end ? prev : new Date(end.getTime() - 86400000);
    // 지난 보고 이후에 직접(또는 휴일 자동) 수집해 둔 데일리 DB 기록이 있으면 자동으로 이어서 작성:
    // 그 기록들을 합쳐 기준으로 쓰고, 그 기록이 끝난 시각 이후만 새로 수집 (주말에 미리 모은 것·고친 것 그대로)
    ({ start } = await autoPrior(start, end));
    const prior = state.autoBaseUsed ? [1] : [];
    setRange(start, end);
    log(`자동 수집을 시작합니다 (${fmtDateTime(start)} ~ ${fmtDateTime(end)}: ${prior.length ? "이전 수집 기록에 이어서" : "지난 자동 수집에 이어서"})`);
    await sleep(3000);
    $("#start").click();
  } else if (WEB_RUN && !(await webRunHandled(WEB_RUN))) {
    // 웹에서 고른 기간 그대로 · 수집할 곳은 이 화면에 저장된 선택 그대로 (새로고침해도 같은 요청을 다시 시작하지 않음)
    const ws = new Date(Number(params.get("ws"))), we = new Date(Number(params.get("we")));
    if (!(ws < we)) log("웹에서 보낸 수집 기간이 올바르지 않아 시작하지 않습니다", "err");
    else {
      // 웹에서 고른 '이어서 작성' 기록 · AI 판정 켜기/끄기 (1.10.196~)
      const wb = params.get("wb") || "";
      if (wb) {
        await renderBaseOptions();
        if ([...$("#baseSelect").options].some((o) => o.value === wb)) { $("#baseSelect").value = wb; renderBaseDd(); await onBaseChange(); }
        else log("웹에서 고른 '이어서 작성' 기록이 이 PC 데일리 DB 에 없어 새로 작성합니다", "err");
      }
      if (params.get("wai") === "0") { $("#useAi").checked = false; log("웹에서 AI 판정을 끄고 시작합니다 (키워드로만)"); }
      let ws2 = ws;
      // 이어서 작성 '없음': 자동 수집처럼 지난 보고 이후 모아 둔 기록(주말·공휴일)에 자동으로 이어서
      if (!wb) { try { ({ start: ws2 } = await autoPrior(ws, we)); } catch (e) { log(`이어 쓸 기록을 찾지 못해 새로 작성합니다 (${e.message || e})`, "err"); } if (!(ws2 < we)) ws2 = ws; }
      setRange(ws2, we); // 기간은 웹에서 고른 그대로 (이어 쓸 기록이 있으면 그 끝부터)
      log(`웹에서 수집을 시작합니다 (${fmtDateTime(ws)} ~ ${fmtDateTime(we)})${state.base ? ` · 이어서 작성: ${state.base.label} ${state.base.rows.length}건` : ""}`);
      await sleep(3000);
      $("#start").click();
    }
  } else if (WEB_ACT && !(await webRunHandled(WEB_ACT))) {
    await webAct().catch((e) => webActDone(`하지 못함: ${e.message || e}`));
  } else {
    await loadLastResult();
    await renderResumeBox();
    if (WEEKLY_AUTO) showTab("weekly");
    cleanStrayWorker().catch(() => {});
  }
})();

// 지난 보고 이후 모아 둔 기록(휴일 자동 수집 포함)을 기준으로 이어서 작성 · 새로 수집할 시작 시각을 돌려줌
// (자동 수집 · 웹 '수집 시작'에서 이어서 작성 '없음'일 때 같이 씀 · 담당자 요청 2027-01-02)
async function autoPrior(start, end) {
  const { lastReportAt = 0 } = await chrome.storage.local.get("lastReportAt");
  const since = Math.max(lastReportAt || 0, Date.now() - 10 * 86400000);
  const prior = (await dbList())
    // 지난 보고 이후의 휴일 자동 수집 기록은 모두 이어서 쓴다 (담당자 지적 2026-11-07:
    // 주말 자동 수집이 전날 휴일 수집에 이어 쓰지 않고 새로 수집함 → 토 수집에 일 수집을 붙이고, 월 보고서는 주말 기록 전부에 이어서.
    // 토·일이 따로 수집돼 있어도(예전 버전) 월요일에 둘 다 합친다. 같은 글은 나중 기록 우선)
    .filter((e) => e.finishedAt > since && (e.rows || []).length && !e.stopped && e.range && e.range.end <= end.getTime() && (e.range.end > start.getTime() || (e.auto && state.settings.workdayReport && !!dayOffReason(new Date(e.range.end), state.settings))))
    .sort((a, b) => a.finishedAt - b.finishedAt);
  if (prior.length) {
    const byKey = new Map();
    for (const e of prior) for (const r of deserializeRows(e.rows)) byKey.set(urlKey(r.url), r); // 같은 글은 더 나중 기록(고친 것) 우선
    const rows = [...byKey.values()];
    state.base = { label: `지난 보고 이후 수집 기록 ${prior.length}개(${prior.map((e) => `${fmtDateTime(new Date(e.range.start))}~${fmtDateTime(new Date(e.range.end))}`).join(", ")})`, rows };
    state.autoBaseUsed = true;
    // 기록들이 지난 자동 수집 끝부터 빈틈없이 이어져 있으면 마지막 기록 끝부터, 중간에 빈 기간이 있으면 그 빈 곳부터 다시 수집
    // (예: 일요일에 토 07:30~일 07:30 만 모아 두고 금 07:30~토 07:30 은 안 모았으면 금 07:30 부터. 겹치는 글은 모아 둔 것만 남김)
    let cover = start.getTime();
    let gap = null;
    for (const e of [...prior].sort((a, b) => a.range.start - b.range.start)) {
      if (e.range.start > cover + 60000) {
        gap = cover;
        break;
      }
      cover = Math.max(cover, e.range.end);
    }
    start = new Date(gap ?? cover);
    log(`이전 수집 기록 ${prior.length}개(${rows.length}건)를 자동으로 이어서 작성합니다: ${prior.map((e) => dbLabel(e)).join(" / ")}`);
    if (gap) log(`모아 둔 기록 사이에 빈 기간이 있어 ${fmtDateTime(new Date(gap))}부터 다시 수집합니다 (이미 모은 글은 모아 둔 것 그대로)`);
  }
  return { start, prior };
}
async function webActDone(result) {
  log(`웹 요청 결과: ${result}`);
  await chrome.storage.local.set({ webActResult: { id: WEB_ACT, result, at: Date.now() } });
  setTimeout(() => window.close(), 15000); // 웹 요청으로 연 탭은 잠시 뒤 닫음
}
async function webAct() {
  const op = params.get("wop"), runId = params.get("run"), url = params.get("url") || "";
  if (op === "weekly") {
    // 웹 '주간 보고서 만들기' (1.10.199~)
    showTab("weekly");
    const win = await frameReady(weeklyFrameWin, "WeeklyBridge", "weeklyReady");
    if (!win) return webActDone("주간 보고서 화면을 열지 못함");
    const date = params.get("wk") || "", keys = (params.get("keys") || "").split(",").filter(Boolean), off = (params.get("off") || "").split(",").filter(Boolean);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !keys.length) return webActDone("웹에서 보낸 주·글이 올바르지 않음");
    return webJob("weekly", win.WeeklyBridge, () => win.WeeklyBridge.webBuild({ date, keys, off }));
  }
  if (op === "monthly") {
    // 웹 '월간 실적 보고 만들기' (1.10.202~): 웹에서 고친 숫자·개요·이슈 그대로 (원하면 AI 로 쓰고 · 사이트 수치 새로 읽고) → 만들어 저장
    showTab("monthly");
    const win = await frameReady(monthlyFrameWin, "MonthlyBridge", "monthlyReady");
    if (!win) return webActDone("월간 실적 보고 화면을 열지 못함");
    const { webMoReq: req } = await chrome.storage.local.get("webMoReq");
    if (!req || req.id !== WEB_ACT || !/^\d{4}-\d{2}$/.test(req.ym || "")) return webActDone("웹에서 보낸 보고 월이 올바르지 않음");
    return webJob("monthly", win.MonthlyBridge, () => win.MonthlyBridge.webBuild(req));
  }
  const entry = (await dbList()).find((e) => e && String(e.id) === String(runId));
  if (!entry) return webActDone("그 수집 기록이 이 PC 데일리 DB 에 없음");
  state.rows = deserializeRows(entry.rows);
  state.range = { start: new Date(entry.range.start), end: new Date(entry.range.end) };
  state.dbEntryId = entry.id;
  renderResults();
  setSummary(`웹 요청: 데일리 DB ${dbLabel(entry)}`);
  if (op === "pick") {
    const rows = state.rows.filter(isCafeRow);
    if (!rows.length) return webActDone("보고 필요를 고를 네이버 카페 글이 없음");
    const ai = state.settings.apiKey ? new AiClassifier(state.settings, log) : null;
    const n = await pickReports(rows, ai, state.settings);
    renderResults();
    await saveLastResult();
    await syncDbEntry();
    return webActDone(`보고 필요 ${n}건을 다시 골랐어요${ai ? ` (AI 약 $${ai.costUsd().toFixed(3)})` : " (키워드 기준)"}`);
  }
  if (op === "ppt") {
    // 웹 'PPT·RAW 작성 시작' (1.10.197~): 이 기록의 G열 + 글로 캡처·요약 → PPT·RAW·일일동향 저장 · 진행은 웹에 실시간
    showTab("ppt");
    const win = await frameReady(pptFrameWin, "PptBridge", "pptReady");
    if (!win) return webActDone("PPT·RAW 작성 화면을 열지 못함");
    if (win.PptBridge.isBusy()) return webActDone("이미 PPT 작성 중");
    await sendPptSource();
    return webJob("ppt", win.PptBridge, () => win.PptBridge.webStart());
  }
  if (op === "addUrl") {
    const before = state.rows.length;
    await addPostByUrl(url);
    const row = state.rows.find((r) => urlKey(r.url) === urlKey(url));
    if (state.rows.length > before && row) { await syncDbEntry(); return webActDone(`추가했어요: [${row.community}] ${row.car} · ${row.summary}`.slice(0, 80)); }
    return webActDone(String($("#summary").textContent || "추가하지 못함").slice(0, 80));
  }
  return webActDone("알 수 없는 요청");
}

async function frameReady(getWin, bridge, flag) {
  for (let i = 0; i < 60; i++) {
    const w = getWin();
    try { if (w && w[bridge] && w[flag]) return w; } catch {}
    await sleep(500);
  }
  return null;
}
// 웹 요청 작업(PPT·주간): 진행을 6초마다 웹에 · 끝나면 결과를 알림
async function webJob(kind, bridge, run) {
  state.webPpt = true;
  state.webJob = bridge;
  clearTimeout(liveRunTimer);
  const id = `${kind}-${WEB_ACT}`;
  const save = (running) => { let v = { msg: "", done: 0, total: 0, items: [] }; try { v = bridge.live(); } catch {} chrome.storage.local.set({ liveRun: { id, kind, at: Date.now(), running, done: v.done, total: v.total, msg: v.msg, items: v.items, range: null, sources: [], rows: [] } }).catch(() => {}); };
  save(true);
  const t = setInterval(() => save(true), 6000);
  let r;
  try { r = await run(); } catch (e) { r = { ok: false, msg: e.message || String(e) }; } finally { clearInterval(t); }
  save(false);
  state.webJob = null;
  return webActDone(`${r.ok ? (r.stopped ? "중지함: " : "") : "못 함: "}${r.msg}`.slice(0, 80));
}
// PPT 작성이 끝나면 그날 일일동향 엑셀 리스트를 지난 파일에 이어 자동 저장 (담당자 요청 2027-01-02 · ppt 화면이 부름)
window.autoDtrend = async (date) => {
  if (!$("#dtrendFrame").getAttribute("src")) $("#dtrendFrame").setAttribute("src", "ppt/dtrend.html");
  const w = await frameReady(() => { try { return $("#dtrendFrame").contentWindow; } catch { return null; } }, "DtBridge", "dtReady");
  if (!w) return "일일동향 화면을 열지 못함";
  const r = await w.DtBridge.autoBuild(date);
  log(`일일동향 엑셀 자동 저장: ${r}`);
  return r;
};
async function webRunHandled(id) {
  const { autoTokens = [] } = await chrome.storage.local.get("autoTokens");
  if (autoTokens.includes(id)) return true;
  await chrome.storage.local.set({ autoTokens: [id, ...autoTokens].slice(0, 20) });
  return false;
}
// 웹에서 '중지'를 누르면 (백그라운드가 전해 줌): 지금까지 모은 결과로 정리
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "webStop" && state.running && !state.stopRequested) { log("웹에서 중지를 눌렀습니다"); $("#stop").click(); }
  else if (msg && msg.type === "webStop" && state.webJob) { try { if (state.webJob.isBusy()) { log("웹에서 작성 중지를 눌렀습니다"); state.webJob.stop(); } } catch {} }
});

// 웹에서 뺀 글 → 학습 메모('이런 글은 넣지 않는다')에 넣기 (백그라운드엔 학습 코드가 없어 이 화면이 함)
async function webLearnFlush() {
  const { webLearnEdit: qe = [] } = await chrome.storage.local.get("webLearnEdit");
  if (qe.length) { await chrome.storage.local.remove("webLearnEdit"); await learnEditRows(deserializeRows(qe)).catch(() => {}); log(`웹에서 고친 글 ${qe.length}건(노란색·보고 필요)을 학습 메모에 넣었습니다`); }
  const { webLearnDelete: q = [] } = await chrome.storage.local.get("webLearnDelete");
  if (!q.length) return;
  await chrome.storage.local.remove("webLearnDelete");
  await learnDelete(deserializeRows(q)).catch(() => {});
  log(`웹에서 뺀 글 ${q.length}건을 학습 메모에 넣었습니다`);
}
setTimeout(() => webLearnFlush(), 5000);
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ((ch.webLearnDelete && ch.webLearnDelete.newValue) || (ch.webLearnEdit && ch.webLearnEdit.newValue))) webLearnFlush(); });

// 화면을 열 때 한 번 (결과 표에서 고친 것 등도 웹 '안전 우려 게시글 모음'에 반영)
setTimeout(() => saveWebSafety(), 20000);
