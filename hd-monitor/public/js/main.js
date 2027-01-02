// 앱 뼈대: 로그인 확인 → 사이드바·상단바 → 화면 전환(#/주소)
import { createBackend, IS_DEMO } from "./backend.js";
import { askInstallOnce } from "./install.js";
import { scrollHints } from "./scroll-hint.js";
import { pullRefresh } from "./pull-refresh.js";
import { $, $$, h, esc, toast, dayKey, ROLE, setCafeNames, setCafeBook, chIcon, CH_IMG, badLogCount, statusState, ITYPE, ITYPE_ORDER, ITYPE_SUB } from "./ui.js";

// ── 알림 소리 (사이렌·카톡): 휴대폰은 화면을 한 번 누르기 전엔 소리를 막으므로, 첫 터치 때 소리 없이 한 번 재생해 '허용'을 받아 두고 같은 재생기를 계속 씀 ──
const SFX = {};
// 허용 받기용 '무음' 소리 (0.05초 · 진짜 알림음으로 허용을 받으면 일부 폰에서 음소거가 늦게 걸려 첫 터치 때 소리가 새어 나왔음)
const SILENT = (() => {
  const n = 400, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true);
  b.fill(128, 44); // 8비트 무음
  let bin = ""; b.forEach((x) => (bin += String.fromCharCode(x)));
  return `data:audio/wav;base64,${btoa(bin)}`;
})();
function sfxRegister(key, make) { SFX[key] ||= { make }; }
function sfxPlay(key, make, vol = 1) {
  const o = (SFX[key] ||= { make });
  o.src ||= o.make();
  if (!o.el) o.el = new Audio(o.src);
  if (o.el.src !== o.src) o.el.src = o.src; // 무음으로 허용 받은 같은 재생기에 진짜 알림음을 넣어 재생
  o.el.muted = false; o.el.volume = vol;
  try { o.el.currentTime = 0; } catch {}
  const p = o.el.play();
  // 브라우저가 막으면 다음 클릭·터치 때 다시 허용 받도록 (한 번 허용 받은 걸로 끝내지 않음)
  p?.catch?.(() => { o.ok = false; });
  return p;
}
let sfxSpoke = false;
function sfxUnlock() {
  for (const o of Object.values(SFX)) {
    if (o.ok) continue;
    o.ok = true;
    try {
      o.el ||= new Audio();
      if (o.el.paused) { // 재생 중인 알림음은 건드리지 않음
        o.el.src = SILENT; o.el.muted = true; o.el.volume = 0;
        const p = o.el.play();
        const done = () => { try { o.el.pause(); } catch {} o.el.muted = false; o.el.volume = 1; };
        p?.then ? p.then(done).catch(done) : done();
      }
    } catch {}
  }
  if (!sfxSpoke) { sfxSpoke = true; try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch {} }
}
for (const ev of ["pointerdown", "mousedown", "click", "touchend", "keydown"]) document.addEventListener(ev, sfxUnlock, { capture: true, passive: true });
import { renderLogin, renderPending } from "./views/login.js";
import { categoriesFor } from "./shared/classify.js";
const toMs = (v) => (v?.toMillis ? v.toMillis() : v?.toDate ? v.toDate().getTime() : v ? new Date(v).getTime() : 0);

const store = { be: null, me: null, settings: null, live: { items: [] }, status: {}, today: null, listeners: new Set() };
store.emit = (ev) => store.listeners.forEach((f) => f(ev));
store.isAdmin = () => store.me?.role === "admin";
store.isEditor = () => ["admin", "editor"].includes(store.me?.role);

const VIEWS = {
  dashboard: () => import("./views/dashboard.js"),
  posts: () => import("./views/posts.js"),
  settings: () => import("./views/settings.js"),
  users: () => import("./views/users.js"),
  me: () => import("./views/me.js"),
  daily: () => import("./views/daily.js"),
  collect: () => import("./views/collect.js"),
  dtlist: () => import("./views/dtlist.js"),
  dset: () => import("./views/dset.js"),
  prompt: () => import("./views/prompt.js"),
  pptraw: () => import("./views/pptraw.js"),
  weekly: () => import("./views/weekly.js"),
  monthly: () => import("./views/monthly.js"),
};

const theme = (() => { try { return localStorage.getItem("hdmon-theme"); } catch { return null; } })();
if (theme) document.documentElement.dataset.theme = theme;

function bgFx() {
  if (!$(".bg-fx")) document.body.prepend(h(`<div class="bg-fx"><div class="grid"></div><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div></div>`));
}

// 새로 열기: 같은 화면을 새 주소로 다시 엶 (아이폰 홈 화면 앱은 단순 reload 뒤 멈추는 경우가 있어)
const freshOpen = () => location.replace(`/?r=${Date.now()}${IS_DEMO ? "&demo" : ""}${location.hash || "#/dashboard"}`);
async function boot() {
  bgFx();
  // 시작 중 표시 + 8초 넘게 화면이 안 뜨면 '다시 열기'
  const ld = h(`<div class="boot-load" id="bootLoad"><div class="bl-spin"></div><div class="bl-t">불러오는 중…</div><button class="btn sm" id="blRetry" hidden>다시 열기</button></div>`);
  document.body.append(ld);
  setTimeout(() => { if (ld.isConnected) { ld.querySelector(".bl-t").textContent = "불러오는 데 오래 걸려요"; const b = ld.querySelector("#blRetry"); b.hidden = false; b.onclick = freshOpen; } }, 8000);
  if (IS_DEMO) document.body.append(h(`<div class="demo-flag">DEMO · 예시 데이터</div>`));
  try {
    store.be = await createBackend();
  } catch (e) {
    document.body.append(h(`<div class="empty"><div class="big">⚙️</div>Firebase 설정을 불러오지 못했습니다.<br>Firebase Hosting 에 배포된 주소로 접속해 주세요.<br><small>${esc(e.message)}</small></div>`));
    return;
  }
  store.be.onAuth(async (user) => {
    cleanupShell();
    if (!user) { renderLogin(document.body, store); return fitBrand(); }
    // 내 정보 불러오기 (모바일·서버 깨어나는 중엔 가끔 실패 → 몇 번 다시 시도)
    let err;
    store.me = null;
    for (let t = 0; t < 3; t++) {
      try { store.me = await store.be.me(store.pendingProfile || {}); err = null; break; } catch (e) { err = e; if (t < 2) await new Promise((r) => setTimeout(r, 1200 * (t + 1))); }
    }
    if (err) {
      toast(`로그인 정보를 불러오지 못했어요. 다시 로그인해 주세요 (${err.message})`, "err", 6000);
      // 로그인된 채로 로그인 화면만 보이면, 다시 눌러도 아무 일도 안 일어나던 문제 → 로그아웃해서 다시 로그인되게
      try { await store.be.signOut(); } catch {}
      return;
    }
    if (store.me.status !== "active") return renderPending(document.body, store);
    await startShell();
    presence();
    pushGuard().catch(() => {});
    versionWatch();
    idleCalm();
    badgeClear();
    scrollHints();
    pullRefresh();
    if (!IS_DEMO) askInstallOnce();
  });
}

// 접속 표시 (사용자 관리의 녹색·빨간 점): 화면이 열려 있는 동안 2분마다 + 다시 볼 때 기록
function presence() {
  if (!store.be.ping) return;
  let last = 0;
  const beat = (force) => { if (!force && Date.now() - last < 60e3) return; last = Date.now(); Promise.resolve(store.be.ping()).catch(() => {}); };
  beat(true);
  const t = setInterval(() => beat(true), 2 * 60e3);
  const onVis = () => { if (!document.hidden) beat(); };
  document.addEventListener("visibilitychange", onVis);
  shellSubs.push(() => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); });
}

let shellSubs = [];
function cleanupShell() {
  $("#bootLoad")?.remove();
  shellSubs.forEach((f) => f && f());
  shellSubs = [];
  $(".app")?.remove();
  $(".auth")?.remove();
}

async function startShell() {
  store.settings = await store.be.getSettings();
  setCafeNames(store.settings.favCafes, store.settings.favYoutube);
  await store.be.getCafeBook?.().then(setCafeBook).catch(() => {});
  const app = h(`<div class="app">
    <aside class="sidebar">
      <div class="brand"><span class="brand-logo-wrap"><img class="brand-logo" src="/img/hyundai-logo-white.png?v=2" alt="HYUNDAI"></span><div class="brand-text"><b>Intelligence Monitoring</b><span>HYUNDAI · GENESIS</span></div></div>
      <nav class="nav" id="nav"><span class="nav-indicator"></span></nav>
      <a class="side-link" href="https://linesquare--monitor.web.app/" target="_blank" rel="noopener" title="새 창으로 열기"><svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="5.5" fill="#fff"/><path d="M11.2 5.6 19 10l-7.8 4.4z" fill="#ff0000"/></svg><span>유튜브 영상 분석 시스템</span><i>↗</i></a>
      <div class="powered">Powered by <b>LINESQUARE</b></div>
      <div class="side-foot">
        <div class="live-wrap"><div class="live-pill"><span class="dot" id="liveDot"></span><span id="liveText">연결 중…</span></div><div class="ext-ver" id="extVerLine" hidden></div></div>
        <button class="btn sm ghost" id="themeBtn" style="justify-content:flex-start">🌓 화면 밝기 바꾸기</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn sm menu-btn" id="menuBtn" aria-label="메뉴"><i class="hb"></i></button>
        <form class="gsearch" id="gsearch"><input name="q" placeholder="전체 게시물 검색 (쉼표로 여러 개 = 하나라도 · -제외어)" autocomplete="off"/><kbd>/</kbd></form>
        <div class="kk" id="kk" title="카톡 알림 (나에게 보내기는 휴대폰 알림이 없어 여기서 바로 보여 줌)"></div>
        <div class="top-right">
          <span class="hint" id="whoami"></span>
          <div class="avatar" id="avatar" title="내 정보">${esc(avatarChar(store.me.name || store.me.email))}</div>
        </div>
      </header>
      <main class="content" id="content"></main>
    </div>
  </div>`);
  document.body.append(app);
  $("#whoami").textContent = `${store.me.name || store.me.email} · ${ROLE[store.me.role] || ""}`;
  $("#avatar").onclick = () => (location.hash = "#/me");
  $("#menuBtn").onclick = (e) => { e.stopPropagation(); $(".sidebar").classList.toggle("open"); };
  // 모바일 메뉴: 메뉴 안 항목을 누르면 (지금 보던 화면이어도) 닫고, 메뉴 바깥을 누르면 닫음
  $(".sidebar")?.addEventListener("click", (e) => { if (e.target.closest("a[href]")) $(".sidebar").classList.remove("open"); });
  // 왼쪽 메뉴가 펼쳐진 동안 바깥을 누르면 '메뉴 접기'만 (누른 자리의 카드·버튼·링크는 눌리지 않게 그 터치를 삼킴)
  let swallow = 0;
  const outside = (e) => { const sb = $(".sidebar"); return sb?.classList.contains("open") && !e.target.closest?.(".sidebar, #menuBtn"); };
  document.addEventListener("pointerdown", (e) => {
    if (!outside(e)) return;
    swallow = Date.now();
    e.preventDefault(); e.stopPropagation();
    $(".sidebar").classList.remove("open");
  }, { capture: true });
  document.addEventListener("click", (e) => {
    if (swallow && Date.now() - swallow < 800) { swallow = 0; e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (outside(e)) { e.preventDefault(); e.stopImmediatePropagation(); $(".sidebar").classList.remove("open"); }
  }, { capture: true });
  $("#themeBtn").onclick = () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("hdmon-theme", next); } catch {}
    store.emit({ type: "theme" });
  };
  $("#gsearch").onsubmit = (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    location.hash = `#/posts/all?q=${encodeURIComponent(q)}`;
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName)) { e.preventDefault(); $("#gsearch input")?.focus(); }
  });

  shellSubs.push(store.be.watchSettings((s) => { if (s) { store.settings = s; setCafeNames(s.favCafes, s.favYoutube); buildNav(); store.emit({ type: "settings" }); } }));
  shellSubs.push(store.be.watchLive((l) => {
    const prevTop = store.live.items?.[0]?.id;
    const sig = (x) => (x.items || []).map((p) => `${p.id}:${p.sentiment}:${p.isIssue ? 1 : 0}`).join("|");
    const prevSig = sig(store.live);
    store.live = l;
    if (prevTop && l.items?.[0]?.id !== prevTop) { refreshTodaySoon(); store.emit({ type: "live", live: l }); }
    else if (prevTop && sig(l) !== prevSig) store.emit({ type: "liveEdit", live: l }); // 성향만 바뀜 → 피드 배지만 다시 그림
  }));
  if (store.be.watchKakao) shellSubs.push(store.be.watchKakao(kakaoBand));
  shellSubs.push(store.be.watchStatus((s) => { store.status = s; updateLiveDot(); store.emit({ type: "status" }); }));
  const onAck = (ev) => { if (ev.type === "statusAck") updateNavAlert(); };
  store.listeners.add(onAck);
  // 가비지로 이동 · 가비지에서 제외 뒤: 사이드바 숫자를 바로 다시 셈 (5분 기다리지 않음)
  // 1) 화면에서 바로: 오늘 작성된 글이면 옮기기 전 카테고리 -1, 옮긴 뒤 카테고리 +1 (반짝)  2) 곧 서버에서 다시 세어 확인
  const onMoved = (ev) => {
    if (ev.type !== "moved") return;
    const sod = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
    const cats = store.settings.categories || [];
    const cur = { ...(store.today?.cat || {}) }, prev = { ...cur };
    for (const { before, after } of ev.changes || []) {
      const t = toMs(after.time || after.postedAt);
      if (!t || t < sod) continue;
      for (const c of categoriesFor(before, cats)) cur[c] = Math.max(0, (cur[c] || 0) - 1);
      for (const c of categoriesFor(after, cats)) cur[c] = (cur[c] || 0) + 1;
    }
    store.today = { ...(store.today || {}), cat: cur };
    drawNavCounts(prev, true);
    todayAt = Date.now();
    setTimeout(() => refreshToday(), 1200);
  };
  store.listeners.add(onMoved);
  shellSubs.push(() => store.listeners.delete(onMoved));
  shellSubs.push(() => store.listeners.delete(onAck));
  const dotTimer = setInterval(updateLiveDot, 30000);
  shellSubs.push(() => clearInterval(dotTimer));
  buildNav();
  fitBrand();
  await refreshToday(); todayAt = Date.now();
  window.addEventListener("hashchange", route);
  shellSubs.push(() => window.removeEventListener("hashchange", route));
  route();
}

// 타이틀 'Intelligence Monitoring'과 'HYUNDAI · GENESIS'를 같은 폭(로고 옆 남은 폭)에 맞춤 — PC마다 글꼴 폭이 달라 실제로 재서 자간을 정함
const BRAND_W = 158;
function fitBrand() {
  const fit = () => {
    const b = document.querySelector(".brand-text b"), s = document.querySelector(".brand-text span");
    if (!b || !s) return;
    const w = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
    // 마지막 글자 뒤에도 자간이 붙으므로 그만큼 오른쪽을 당겨 끝선을 맞춤
    const spread = (el) => {
      el.style.letterSpacing = "0px"; el.style.marginRight = "0px";
      const n = [...el.textContent].length, w0 = w(el);
      const ls = n > 1 ? (BRAND_W - w0) / (n - 1) : 0;
      if (!isFinite(ls) || w0 === 0) return false;
      el.style.letterSpacing = `${ls.toFixed(2)}px`; el.style.marginRight = `${(-ls).toFixed(2)}px`;
      return true;
    };
    if (!spread(b) || !spread(s)) return;
    // 로고 묶음을 '사이드바 윗끝 ~ 메뉴 글자 윗끝' 정가운데로 (실제 화면에서 재서 위아래로 옮김)
    const side = document.querySelector(".sidebar"), brand = document.querySelector(".brand"), sec = document.querySelector("#nav .nav-sec");
    if (!side || !brand || !sec || !sec.firstChild) return;
    const st = side.getBoundingClientRect().top;
    const r = document.createRange(); r.selectNodeContents(sec);
    const glyphTop = r.getClientRects()[0].top + parseFloat(getComputedStyle(sec).fontSize) * 0.36 - st;
    const prev = parseFloat(brand.dataset.dy || 0);
    const parts = [brand.querySelector(".brand-logo-wrap"), brand.querySelector(".brand-text")].filter(Boolean).map((e) => e.getBoundingClientRect());
    if (!parts.length) return;
    const mid = (Math.min(...parts.map((x) => x.top)) + Math.max(...parts.map((x) => x.bottom))) / 2 - st - prev;
    const dy = Math.round((glyphTop / 2 - mid) * 2) / 2;
    if (Math.abs(dy) > 60) return;
    brand.dataset.dy = dy; brand.style.transform = dy ? `translateY(${dy}px)` : "";
  };
  fit();
  document.fonts?.ready.then(fit).catch(() => {});
  setTimeout(fit, 1500);
  addEventListener("resize", () => { clearTimeout(fitBrand.t); fitBrand.t = setTimeout(fit, 200); });
}

// 사이드바 '설정'에 '삭제 강추' 표시 (누르면 설정 → 키워드 → 자동 고도화 기록으로 내려가 반짝)
function drawNavHot() {
  const h = $("#navHot");
  if (!h) return;
  const n = store.hotCount || 0;
  h.hidden = !n;
  h.textContent = `🔥 강추 ${n}`;
  h.title = `성향 사전에서 빼는 걸 강력히 추천하는 단어 ${n}건 — 누르면 확인`;
}
async function refreshHot() {
  if (!store.isAdmin?.() || !store.be.listKwLog) return;
  try { const { isStrongSug } = await import("./ui.js"); store.hotCount = (await store.be.listKwLog()).filter(isStrongSug).length; drawNavHot(); } catch {}
}
document.addEventListener("hdmon-hot", (e) => { store.hotCount = e.detail || 0; drawNavHot(); });
document.addEventListener("click", (e) => {
  if (!e.target.closest?.("#navHot")) return;
  e.preventDefault(); e.stopPropagation();
  try { sessionStorage.setItem("hdmon-hot-go", "1"); } catch {}
  if (location.hash === "#/settings/keywords") dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = "#/settings/keywords";
}, true);

// 사이드바 '설정'에 수집 문제 표시 (누르면 수집 현황으로)
function updateNavAlert() {
  const a = $("#navAlert");
  if (!a) return;
  const { n, fresh, state } = statusState(store.status?.lastRun);
  a.hidden = false;
  a.className = `nav-alert ${state}`;
  a.textContent = state === "ok" ? "수집 정상" : state === "new" ? `수집 문제 ${fresh}` : "확인함";
  a.title = state === "ok" ? "최근 수집 정상 — 누르면 수집 현황" : state === "new" ? `새 수집 문제 ${fresh}건 — 누르면 수집 현황 (열면 확인함으로 바뀜)` : `확인한 문제 ${n}건이 계속되는 중 — 새 종류의 문제가 생기면 다시 알림`;
  a.closest("a").href = "#/settings/status";
}
function updateLiveDot() {
  updateNavAlert();
  const at = store.status?.lastRun?.at;
  const d = at ? (at.toDate ? at.toDate() : new Date(at)) : null;
  const min = d ? (Date.now() - d.getTime()) / 60000 : Infinity;
  const dot = $("#liveDot");
  if (!dot) return;
  dot.className = `dot ${min < 12 ? "" : min < 60 ? "warn" : "err"}`;
  $("#liveText").textContent = d ? `실시간 수집 중 · ${Math.max(0, Math.round(min))}분 전 수집` : "수집 기록 없음";
  drawExtVer();
}
// 지금 보고하는 크롬 수집 도우미 버전 (최신보다 낮으면 업데이트 안내)
let extLatest = null;
const verNum = (v) => String(v || "").split(".").reduce((a, x) => a * 1000 + (+x || 0), 0);
function drawExtVer() {
  const el = $("#extVerLine");
  if (!el) return;
  const cur = (String(store.status?.extLast?.client || "").match(/\d+\.\d+\.\d+/) || [])[0];
  el.hidden = !cur;
  if (!cur) return;
  const old = extLatest && verNum(extLatest) > verNum(cur);
  el.className = `ext-ver${old ? " old" : ""}`;
  el.textContent = `수집 도우미 v${cur}${old ? ` · 최신 v${extLatest} 업데이트 필요` : ""}`;
  el.title = old ? "설정 → API 키 → 크롬 수집 도우미에서 새 버전을 받아 다시 설치하세요" : "지금 수집을 보내는 크롬 수집 도우미 버전";
}
if (!/[?&]demo/.test(location.search)) fetch("/download/extension-version.json", { cache: "no-store" }).then((r) => r.json()).then((j) => { extLatest = j.version || null; drawExtVer(); }).catch(() => {});

// 사이드바 숫자 새로 세기는 5분에 한 번까지 · 화면이 보일 때만 (글이 들어올 때마다 세면 읽기 사용량이 커짐)
let todayAt = 0, todayTimer = null;
function refreshTodaySoon() {
  if (todayTimer) return;
  const wait = Math.max(0, todayAt + 5 * 60e3 - Date.now());
  todayTimer = setTimeout(function go() {
    if (document.hidden) { todayTimer = setTimeout(go, 30e3); return; }
    todayTimer = null; todayAt = Date.now(); refreshToday(true);
  }, wait);
}
// 사이드바 숫자: 오늘 '작성된' 글 수 (목록 기본값 '작성일 기준 · 오늘'과 같은 기준) — 서버에서 개수만 셈
let todaySeq = 0;
async function refreshToday(bump = false) {
  const seq = ++todaySeq;
  if (bump) store.be.getCafeBook?.().then(setCafeBook).catch(() => {}); // 새로 알게 된 카페 이름
  const k = dayKey();
  const [s] = await store.be.getStats(k, k);
  const prev = { ...(store.today?.cat || {}) };
  for (const a of $$("#nav a.ity-nav[data-cat]")) prev[navKey(a)] = navVal(a);
  const t = s || { cat: {} };
  const from = new Date(new Date().setHours(0, 0, 0, 0));
  const cats = store.settings.categories || [];
  const cat = {}, shortCat = {};
  await Promise.all(cats.map(async (c) => {
    try { cat[c.id] = await store.be.countPosts({ cat: c.id, from, sort: "time" }); } catch { cat[c.id] = t.cat?.[c.id] || 0; }
    if (ytCat(c)) {
      try { shortCat[c.id] = await store.be.countPosts({ cat: c.id, from, sort: "time", short: true }); } catch { shortCat[c.id] = t.shortCat?.[c.id] || 0; }
    }
  }));
  if (seq !== todaySeq) return;
  store.today = { ...t, cat, shortCat };
  drawNavCounts(prev, bump);
}
// 이슈 구분별 메뉴 숫자: 오늘 작성된 글 중 그 구분 (오늘 통계 문서에서 바로 읽음 · 따로 세지 않음)
//  응대 하위 = 응대한 곳(svcAt) · 사건・사고 하위 = 사고 낱말(accKw)
const itCnt = (t, sub) => {
  const d = store.today || {};
  if (!sub) return d.itype?.[t] || 0;
  return (t === "service" ? d.svcAt?.[sub] : t === "accident" ? d.accKw?.[sub] : 0) || 0;
};
const navVal = (a) => a.classList.contains("ity-nav") ? itCnt(a.dataset.cat.slice(3), a.dataset.sub) : store.today.cat?.[a.dataset.cat] || 0;
const navKey = (a) => a.dataset.cat + (a.dataset.sub ? `:${a.dataset.sub}` : "");
function drawNavCounts(prev = {}, bump = false) {
  let shineN = 0;
  for (const a of $$("#nav a[data-cat]")) {
    const c = a.querySelector(".cnt");
    if (!c) continue;
    const v = navVal(a);
    const ns = a.querySelector(".cnt-ns");
    if (ns) ns.textContent = `숏츠 제외 ${fmtN(Math.max(0, v - (store.today.shortCat?.[a.dataset.cat] || 0)))}`;
    if (c.textContent !== fmtN(v)) {
      c.textContent = fmtN(v);
      if (bump && v > (prev[navKey(a)] || 0)) { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
      // 바뀐 숫자만 반사광: 위에서부터 차례대로 지나감
      if (bump) { c.classList.remove("shine"); void c.offsetWidth; c.style.setProperty("--shine-delay", `${shineN++ * 110}ms`); c.classList.add("shine"); }
    }
  }
}

const CAT_ICO = { all: "🗂", community: "🚗", garbage: "🗑" };
// 사이드바 카테고리 아이콘: 채널 하나짜리 카테고리는 그 채널 아이콘(언론사·카페·블로그·유튜브·인스타그램), 나머지는 기호
// 유튜브 카테고리: 오늘 건수 옆에 '숏츠 제외' 건수
const ytCat = (c) => (c.channels || []).length === 1 && c.channels[0] === "youtube";
const fmtN = (n) => Number(n || 0).toLocaleString("ko-KR"); // 1,234
const nsBadge = (id) => `<span class="cnt-ns">숏츠 제외 ${fmtN(Math.max(0, (store.today?.cat?.[id] || 0) - (store.today?.shortCat?.[id] || 0)))}</span>`;
function catIcon(c) {
  if (CAT_ICO[c.id]) return CAT_ICO[c.id];
  const chs = (c.channels || []).filter((x) => x !== "*");
  if (chs.length === 1 && (CH_IMG[chs[0]] || chs[0] === "news")) return chIcon(chs[0], true);
  return "▪";
}
function buildNav() {
  const nav = $("#nav");
  if (!nav) return;
  const cats = store.settings.categories || [];
  const top = cats.filter((c) => !c.parent);
  let html = `<span class="nav-indicator"></span><div class="nav-sec">메뉴</div><a href="#/dashboard" data-route="dashboard"><span class="ico"><span class="nav-dash"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="2" y="9" width="2.4" height="5" rx=".8"/><rect x="6.8" y="6" width="2.4" height="8" rx=".8"/><rect x="11.6" y="3" width="2.4" height="11" rx=".8"/><path d="M2.4 6.4 7 3.2l2.6 1.6 4.2-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/></svg></span></span>대시보드</a><div class="nav-sec">카테고리 <span style="float:right;text-transform:none;letter-spacing:0" title="오늘 작성된 글 수 (예전에 쓰였지만 오늘 처음 수집된 글은 빠짐) · 누르면 같은 기준의 목록">오늘 작성 ⓘ</span></div>`;
  for (const c of top) {
    html += `<a href="#/posts/${esc(c.id)}?period=today" data-cat="${esc(c.id)}"><span class="ico">${catIcon(c)}</span>${esc(c.name)}${ytCat(c) ? nsBadge(c.id) : ""}<span class="cnt">${fmtN(store.today?.cat?.[c.id])}</span></a>`;
    for (const ch of cats.filter((x) => x.parent === c.id)) {
      html += `<a class="child${ch.fav ? " fav-nav" : ""}" href="#/posts/${esc(ch.id)}?period=today" data-cat="${esc(ch.id)}">${ch.fav ? `<span class="fav-warn">⚠️</span>` : ""}${esc(ch.name)}${ytCat(ch) ? nsBadge(ch.id) : ""}<span class="cnt">${fmtN(store.today?.cat?.[ch.id])}</span></a>`;
    }
  }
  // 사건・사고 · 응대 아래 하위 메뉴 (기본은 접힘 · 그 하위 화면을 보고 있으면 펼침)
  //  주소: 사건・사고 ?akw=화재 (사고 낱말) · 응대 ?svc=bluehands (응대한 곳)
  const hq = parseHash()[2];
  const subOpen = (t) => { try { if (localStorage.getItem(`hdmon-sub-${t}`) === "1") return true; } catch {} return !!hq.get(ITYPE_SUB[t].key); };
  // 이슈 구분별 (기본은 접힘 · 펼침 상태 기억 · 그 메뉴를 보고 있으면 펼침)
  const itOpen = (() => { try { return localStorage.getItem("hdmon-itnav") === "1"; } catch { return false; } })() || /^it-/.test(parseHash()[1]);
  const subHtml = (t) => {
    const sb = ITYPE_SUB[t];
    if (!sb) return ["", ""];
    const o = subOpen(t);
    return [`<button type="button" class="acc-fold${o ? " open" : ""}" data-sub="${t}" aria-expanded="${o}" title="${esc(sb.items.map((x) => x[1]).join(" · "))} 별로 보기"><span class="nf-ar"></span></button>`,
      `<div class="nav-grp acc-grp${o ? " open" : ""}" data-subgrp="${t}"><div class="nav-grp-in">${sb.items.map(([v, n]) => `<a class="child ity-nav acc-nav" href="#/posts/it-${t}?${sb.key}=${encodeURIComponent(v)}&period=today" data-cat="it-${t}" data-sub="${esc(v)}" style="--ic:${ITYPE[t].c}">${esc(n)}<span class="cnt">${fmtN(itCnt(t, v))}</span></a>`).join("")}</div></div>`];
  };
  html += `<button type="button" class="nav-sec nav-fold${itOpen ? " open" : ""}" id="itFold" aria-expanded="${itOpen}" title="품질 · 응대 · 결품 · 사건・사고 · 보안・유출 · 리콜 별로 모아 보기">이슈 구분별<span class="nf-ar" aria-hidden="true"></span></button><div class="nav-grp${itOpen ? " open" : ""}" id="itNav"><div class="nav-grp-in">${ITYPE_ORDER.map((t) => { const [btn, grp] = subHtml(t); return `<a class="child ity-nav" href="#/posts/it-${t}?period=today" data-cat="it-${t}" style="--ic:${ITYPE[t].c}"><span class="ity-dot">${ITYPE[t].ic}</span>${esc(ITYPE[t].name)}<span class="cnt">${fmtN(itCnt(t))}</span>${btn}</a>${grp}`; }).join("")}</div></div>`;
  html += `<div class="nav-sec">온라인 오전 일일동향</div><div class="nav-box"><a href="#/collect" data-route="collect"><span class="ico">🔍</span>수집 · 결과</a><a href="#/pptraw" data-route="pptraw"><span class="ico"><span class="nav-ppt"></span></span>PPT · RAW 작성</a><a href="#/dtlist" data-route="dtlist"><span class="ico"><span class="nav-xls"></span></span>일일동향 엑셀 리스트</a><a href="#/weekly" data-route="weekly"><span class="ico">📅</span>주간 보고서</a><a href="#/monthly" data-route="monthly"><span class="ico">📈</span>월간 실적 보고</a><a href="#/daily" data-route="daily"><span class="ico">🗄</span>데일리 DB</a><a href="#/prompt" data-route="prompt"><span class="ico">🧠</span>명령 프롬프트</a><a href="#/dset" data-route="dset"><span class="ico">⚙</span>일일동향 설정</a></div>`;
  html += `<div class="nav-sec">관리</div>`;
  if (store.isAdmin()) html += `<a href="#/settings" data-route="settings"><span class="ico">⚙</span>설정<span class="nav-alert ok" id="navAlert" title="최근 수집 상태 (누르면 설정 → 수집 현황)">수집 정상</span><span class="nav-hot" id="navHot" hidden></span></a><a href="#/users" data-route="users"><span class="ico">👥</span>사용자 관리</a>`;
  html += `<a href="#/me" data-route="me"><span class="ico">🔔</span>내 알림 · 정보</a><a href="#" id="logout"><span class="ico">⎋</span>로그아웃</a>`;
  nav.innerHTML = html;
  drawNavHot();
  if (!refreshHot.t) { refreshHot(); refreshHot.t = setInterval(refreshHot, 30 * 60e3); } // 매일 아침 6:40 고도화 → 30분마다 확인
  $("#itFold").onclick = () => {
    const g = $("#itNav"), b = $("#itFold"), on = !g.classList.contains("open");
    g.classList.toggle("open", on); b.classList.toggle("open", on); b.setAttribute("aria-expanded", on);
    try { localStorage.setItem("hdmon-itnav", on ? "1" : "0"); } catch {}
    markNav();
    setTimeout(() => markNav(), 360); // 움직임 끝 알림이 없는 브라우저 대비
  };
  for (const btn of $$("#nav .acc-fold")) btn.onclick = (e) => {
    e.preventDefault(); e.stopPropagation(); // 상위 화면으로 가지 않고 하위 메뉴만 펼침·접힘
    const t = btn.dataset.sub, g = $(`#nav [data-subgrp="${t}"]`), on = !g.classList.contains("open");
    g.classList.toggle("open", on); btn.classList.toggle("open", on); btn.setAttribute("aria-expanded", on);
    try { localStorage.setItem(`hdmon-sub-${t}`, on ? "1" : "0"); } catch {}
    markNav();
    setTimeout(() => markNav(), 360);
  };
  for (const g of $$("#nav [data-subgrp]")) g.addEventListener("transitionend", (e) => { if (e.target === g) markNav(); });
  // 펼침·접힘 움직임이 끝난 뒤 선택 표시 위치를 다시 맞춤 (움직이는 중에 재면 한 줄 어긋남)
  $("#itNav").addEventListener("transitionend", (e) => { if (e.target.id === "itNav") markNav(); });
  $("#logout").onclick = async (e) => { e.preventDefault(); await Promise.resolve(store.be.ping?.(true)).catch(() => {}); store.be.signOut(); };
  markNav();
  updateNavAlert();
}

function markNav(autoOpen = false) {
  const [route, arg, qs] = parseHash();
  const sb = ITYPE_SUB[(/^it-(\w+)$/.exec(arg) || [])[1]];
  const sub = sb ? qs.get(sb.key) || "" : "";
  let on = null;
  for (const a of $$("#nav a")) {
    const hit = (route === "posts" && a.dataset.cat === (arg || "all") && (a.dataset.sub || "") === sub) || (route !== "posts" && a.dataset.route === route);
    a.classList.toggle("on", hit);
    if (hit) on = a;
  }
  // 접힌 '이슈 구분별' 안 화면: 화면을 옮겨 왔을 때만 펼침 (담당자가 접은 것은 그대로 · 선택 표시는 숨김)
  if (on?.closest(".nav-grp:not(.open)")) {
    if (autoOpen) {
      if (on.closest("#itNav")) { $("#itNav").classList.add("open"); $("#itFold").classList.add("open"); $("#itFold").setAttribute("aria-expanded", "true"); }
      const sg = on.closest("[data-subgrp]");
      if (sg) { sg.classList.add("open"); const btn = $(`#nav .acc-fold[data-sub="${sg.dataset.subgrp}"]`); btn?.classList.add("open"); btn?.setAttribute("aria-expanded", "true"); }
      setTimeout(() => markNav(), 360);
    } else on = null;
  }
  const ind = $("#nav .nav-indicator");
  if (ind) {
    ind.style.opacity = on ? 1 : 0;
    if (on) { ind.style.transform = `translateY(${on.offsetTop}px)`; ind.style.height = `${on.offsetHeight}px`; ind.style.left = `${on.offsetLeft}px`; ind.style.right = "auto"; ind.style.width = `${on.offsetWidth}px`; } // 일일동향 묶음 상자 안에서는 상자 안쪽 폭만큼
  }
}

function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, "").split("?");
  const [route = "dashboard", arg = ""] = path.split("/");
  return [route || "dashboard", decodeURIComponent(arg), new URLSearchParams(qs || "")];
}

let current = null;
let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  // 화면이 바뀌는 동안 그래프 설명창이 다시 뜨지 않게 하고, 떠 있던 것은 닫음
  document.body.classList.add("routing");
  setTimeout(() => { if (seq === routeSeq) document.body.classList.remove("routing"); }, 3000); // 화면을 못 그려도 설명창이 영영 안 뜨는 일은 없게
  document.querySelector(".tip")?.classList.remove("on");
  const [route, arg, qs] = parseHash();
  markNav(true);
  $(".sidebar")?.classList.remove("open");
  const load = VIEWS[route] || VIEWS.dashboard;
  if ((route === "settings" || route === "users") && !store.isAdmin()) { location.hash = "#/dashboard"; return; }
  // 누르자마자 반응이 보이게: 화면 파일을 받는 동안(처음 한 번은 1~2초) 지금 화면을 흐리게 + 읽는 중 표시
  const content = $("#content");
  const slow = setTimeout(() => { if (seq === routeSeq) content.classList.add("nav-wait"); }, 120);
  let mod;
  try { mod = await load(); } finally { clearTimeout(slow); if (seq === routeSeq) content.classList.remove("nav-wait"); }
  if (seq !== routeSeq) return;
  current?.cleanup?.();
  content.innerHTML = "";
  const root = h(`<div class="view"></div>`);
  content.append(root);
  window.scrollTo({ top: 0 });
  document.querySelector(".tip")?.classList.remove("on");
  current = (await mod.render(root, store, { arg, qs })) || null;
  if (seq === routeSeq) document.body.classList.remove("routing");
}

boot();

// 오른쪽 아래 TOP 버튼: 조금 내려가면 나타나고, 누르면 맨 위로
{
  const top = document.createElement("button");
  top.className = "to-top";
  top.type = "button";
  top.title = "맨 위로";
  top.setAttribute("aria-label", "맨 위로");
  top.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 5l-7 7m7-7l7 7M12 5v14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>TOP</span>`;
  top.onclick = () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  document.body.appendChild(top);
  let ticking = false;
  const onScroll = () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { top.classList.toggle("show", window.scrollY > 400); ticking = false; }); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

// 아바타 글자: 한글 이름은 가운데 글자(김민수 → 민 · 김수 → 수) — 김씨가 많아도 구분되게 / 그 밖은 첫 글자
function avatarChar(name) {
  const n = String(name || "?").trim().replace(/\s+/g, "");
  if (/^[가-힣]{2,}$/.test(n)) return n[Math.floor(n.length / 2)];
  return (n[0] || "?").toUpperCase();
}

// ── 이슈 급증 플로팅 알림 (화면 위쪽 · 번쩍임 · 알림음 · '확인'하면 이 사람은 다시 안 뜸) ──
{
  let box = null;
  const played = new Set();
  const acked = () => new Set([...(store.me?.spikeAck || []), ...((() => { try { return JSON.parse(localStorage.getItem("hdmon-spike-ack") || "[]"); } catch { return []; } })())]);
  // 알림음: 사이렌(기본 · 올라갔다 내려가는 소리 2번) · 경고음(띵-똥-띵) · 끄기 — 설정 → 수집·알림 → 감시에서 고름
  //  소리를 WAV 파일로 만들어 <audio> 로 재생 (아이폰 무음 모드·일부 브라우저에서 Web Audio 가 안 나는 문제 피함)
  const wavCache = {};
  const makeWav = (kind) => {
    const sr = 22050;
    const dur = kind === "siren" ? 2.4 : 1.6;
    const n = Math.floor(sr * dur);
    const data = new Int16Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let f = 0, a = 0;
      if (kind === "siren") {
        const c = (t % 1.2) / 1.2; // 0→1 한 번 오르내림
        f = 620 + 560 * (c < 0.5 ? c * 2 : (1 - c) * 2);
        a = Math.min(1, t / 0.08, (dur - t) / 0.15);
        ph += (2 * Math.PI * f) / sr;
        const tri = (2 / Math.PI) * Math.asin(Math.sin(ph)); // 삼각파
        data[i] = Math.max(-1, Math.min(1, tri * 0.55 * a)) * 32767;
      } else {
        const notes = [[880, 0], [660, 0.22], [880, 0.44], [880, 0.9], [660, 1.12], [880, 1.34]];
        let v = 0;
        for (const [nf, st] of notes) { const d = t - st; if (d >= 0 && d < 0.2) v += Math.sin(2 * Math.PI * nf * d) * Math.min(1, d / 0.02) * Math.exp(-d * 14); }
        data[i] = Math.max(-1, Math.min(1, v * 0.6)) * 32767;
      }
    }
    const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
    w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
    new Int16Array(buf, 44).set(data);
    return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
  };
  const beep = (kind = store.settings?.watch?.sound || "siren") => {
    if (kind === "off") return;
    try {
      const p = sfxPlay(`spike-${kind}`, () => (wavCache[kind] ||= makeWav(kind)), 0.9);
      if (p?.catch) p.catch(() => toast("🔊 알림음을 들으려면 화면을 한 번 눌러 주세요 (브라우저 소리 허용)", "err", 4000));
    } catch {}
  };
  window.__playSpikeSound = beep;
  // 첫 터치 때 허용 받아 둘 소리
  for (const k of ["siren", "chime"]) sfxRegister(`spike-${k}`, () => (wavCache[k] ||= makeWav(k)));
  const draw = () => {
    const ack = acked();
    // 새 기준(현대차·제네시스 + 품질·안전) 알림만 · 예전 기준(아무 단어 급증) 알림은 안 보임
    const list = (store.status?.spikes || []).filter((s) => /^sk?:/.test(String(s.id)) && !ack.has(s.id) && Date.now() - (toMs(s.at)) < 24 * 3600e3);
    if (!list.length) { box?.remove(); box = null; return; }
    if (!box) { box = document.createElement("div"); box.className = "spike-float"; document.body.appendChild(box); }
    box.innerHTML = list.slice(0, 3).map((s) => `<div class="spike-card" data-id="${esc(s.id)}">
      <div class="sp-head"><span class="sp-ico">⚠️</span><b>이슈 급증</b><span class="sp-label">${esc(s.label)}</span><span class="sp-time">${esc(fmtAt(s.at))}</span></div>
      <div class="sp-num">최근 2시간 <b>${esc(String(s.recent))}건</b> <span>· 평소 2시간 ${esc(String(s.base))}건</span></div>
      ${(s.srcs || []).length ? `<div class="sp-src">매체: ${esc(s.srcs.join(", "))}</div>` : ""}
      ${(s.titles || []).length ? `<ul class="sp-titles">${s.titles.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      <div class="sp-btns"><a class="btn sm" href="#/posts/all?q=${encodeURIComponent(s.q || s.label)}&period=24h&sort=collectedAt&issue=1">관련 글 보기</a><button class="btn sm sp-ok" data-ack="${esc(s.id)}">확인</button></div></div>`).join("")
      + (list.length > 3 ? `<div class="sp-more">급증 알림 ${list.length - 3}건 더</div>` : "");
    const fresh = list.filter((s) => !played.has(s.id));
    if (fresh.length) { fresh.forEach((s) => played.add(s.id)); beep(); }
  };
  const toMs = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : t ? +new Date(t) : 0);
  const fmtAt = (t) => { const d = new Date(toMs(t)); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ack]");
    if (!b) return;
    const id = b.dataset.ack;
    try { const l = JSON.parse(localStorage.getItem("hdmon-spike-ack") || "[]"); localStorage.setItem("hdmon-spike-ack", JSON.stringify([...l, id].slice(-100))); } catch {}
    if (store.me) store.me.spikeAck = [...(store.me.spikeAck || []), id].slice(-100);
    b.closest(".spike-card")?.classList.add("bye");
    setTimeout(draw, 350);
    try { await store.be.updateMe({ spikeAck: store.me.spikeAck }); } catch {}
  });
  store.listeners.add((ev) => { if (ev.type === "status") draw(); });
  window.__spikeDemo = (s) => { store.status = { ...(store.status || {}), spikes: [s] }; draw(); };
}

// 잘린 이름('…')에 마우스를 올리면 나머지 글자가 흘러가며 보임 (동호회 이름표·출처·TOP 제목 등 모두)
// 마우스를 올리고 있는 동안 전광판처럼 끊김 없이 계속 흐름 (마우스를 떼면 원래대로)
(() => {
  const touch = matchMedia("(hover: none)").matches;
  const AUTO = ".rm-list.rm-auto, .rms-flow"; // 지역별 차종 칸: 컴퓨터에서도 저절로 흐름
  const clipped = (el) => {
    if (!(el instanceof HTMLElement) || el.closest("input, textarea, select") || el.classList.contains("mq")) return false;
    const cs = getComputedStyle(el);
    if (cs.overflowX !== "hidden" || cs.display.includes("flex") || cs.display.includes("grid")) return false;
    return el.scrollWidth > el.clientWidth + 2 && (el.textContent || "").trim().length < 200;
  };
  const start = (el) => {
    // 전광판처럼: [이름][간격][이름 복사본] 을 한 칸에 두고 '이름+간격' 만큼 계속 왼쪽으로 → 끊김 없이 무한 반복
    const inner = document.createElement("span");
    inner.className = "mq-in";
    const orig = document.createElement("span");
    while (el.firstChild) orig.appendChild(el.firstChild);
    const gap = document.createElement("span");
    gap.className = "mq-gap";
    const copy = orig.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    inner.append(orig, gap, copy);
    el.appendChild(inner);
    el.classList.add("mq");
    const step = orig.offsetWidth + gap.offsetWidth;
    el._mq = inner.animate([{ transform: "translate3d(0,0,0)" }, { transform: `translate3d(${-step}px,0,0)` }], { duration: Math.max(2500, step * 30), iterations: Infinity, easing: "linear", delay: 250 });
    if (!touch && !el.matches(AUTO)) el.addEventListener("mouseleave", () => stop(el), { once: true });
  };
  const stop = (el) => {
    el._mq?.cancel(); el._mq = null;
    const inner = el.querySelector(":scope > .mq-in");
    const orig = inner?.firstElementChild;
    if (orig) { while (orig.firstChild) el.insertBefore(orig.firstChild, inner); inner.remove(); }
    el.classList.remove("mq");
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  {
    // 휴대폰·태블릿(마우스 없음): 잘린 이름이 화면에 보이면 저절로 흐르고, 화면 밖으로 나가면 멈춤 (터치하면 링크로 넘어가 버려서)
    const SEL = touch ? `.src-pill, .post .tl, .post .src, .tp-t b, .tp-t small, .feed-item .m span, .rank .r .name, .kpi .k-ttl, .card h3 .sub, ${AUTO}` : AUTO;
    const io = new IntersectionObserver((ents) => {
      for (const en of ents) {
        const el = en.target;
        // 화면 밖으로 나가면 멈춤(위치 그대로) → 다시 보이면 이어서 흐름 (처음부터 다시 시작하며 툭 튀던 문제)
        if (en.isIntersecting) { if (el._mq) el._mq.play(); else if (!el.classList.contains("mq") && clipped(el)) start(el); }
        else if (el._mq) el._mq.pause();
      }
    });
    const seen = new WeakSet();
    let t = null;
    const scan = () => { t = null; for (const el of document.querySelectorAll(SEL)) if (!seen.has(el)) { seen.add(el); io.observe(el); } };
    new MutationObserver(() => { if (!t) t = setTimeout(scan, 400); }).observe(document.body, { childList: true, subtree: true });
    scan();
    if (touch) return;
  }
  document.addEventListener("mouseover", (e) => {
    let el = e.target;
    for (let i = 0; i < 3 && el && el !== document.body; i++, el = el.parentElement) {
      if (el.classList?.contains("mq") || el.classList?.contains("mq-in")) return;
      if (clipped(el)) { start(el); return; }
    }
  });
})();


// ── 상단 카톡 알림 띠: 최근 카톡 발송 내용이 전광판처럼 흐름 · 새로 발송되면 번쩍 + '방금 발송' + '카-톡' 소리 ──
const KK_ICON = '<span class="kk-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.3 4.6 6.7l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.5.1 1 .1 1.6.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg><i class="kk-h"></i></span>'; // 말풍선 안에 파란 현대차 심볼
let kkSeen = null, kkLast = null, kkNewTimer = null, kkAgoTimer = null, kkWav = null;
const kkMs = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : +new Date(t) || 0);
const kkAgo = (ms) => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
const kkMuted = () => { try { return localStorage.getItem("hdmon-kk-mute") === "1"; } catch { return false; } };
function kkMakeWav() {
    if (!kkWav) {
      // '카-톡': 짧은 두 음 (높은 음이 뒤에)
      const sr = 22050, dur = 0.42, n = Math.floor(sr * dur), d = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let v = 0;
        for (const [f, st, len] of [[1175, 0, 0.12], [1568, 0.13, 0.28]]) { const x = t - st; if (x >= 0 && x < len) v += (Math.sin(2 * Math.PI * f * x) + 0.45 * Math.sin(4 * Math.PI * f * x) + 0.2 * Math.sin(6 * Math.PI * f * x)) * Math.min(1, x / 0.004) * Math.exp(-x * 7); }
        // 소리를 크게: 살짝 눌러(포화) 체감 음량을 올림
        d[i] = Math.tanh(v * 2.4) * 0.98 * 32767;
      }
      const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
      const w = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
      w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
      new Int16Array(buf, 44).set(d);
      kkWav = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
    }
    return kkWav;
}
sfxRegister("kk", kkMakeWav);
function kkSound() {
  if (kkMuted()) return;
  try {
    sfxPlay("kk", kkMakeWav, 1)?.catch?.(() => {});
    // 이어서 목소리로 "카톡 알림이 있습니다!" (브라우저 한국어 음성 · 카카오 알림음 파일은 쓸 수 없어 직접 말하게 함)
    if ("speechSynthesis" in window) {
      setTimeout(() => {
        try {
          const u = new SpeechSynthesisUtterance("카톡 알림이 있습니다!");
          u.lang = "ko-KR"; u.volume = 1; u.rate = 1.05; u.pitch = 1.15;
          const v = speechSynthesis.getVoices().find((x) => /ko[-_]KR/i.test(x.lang) && /female|여|yuna|sun|heami|google/i.test(x.name)) || speechSynthesis.getVoices().find((x) => /ko/i.test(x.lang));
          if (v) u.voice = v;
          speechSynthesis.cancel();
          speechSynthesis.speak(u);
        } catch {}
      }, 380);
    }
  } catch {}
}
// 음성 목록을 미리 불러 둠 (처음 한 번은 비어 있는 브라우저가 있어서)
try { speechSynthesis?.getVoices(); speechSynthesis?.addEventListener?.("voiceschanged", () => speechSynthesis.getVoices()); } catch {}
function kakaoBand(doc) {
  const el = $("#kk");
  if (!el) return;
  kkLast = doc;
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const items = (doc.items || []).filter((x) => Date.now() - kkMs(x.at) < 2 * 86400e3);
  const today = doc.day === day ? doc.today || 0 : 0;
  // 새로 발송된 글 (처음 열 때는 소리·번쩍 없음)
  const fresh = kkSeen ? items.filter((x) => !kkSeen.has(x.id) && Date.now() - kkMs(x.at) < 10 * 60e3) : [];
  kkSeen = new Set(items.map((x) => x.id));
  const it = (x) => `<a class="kk-it" href="${esc(x.url)}" target="_blank" rel="noopener">${x.emoji ? `${esc(x.emoji)} ` : ""}<span class="t">${esc(x.title)}</span><span class="src">${esc(x.source || "")}</span><span class="ago${Date.now() - kkMs(x.at) < 10 * 60e3 ? " fresh" : ""}" data-at="${kkMs(x.at)}">${kkAgo(kkMs(x.at))}</span></a><span class="kk-sep"></span>`;
  // 흐르는 줄이 너무 길면(수천 px) 폰이 한 장으로 못 올려 조각조각 다시 그리며 떨림 → 최근 12건만 흐름 (전체는 '전체 보기')
  //  폰은 8건 (흐르는 줄 폭을 줄여야 다른 움직임과 겹쳐도 덜 떨림)
  const kkN = matchMedia("(hover: none)").matches ? 8 : 12;
  const list = items.slice(0, kkN).map(it).join("");
  // 같은 내용이면 다시 그리지 않음 (다시 그리면 흐름이 처음으로 돌아가며 툭 튐)
  const sig = JSON.stringify([items.slice(0, kkN).map((x) => [x.id, x.title, Math.floor((Date.now() - kkMs(x.at)) / 60e3) < 10]), today, kkMuted(), fresh.length]);
  if (!fresh.length && el.dataset.sig === sig && el.querySelector(".kk-roll, .kk-empty")) {
    el.querySelectorAll(".kk-roll .ago[data-at]").forEach((a) => { const t = kkAgo(+a.dataset.at); if (a.textContent !== t) a.textContent = t; }); // '몇 분 전'만 그 자리에서 고침
    return;
  }
  el.dataset.sig = sig;
  const pinned = fresh[0] || (el.querySelector(".kk-new") && kkLast.items?.find((x) => x.id === el.querySelector(".kk-new")?.dataset.id));
  el.innerHTML = `<div class="kk-tag">${KK_ICON}<span class="kk-lbl">카톡 알림</span><a class="kk-n" href="#/posts/all?sort=alertedAt&period=today&alerted=1" title="오늘 카톡 발송된 글 모아 보기">오늘 ${fmtN(today)}</a></div>
    ${pinned ? `<a class="kk-new" data-id="${esc(pinned.id)}" href="${esc(pinned.url)}" target="_blank" rel="noopener"><span class="badge-now">방금 발송</span><span class="t">${pinned.emoji ? `${esc(pinned.emoji)} ` : ""}${esc(pinned.title)}</span><span class="src">${esc(pinned.source || "")}</span></a>` : ""}
    <div class="kk-track">${items.length ? `<div class="kk-roll">${list}${list}</div>` : `<span class="kk-empty">최근 이틀 동안 보낸 카톡 알림이 없습니다</span>`}</div>
    <a class="kk-all" href="#/posts/all?sort=alertedAt&period=7d&alerted=1" title="최근 7일 카톡 발송된 글 전체 보기"><span class="kk-all-l">전체 보기 </span>›</a>
    <button class="kk-mute" type="button" title="${kkMuted() ? "알림음 켜기" : "알림음 끄기 (켤 때 미리 들려 줌)"}">${kkMuted() ? "🔕" : "🔔"}</button>`;
  // '오늘 N'은 눌렀을 때 나오는 목록과 같은 기준으로 셈 (오늘 카톡 발송된 글 수 · 나중에 가비지·제외된 글은 빠짐)
  store.be.countPosts?.({ cat: "all", from: new Date(new Date().setHours(0, 0, 0, 0)), sort: "alertedAt" }).then((n) => { const b = el.querySelector(".kk-n"); if (b && Number.isFinite(n)) b.textContent = `오늘 ${fmtN(n)}`; }).catch(() => {});
  // 흐르는 속도: 글 길이에 맞춰 일정하게 (초당 약 60px)
  const roll = el.querySelector(".kk-roll");
  // 속도를 흐르기 시작하기 전에 정함 (시작 직후 속도가 바뀌며 툭 튀던 문제)
  if (roll) roll.style.setProperty("--kk-dur", `${Math.max(20, roll.scrollWidth / 2 / 60)}s`);
  el.querySelector(".kk-mute").onclick = (e) => { e.preventDefault(); try { localStorage.setItem("hdmon-kk-mute", kkMuted() ? "0" : "1"); } catch {} kakaoBand(kkLast); if (!kkMuted()) kkSound(); };
  if (fresh.length) {
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    kkSound();
    clearTimeout(kkNewTimer);
    kkNewTimer = setTimeout(() => { el.querySelector(".kk-new")?.remove(); }, 90e3); // '방금 발송'은 1분 반 동안
  }
  clearInterval(kkAgoTimer);
  kkAgoTimer = setInterval(() => el.querySelectorAll(".ago[data-at]").forEach((a) => { const ms = +a.dataset.at; a.textContent = kkAgo(ms); a.classList.toggle("fresh", Date.now() - ms < 10 * 60e3); }), 30e3);
}

// 폰 알림 지킴이: 알림을 허용해 둔 기기인데 폰(아이폰 등)이 등록을 잃어버렸으면 바로 알려 주고 한 번 눌러 다시 켜게 함
// 등록이 살아 있으면 하루 한 번 서버 목록도 새로 맞춤 (서버에서 빠진 경우 대비)
const OLD_HOST = /\.web\.app$|\.firebaseapp\.com$/.test(location.hostname);
const b64Bytes = (b64) => { const p = "=".repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
async function pushGuard() {
  if (IS_DEMO || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return; // 알림을 한 번도 켠 적 없는 기기는 건드리지 않음
  const reg = await navigator.serviceWorker.register("/sw.js").catch(() => null);
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  // 옛 주소(*.web.app)에서는 알림을 받지 않음: 정식 주소와 같은 알림이 두 번 와서 → 이 주소의 등록을 풂
  if (OLD_HOST) { if (sub) { await store.be.pushUnsubscribe(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); } return; }
  const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  if (sub) {
    if (Date.now() - +(ls("pushSync") || 0) > 12 * 3600e3) { await store.be.pushSubscribe(sub.toJSON(), navigator.userAgent).catch(() => {}); ls("pushSync", String(Date.now())); }
    return;
  }
  if ($("#pushLost")) return;
  const bar = h(`<div class="push-lost" id="pushLost"><span>🔕 <b>이 기기 알림 등록이 풀렸어요</b><small>카톡 알림을 폰으로 받으려면 다시 켜 주세요</small></span><button class="btn primary sm" id="plOn">다시 켜기</button><button class="pl-x" id="plX" aria-label="닫기">✕</button></div>`);
  document.body.append(bar);
  $("#plX").onclick = () => bar.remove();
  $("#plOn").onclick = async () => {
    try {
      const { publicKey } = await store.be.pushKey();
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64Bytes(publicKey) });
      await store.be.pushSubscribe(s.toJSON(), navigator.userAgent);
      ls("pushSync", String(Date.now()));
      bar.remove();
      toast("이 기기에서 다시 알림을 받습니다 📱");
      store.be.pushTest().catch(() => {});
    } catch (err) { toast(`알림 등록 실패: ${err.message}`, "err", 6000); }
  };
}

// 새 버전 알림: 배포된 버전(version.json)이 지금 화면 버전과 다르면 위쪽에 '새로고침' 안내
// (홈 화면 앱은 새로고침 버튼이 없어서) · 5분마다 + 앱으로 돌아올 때 확인
const APP_V = "__APP_VERSION__";
// 홈 화면 아이콘 숫자 배지 지우기 — 앱을 열거나 다시 볼 때
function badgeClear() {
  const clear = () => {
    if (document.visibilityState !== "visible") return;
    try { navigator.clearAppBadge?.().catch(() => {}); } catch {}
    try { caches.open("hdmon-badge").then((c) => c.delete("/__badge")).catch(() => {}); } catch {}
  };
  clear();
  document.addEventListener("visibilitychange", clear);
}

// 3분 동안 마우스·키보드·스크롤이 없으면 '끝없이 반복되는' 꾸밈 애니메이션만 멈춤 (카톡 소식 흐름 띠 제외) (띄워만 둔 화면이 노트북을 느리게 하지 않게)
// 숫자 떨어짐·막대 자라기처럼 새 값이 들어올 때 한 번 움직이는 모션은 그대로 · 마우스를 움직이면 바로 다시
function idleCalm() {
  if (!document.getAnimations) return;
  let t = 0, idle = false, sweep = 0;
  // 카톡 소식 흐름 띠는 정보라 계속 흐르게 둠
  const loops = () => document.getAnimations().filter((a) => a.effect?.getTiming?.().iterations === Infinity && !a.effect.target?.closest?.(".kk-roll"));
  const sleep = () => { idle = true; loops().forEach((a) => a.pause()); sweep = setInterval(() => loops().forEach((a) => a.playState === "running" && a.pause()), 60e3); };
  const wake = () => {
    if (idle) { idle = false; clearInterval(sweep); loops().forEach((a) => a.playState === "paused" && a.play()); }
    clearTimeout(t); t = setTimeout(sleep, 3 * 60e3);
  };
  for (const ev of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "focus"]) window.addEventListener(ev, wake, { passive: true });
  wake();
}

function versionWatch() {
  if (IS_DEMO || APP_V.startsWith("__")) return; // 배포본에서만
  let last = 0;
  const check = async () => {
    if (document.hidden || Date.now() - last < 60e3 || $("#newVer")) return;
    last = Date.now();
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" }).catch(() => null);
    const v = r?.ok ? (await r.json().catch(() => ({}))).v : null;
    if (!v || v === APP_V) return;
    const bar = h(`<div class="new-ver" id="newVer"><span><b>✨ 새 버전이 있어요</b><small class="nv-auto" id="nvAuto"></small></span><button class="btn primary sm" id="nvGo">새로고침</button><button class="pl-x" id="nvX" aria-label="닫기">✕</button></div>`);
    document.body.append(bar);
    $("#nvGo").onclick = freshOpen;
    $("#nvX").onclick = () => bar.remove();
    autoReload();
  };
  // 10분 동안 새로고침을 안 누르면 자동으로 새로고침 (닫기를 눌러도) — 단, 글을 쓰는 중이거나 창(팝업)이 열려 있으면 끝날 때까지 기다림
  let autoAt = 0;
  const busy = () => {
    const a = document.activeElement;
    return !!(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) || !!document.querySelector(".modal-back, .modal");
  };
  function autoReload() {
    if (autoAt) return;
    autoAt = Date.now() + 10 * 60e3;
    const t = setInterval(() => {
      const left = autoAt - Date.now();
      const el = $("#nvAuto");
      if (el) el.textContent = left > 60e3 ? `${Math.ceil(left / 60e3)}분 뒤 자동 새로고침` : left > 0 ? `${Math.ceil(left / 1e3)}초 뒤 자동 새로고침` : "작업이 끝나면 자동 새로고침";
      if (left <= 0 && !busy()) { clearInterval(t); freshOpen(); }
    }, 1000);
  }
  setInterval(check, 5 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  setTimeout(check, 30e3);
}
