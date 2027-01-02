import { siteOf } from "./shared/site.js";
// 화면 공용 도구: 요소 만들기 · 토스트 · 모달 · 숫자 카운트업 · 시간 표시 · 채널/성향 정보
export const CH = {
  news: { name: "언론", short: "언", color: "--s1" },
  cafe: { name: "동호회", short: "N", color: "--s6" },
  blog: { name: "블로그", short: "B", color: "--s3" },
  youtube: { name: "유튜브", short: "▶", color: "--s8" },
  bobae: { name: "보배드림", short: "보", color: "--s2" },
  clien: { name: "클리앙", short: "C", color: "--s7" },
  ppomppu: { name: "뽐뿌", short: "뽐", color: "--s5" },
  instagram: { name: "인스타그램", short: "IG", color: "--s5" },
};
export const CH_ORDER = ["news", "cafe", "blog", "youtube", "bobae", "clien", "ppomppu", "instagram"];
export const SENT = {
  pos: { name: "긍정", cls: "b-pos", color: "--pos" },
  neu: { name: "중립", cls: "b-neu", color: "--neu" },
  neg: { name: "부정", cls: "b-neg", color: "--neg" },
  abuse: { name: "단순비난", cls: "b-abuse", color: "--abuse" },
};
export const SENT_ORDER = ["neg", "abuse", "neu", "pos"];
export const ROLE = { admin: "관리자", editor: "담당자", viewer: "열람자" };
export const STATUS = { active: "사용", pending: "승인 대기", disabled: "중지" };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const cssVar = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// 로고 그림 확인: Google 은 로고를 못 찾으면 16px 지구본을 줌 → DuckDuckGo 로 한 번 더 → 그래도 없으면 글자 아이콘
window.__logoFail = (img) => {
  if (!img.dataset.alt) { img.dataset.alt = "1"; img.src = `https://icons.duckduckgo.com/ip3/${img.dataset.site}.ico`; } else img.remove();
};
window.__logoCheck = (img) => {
  if (!img.dataset.alt && img.naturalWidth > 0 && img.naturalWidth <= 16) window.__logoFail(img);
};
// 채널 아이콘: 언론은 언론사 로고, 보배드림·클리앙·뽐뿌는 사이트 로고 (못 불러오면 글자 아이콘)
const SITE_LOGO = { bobae: "bobaedream.co.kr", clien: "clien.net", ppomppu: "ppomppu.co.kr" };
export const logoSite = (ch, p) => SITE_LOGO[ch] || (ch === "news" && p ? p.site || siteOf({ channel: "news", url: p.url, extUrl: p.extUrl }) : null);
// 카페·블로그는 정해 준 아이콘 그림
export const CH_IMG = { cafe: "/img/ch-cafe.png", blog: "/img/ch-blog.png", instagram: "/img/ch-instagram.png", youtube: "/img/ch-youtube.png", news: "/img/ch-news.png" };
export const chIcon = (ch, small = false, p = null) => {
  const site = logoSite(ch, p);
  const size = small ? ' style="width:22px;height:22px;font-size:10px;border-radius:6px"' : "";
  if (CH_IMG[ch] && !site) return `<span class="ch-ico ch-imgicon"${size} title="${esc(CH[ch].name)}"><img alt="${esc(CH[ch].name)}" src="${CH_IMG[ch]}"></span>`;
  const title = esc(ch === "news" && p?.source ? p.source : CH[ch]?.name || ch);
  if (!site) return `<span class="ch-ico ch-${esc(ch)}"${size} title="${title}">${esc(CH[ch]?.short || "?")}</span>`;
  return `<span class="ch-ico ch-${esc(ch)} logo"${size} title="${title}">${esc(CH[ch]?.short || "?")}<img alt="" loading="lazy" data-site="${esc(site)}" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(site)}&sz=64" onload="window.__logoCheck(this)" onerror="window.__logoFail(this)"></span>`;
};
// 제목 앞 매체명 상자 (언론·동호회·유튜브·자동차 커뮤니티)
const PILL_CH = new Set(["news", "cafe", "youtube", "bobae", "clien", "ppomppu", "instagram"]);
let cafeNames = new Map();
let bookNames = new Map(); // 시스템 카페 이름 장부 (관심 동호회가 아닌 카페 포함)
// 관심 유튜브 채널: 설정에서 정한 이름으로 보이게 (예: '인싸 케이k彡')
let ytNames = new Map();
export const setCafeNames = (list, yt) => {
  cafeNames = new Map((list || []).map((c) => [String(c.id).toLowerCase(), c.name]));
  if (yt) ytNames = new Map(yt.filter((c) => c.id && c.name).map((c) => [c.id, c.name]));
};
export const setCafeBook = (obj) => { bookNames = new Map(Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase(), v])); };
// 이름이 주소 ID와 같으면(이름 없이 저장된 관심 동호회) 건너뛰고 장부 이름 사용
const realName = (v, k) => (v && String(v).trim().toLowerCase() !== k ? String(v).trim() : "");
const cafeNameOf = (club) => { const k = club.toLowerCase(); return realName(cafeNames.get(k), k) || realName(bookNames.get(k), k) || ""; };
// 긴 카페 이름 '★투싼 풀체인지 공식 동호회[투싼 NX5클럽]하이브리드' → 대괄호 안 '투싼 NX5클럽'
const shortCafe = (n) => { const m = String(n).match(/\[\s*([^\]]{2,30}?)\s*\]/); return m ? m[1] : String(n).replace(/^★\s*/, ""); };
const clubFromUrl = (u) => (String(u || "").match(/cafe\.naver\.com\/(?!f-e\/|ca-fe\/)([\w-]+)\/\d+/) || [])[1] || "";
// 동호회 글의 카페 주소 ID (대시보드 '동호회 이슈 순위'와 목록 조건이 같은 값)
export const clubOf = (p) => String((p.sourceId && !String(p.sourceId).startsWith("#") ? p.sourceId : "") || clubFromUrl(p.url)).toLowerCase();
// 카페 주소 ID → 이름 (관심 동호회 이름 → 이름 장부 → 주소 ID)
export const cafeTitle = (club) => (String(club).startsWith("이름:") ? shortCafe(String(club).slice(3)) : shortCafe(cafeNameOf(String(club)) || String(club)));
// 매체명: 저장된 이름 → 관심 동호회 이름(카페 주소 ID) → 카페 주소 ID
export const sourceName = (p) => {
  if (p.channel === "youtube") return ytNames.get(p.sourceId) || p.source || "";
  if (p.channel !== "cafe") return p.source || "";
  const club = (p.sourceId && !String(p.sourceId).startsWith("#") ? p.sourceId : "") || clubFromUrl(p.url);
  // 이름 대신 카페 주소 ID 가 저장된 글도 장부의 카페 이름으로
  if (p.source && (!club || p.source.toLowerCase() !== club.toLowerCase())) return p.source;
  // 이름을 아직 모르는 카페는 아이디 대신 '네이버 카페' (이름을 알게 되면 자동으로 바뀜)
  return (club && cafeNameOf(club)) || p.source || (club ? "네이버 카페" : "");
};
export const srcPill = (p) => {
  if (!PILL_CH.has(p.channel)) return "";
  // 동호회 뱃지: 설정 › 관심 동호회에 넣은 이름(짧게 정리된 이름)을 먼저 — 카페 원래 이름은 길어서 마우스를 올리면 보임
  const club = p.channel === "cafe" ? String((p.sourceId && !String(p.sourceId).startsWith("#") ? p.sourceId : "") || clubFromUrl(p.url)).toLowerCase() : "";
  const fav = club && realName(cafeNames.get(club), club) ? cafeTitle(club) : "";
  const name = String(fav || sourceName(p) || CH[p.channel]?.name || "").replace(/\s*(국산차|자동차당|자동차포럼|자유게시판|새로운소식|모두의공원)$/, "") || CH[p.channel]?.name;
  // 인싸케이(꼭 받는 핵심 유튜브 채널): 목록에서 바로 눈에 띄게 금빛 반짝임 뱃지
  const star = p.channel === "youtube" && /인싸\s*케이/i.test(`${name} ${p.source || ""}`) ? " src-star" : "";
  return `<span class="src-pill ch-${esc(p.channel)}${star}" title="${esc(p.source || sourceName(p) || (p.channel === "cafe" ? `카페 주소 ID: ${p.sourceId || ""} (이름 확인 중)` : ""))}">${esc(name)}</span>`;
};
// 숏츠: 저장할 때 표시했거나 주소에 /shorts/ 가 있으면
export const isShorts = (p) => p.channel === "youtube" && (p.short === true || /\/shorts\//.test(String(p.url || "")));
// 성향 뱃지 + AI 가 판정한 성향이면 'AI 분석' 뱃지 (마우스를 올리면 판단 근거)
export const sentBadge = (s, by, reason = "") => {
  const m = SENT[s] || SENT.neu;
  const ai = by && by !== "rule" && by !== "manual" && by !== "ext"; // ext: 일일동향 확장 판정 (📋 일일동향 뱃지로 따로 표시)
  return `<span class="badge b-sent ${m.cls}">${m.name}</span>${ai ? `<span class="badge b-ai" title="${esc(`AI 성향 분석 (${by === "claude" ? "Claude" : "Gemini"})${reason ? ` · ${reason}` : ""}`)}"><i class="ai-star">✦</i>AI 분석</span>` : ""}`;
};

export const toDate = (t) => (t ? (t.toDate ? t.toDate() : t instanceof Date ? t : new Date(t.seconds ? t.seconds * 1000 : t)) : null);
const pad = (n) => String(n).padStart(2, "0");
export function fmtTime(t, withYear = false) {
  const d = toDate(t);
  if (!d) return "";
  return `${withYear ? `${d.getFullYear()}-` : ""}${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function ago(t) {
  const d = toDate(t);
  if (!d) return "";
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtNum = (n) => Number(n || 0).toLocaleString("ko-KR");

// 숫자가 촤라락 올라가는 효과
export function countUp(el, to, { dur = 1100, suffix = "", decimals = 0 } = {}) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = to;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  function fmt(v) { return (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString("ko-KR")) + suffix; }
  function step(t) {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 4);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

let toastBox;
export function toast(msg, type = "ok", ms = 3200) {
  if (!toastBox) { toastBox = h(`<div class="toasts"></div>`); document.body.append(toastBox); }
  const t = h(`<div class="toast ${type}"><span>${type === "err" ? "⚠️" : type === "ok" ? "✅" : "ℹ️"}</span><span>${esc(msg)}</span></div>`);
  toastBox.append(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 400); }, ms);
}

export function modal(title, bodyHtml, { ok = "확인", cancel = "취소", danger = false, wide = false } = {}) {
  return new Promise((resolve) => {
    const back = h(`<div class="modal-back"><div class="modal" style="${wide ? "max-width:760px" : ""}"><h3>${esc(title)}</h3><div class="mbody">${bodyHtml}</div>
      <div class="foot">${cancel ? `<button class="btn" data-x>${esc(cancel)}</button>` : ""}<button class="btn ${danger ? "danger" : "primary"}" data-ok>${esc(ok)}</button></div></div></div>`);
    const close = (v) => { back.style.animation = "fadeIn .2s reverse both"; setTimeout(() => back.remove(), 180); resolve(v); };
    back.addEventListener("click", (e) => { if (e.target === back || e.target.closest("[data-x]")) close(null); });
    back.querySelector("[data-ok]").addEventListener("click", () => close(back.querySelector(".mbody")));
    document.body.append(back);
    back.querySelector("input,textarea,select")?.focus();
  });
}
export const confirmBox = async (msg, ok = "확인", danger = false) => !!(await modal("확인", `<p>${esc(msg)}</p>`, { ok, danger }));

// 버튼 물결 효과
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest(".btn");
  if (!b) return;
  const r = b.getBoundingClientRect();
  const s = Math.max(r.width, r.height);
  const rp = h(`<span class="ripple" style="width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px"></span>`);
  b.append(rp);
  setTimeout(() => rp.remove(), 600);
});

// 버튼 누르는 동안 로딩 표시
export async function busy(btn, fn) {
  btn.classList.add("loading");
  btn.disabled = true;
  try { return await fn(); } finally { btn.classList.remove("loading"); btn.disabled = false; }
}

// 슬라이딩 표시줄이 있는 세그먼트 버튼
export function segmented(container, onChange) {
  const ind = h(`<span class="seg-ind"></span>`);
  container.prepend(ind);
  const move = () => {
    const on = container.querySelector("button.on");
    if (!on) return;
    ind.style.left = `${on.offsetLeft}px`;
    ind.style.width = `${on.offsetWidth}px`;
  };
  container.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    container.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    move();
    onChange?.(b.dataset.v);
  });
  requestAnimationFrame(move);
  // 글꼴이 늦게 들어오거나 화면 폭이 바뀌어 버튼 크기가 달라지면 표시줄도 다시 맞춤
  if (typeof ResizeObserver === "function") new ResizeObserver(move).observe(container);
  return move;
}

export function tabsIndicator(tabs) {
  let ind = tabs.querySelector(".tab-ind");
  if (!ind) { ind = h(`<span class="tab-ind"></span>`); tabs.append(ind); }
  const on = tabs.querySelector("button.on");
  if (on) { ind.style.left = `${on.offsetLeft}px`; ind.style.width = `${on.offsetWidth}px`; }
}

export function highlight(text, words) {
  let s = esc(text);
  const ws = [...new Set(words.filter((w) => w && w.length >= 1))].sort((a, b) => b.length - a.length).slice(0, 12);
  for (const w of ws) {
    const re = new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    s = s.replace(re, (m) => `\u0001${m}\u0002`);
  }
  return s.replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
}

export const cafeSearchUrl = (title) => `https://search.naver.com/search.naver?ssc=tab.cafe.all&query=${encodeURIComponent(title)}`;

// 수집 기록 한 줄이 실패·오류·차단인지 (빨간 굵은 글씨 · 메뉴 알림 표시용)
export const isBadLog = (l) => /실패|오류|못 읽|못 엶|막음|막힘|막아|거절|\d+분\s*쉼|\b(401|403|404|429|5\d\d)\b(?!\s*(건|개|일|명|자|회|대|초|곳|%))|만료|비어 있음|초과|timeout|error|exceeded|no longer available/i.test(String(l || "")) && !/실패 0\b/.test(String(l || ""));
export const badLogCount = (run) => (run?.log || []).filter(isBadLog).length;
// 문제 종류 서명 (숫자를 빼고 비교 — 같은 문제가 계속되면 '확인함' 유지, 새 종류면 다시 알림)
export const badLogSig = (run) => (run?.log || []).filter(isBadLog).map((l) => String(l).replace(/[\d,.:]+/g, "#").replace(/\s+/g, " ").trim()).sort().join("|");
const ACK = "hdmon-status-ack";
export const ackStatus = (run) => { try { localStorage.setItem(ACK, badLogSig(run)); } catch {} };
export const statusState = (run) => {
  const n = badLogCount(run);
  if (!n) return { n, state: "ok" };
  let seen = "";
  try { seen = localStorage.getItem(ACK) || ""; } catch {}
  const now = badLogSig(run).split("|");
  const old = new Set(seen.split("|"));
  const fresh = now.filter((x) => !old.has(x)).length; // 확인한 뒤 새로 생긴 종류
  return { n, fresh, state: fresh ? "new" : "seen" };
};

// 네이버 뉴스(네이버에 올라온 기사) 표시: 반짝이는 네이버 그린 'N'
export const isNaverNews = (p) => p.channel === "news" && /(^|\.)n?\.?news\.naver\.com\//.test(String(p.url || "").replace(/^https?:\/\//, ""));
export const naverN = (p) => (isNaverNews(p) ? `<span class="nv-n" title="네이버 뉴스">N</span>` : "");

// 엑셀 내려받기 아이콘 (흰 종이 · 회색 테두리 · 초록 XLS · 초록 아래 화살표, 배경 투명)
export const XLS_ICON = `<svg class="xls-ico" viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path d="M12 4h17l9 9v28a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" fill="#fff" stroke="#5f6368" stroke-width="2.6" stroke-linejoin="round"/><path d="M29 4v7a2 2 0 0 0 2 2h7" fill="#fff" stroke="#5f6368" stroke-width="2.6" stroke-linejoin="round"/><rect x="3" y="15" width="26" height="12" rx="2" fill="#1e9e4a"/><text x="16" y="24.6" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="9.5" fill="#fff">XLS</text><path d="M21 29h6v6h4.5L24 42.5 16.5 35H21z" fill="#1e9e4a"/></svg>`;

// 자동 고도화 '삭제 강추': 성향 사전 단어인데 담당자·AI가 정한 성향과 거의 늘 어긋남 (글 15건 이상 중 맞은 게 10% 이하) · 아직 적용·되돌림 안 한 것
export function isStrongSug(e) {
  if (!e || e.action !== "suggest_remove" || e.applied || e.undone || !String(e.group || "").startsWith("lexicon:")) return false;
  if (typeof e.strong === "boolean") return e.strong;
  const m = String(e.reason || "").match(/글\s*(\d+)건 중 .*?(\d+)건뿐/);
  return !!m && +m[1] >= 15 && +m[2] / +m[1] <= 0.1;
}

// 차종 사진 (대시보드 차종 TOP·지역 분포 · 게시물 목록 차종 배지)
export const CAR_FILE = { 그랜저: "grandeur", 쏘나타: "sonata", 아반떼: "avante", 싼타페: "santafe", 팰리세이드: "palisade", 투싼: "tucson", 코나: "kona", "코나 EV": "kona-ev", 베뉴: "venue", 캐스퍼: "casper", "캐스퍼 EV": "casper-ev", "캐스퍼 일렉트릭": "casper-ev", 스타리아: "staria", "스타리아 EV": "staria-ev", 포터: "porter", "포터 EV": "porter-ev", 카운티: "county", 쏠라티: "solati", 넥쏘: "nexo", 아이오닉5: "ioniq5", 아이오닉6: "ioniq6", 아이오닉9: "ioniq9", "아이오닉5 N": "ioniq5n", "아이오닉6 N": "ioniq6n",
  G70: "g70", G80: "g80", "G80 EV": "g80-ev", G90: "g90", EQ900: "g90", GV60: "gv60", GV70: "gv70", "GV70 EV": "gv70-ev", GV80: "gv80", GV90: "gv90",
  마이티: "mighty", 파비스: "pavise", 뉴파워트럭: "powertruck", 엑시언트: "xcient", 유니버스: "universe", 에어로시티: "aerocity", 일렉시티: "eleccity", ST1: "st1",
  "엑시언트 수소전기트럭": "xcient-fc", "카운티 EV": "county-ev", "카운티 일렉트릭": "county-ev", "일렉시티 타운": "eleccity-town", "일렉시티 수소전기버스": "eleccity-fc", "일렉시티 이층버스": "eleccity-dd", "유니버스 수소전기버스": "universe-fc", "유니버스 모바일 오피스": "universe-mo", 슈퍼에어로시티: "aerocity" };
export const carImg = (m) => CAR_FILE[m] || CAR_FILE[String(m).replace(/\s+/g, "")] || null;
// 차종 색: 대시보드 '관심 동호회 이슈 글 지역 분포'의 차종 색(수량 순위)을 기억해 두고 게시물 목록에서도 같은 색으로
let MX_COL = (() => { try { return JSON.parse(localStorage.getItem("mxCol") || "{}"); } catch { return {}; } })();
export const setMxColors = (m) => { MX_COL = { ...m }; try { localStorage.setItem("mxCol", JSON.stringify(MX_COL)); } catch {} };
export const mxColor = (m) => MX_COL[m] || "#8e9bbd";

// ── 이슈 구분 (품질 · 응대 · 결품 · 리콜 · 사건・사고 · 보안・유출) ──
//  서버가 글마다 정한 구분(itype) · 담당자가 바꾼 구분(itypeManual, "none" = 구분 없음)
export const ITYPE = {
  quality: { name: "품질", c: "#14b8a6", ic: `<svg viewBox="0 0 16 16"><path d="M10.6 1.6a3.6 3.6 0 0 0-3.4 4.8L2 11.6a1.5 1.5 0 0 0 2.1 2.1l5.2-5.2a3.6 3.6 0 0 0 4.8-3.4l-2 2-2-.6-.6-2 2-2a3.6 3.6 0 0 0-.9-.1Z"/></svg>` },
  service: { name: "응대", c: "#8b5cf6", ic: `<svg viewBox="0 0 16 16"><path d="M8 1.5a5.5 5.5 0 0 0-5.5 5.5v3A1.5 1.5 0 0 0 4 11.5h1V7.3H3.8a4.2 4.2 0 0 1 8.4 0H11v4.2h.9a3 3 0 0 1-2.4 1.6 1 1 0 1 0 0 1.3 4.3 4.3 0 0 0 3.8-3.1A1.5 1.5 0 0 0 13.5 10V7A5.5 5.5 0 0 0 8 1.5Z"/></svg>` },
  stock: { name: "결품", c: "#f59e0b", ic: `<svg viewBox="0 0 16 16"><path d="M8 1 2 4v8l6 3 6-3V4L8 1Zm0 1.5L12.4 4.7 8 6.9 3.6 4.7 8 2.5ZM3.3 5.9l4 2v5.4l-4-2V5.9Zm9.4 0v5.4l-4 2V7.9l4-2Z"/><path d="m5.2 9.6 1.6 1.6M6.8 9.6l-1.6 1.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>` },
  recall: { name: "리콜", c: "#3b82f6", ic: `<svg viewBox="0 0 16 16"><path d="M8 2.2a5.8 5.8 0 0 0-5.3 3.4l-1-.6-.4 3.3 3-1.4-1-.6A4.4 4.4 0 1 1 3.7 10H2.3A5.8 5.8 0 1 0 8 2.2Z"/><path d="M7.3 4.8h1.4v3.6l2.2 1.3-.7 1.2-2.9-1.7Z"/></svg>` },
  accident: { name: "사건・사고", c: "#ef4444", ic: `<svg viewBox="0 0 16 16"><path d="M8 1.2 15 14H1L8 1.2Zm-.8 4.6.2 4.4h1.2l.2-4.4H7.2Zm.8 5.4a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8Z"/></svg>` },
  leak: { name: "보안・유출", c: "#ec4899", ic: `<svg viewBox="0 0 16 16"><path d="M8 1.3 2.5 3.4v4c0 3.3 2.3 6.2 5.5 7.3 3.2-1.1 5.5-4 5.5-7.3v-4L8 1.3Zm0 3.4a1.9 1.9 0 0 1 1.9 1.9v.9h.4c.4 0 .7.3.7.7v2.6c0 .4-.3.7-.7.7H5.7a.7.7 0 0 1-.7-.7V8.2c0-.4.3-.7.7-.7h.4v-.9A1.9 1.9 0 0 1 8 4.7Zm0 1.1a.8.8 0 0 0-.8.8v.9h1.6v-.9a.8.8 0 0 0-.8-.8Z"/></svg>` },
};
export const ITYPE_ORDER = ["quality", "service", "stock", "accident", "leak", "recall"];
export const itypeOf = (p) => { const m = p?.itypeManual; if (m === "none") return ""; if (ITYPE[m]) return m; return ITYPE[p?.itype] ? p.itype : ""; };
// 배지: 왼쪽 색 칸(아이콘) + 이름 · 사건・사고는 아래 작게 사고 낱말 (화재 · 급발진 …)
export function itypeBadge(t, kw = [], { manual = false, mini = false } = {}) {
  const m = ITYPE[t];
  if (!m) return "";
  const k = (t === "accident" || t === "service") && kw.length ? `<small class="ity-kw">${kw.slice(0, 3).map(esc).join(" · ")}</small>` : "";
  return `<span class="ity ity-${t}${mini ? " ity-mini" : ""}" style="--ic:${m.c}" title="이슈 구분: ${m.name}${manual ? " (담당자 지정)" : ""}"><span class="ity-tag"><i class="ity-ic">${m.ic}</i><b>${m.name}</b>${manual ? `<em class="ity-m">✎</em>` : ""}</span>${k}</span>`;
}

// 이슈 구분 하위 메뉴: 사건・사고 = 사고 낱말(akw) · 응대 = 응대한 곳(svc)
export const ITYPE_SUB = {
  accident: { key: "akw", items: [["화재", "화재"], ["급발진", "급발진"], ["시동꺼짐", "시동꺼짐"], ["역주행", "역주행"]] },
  service: { key: "svc", items: [["bluehands", "블루핸즈"], ["hitech", "하이테크센터"], ["carmaster", "카마스터"], ["etc", "기타"]] },
};
// 응대한 곳: 블루핸즈 · 하이테크센터 · 카마스터(카마·영맨·딜러·영업사원·대리점 …) 중 제목·내용에 먼저 나온 곳 · 없으면 기타
const SVC_RE = {
  bluehands: /블루\s*핸즈|파란\s*손|멍든\s*손/i,
  hitech: /하이\s*테크(\s*센터)?|직영\s*(서비스|센터|정비)|서비스\s*센터|오토\s*큐/i,
  carmaster: /카\s*마스터|카마(?![로라가-힣a-z])|카마(님|분|들|한테|에게|랑|가|는|도)|영맨|영업\s*(사원|직원|맨|점|소|담당)|딜러|대리점|출고\s*센터|지점\s*(장|직원)|계약\s*(담당|직원)/i,
};
export function svcOf(p) {
  const t = `${p.title || ""} ${p.desc || ""}`;
  let best = "etc", at = 1e9;
  for (const [k, re] of Object.entries(SVC_RE)) { const m = re.exec(t); if (m && m.index < at) { best = k; at = m.index; } }
  return best;
}

// 배지 아래 작은 글자: 사건・사고 = 사고 낱말 (화재 · 급발진 …) · 응대 = 응대한 곳 (블루핸즈 · 하이테크센터 · 카마스터 · 기타)
export function itypeKwOf(t, p) {
  if (t === "accident") return p.itypeKw || p.itk || [];
  if (t === "service") return [ITYPE_SUB.service.items.find(([v]) => v === svcOf(p))[1]];
  return [];
}
