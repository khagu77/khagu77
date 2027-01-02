// 게시물 목록: 카테고리별 · 기간/채널/성향/키워드/검색 필터 · 체크 → 엑셀 · AI 재분석 · 성향 지정 · 메모
import { clubOf, cafeTitle, XLS_ICON, naverN, isNaverNews, h, esc, CH, CH_ORDER, SENT, SENT_ORDER, chIcon, sentBadge, srcPill, sourceName, isShorts, fmtTime, ago, toast, busy, segmented, highlight, cafeSearchUrl, fmtNum, toDate, modal, ITYPE, ITYPE_ORDER, itypeOf, itypeBadge, ITYPE_SUB, svcOf, itypeKwOf } from "../ui.js";
import { exportExcel } from "../excel.js";
import { safeKinds, nickModel, modelsIn, sourceModel, otherBrandIn } from "../shared/classify.js";
import { carImg, mxColor } from "../ui.js";

// 가비지로 이동 · 가비지에서 제외: 고른 글이 왼쪽 메뉴로 엿가락처럼 늘어나며 소용돌이 속으로 '슈우욱' 빨려 들어감 (지니 효과)
// · 글을 가는 세로 조각으로 잘라, 메뉴에 가까운 조각부터 좁아지며 모임 → 넓은 데서 좁은 데로 깔때기
// · 조각마다 이웃 조각과의 기울기만큼 비스듬히 기울여 끊김 없는 리본처럼 이어 보이게
// mode "trash": 금이 쫙 가고 덜덜 떨다 회색으로 바래며 검은 소용돌이로 · 먼지·파편
// mode "magic": 빛줄기가 훑고 금빛으로 빛나며 금빛 소용돌이로 · 반짝이 가루 · 도착하면 반짝 터짐
// 메뉴가 안 보이는 폰 화면에서는 ☰ 버튼으로 · 움직임 줄이기 설정이면 생략
const FULL_BIN = `<svg class="full-bin" viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><circle cx="7" cy="5.6" r="2.4" fill="#e8ebf0"/><path d="M5.8 5 7.4 6.6M7.6 4.5 6.4 6" stroke="#9aa1ad" stroke-width=".6"/><circle cx="12.6" cy="5" r="2.2" fill="#d4d8df"/><path d="M11.6 4.4 13.4 5.8" stroke="#8a919c" stroke-width=".6"/><path d="M9.4 2.2 12 1.6 11.4 4.8 8.8 5Z" fill="#f4f1e6"/><circle cx="10" cy="6.4" r="1.9" fill="#bfc4cc"/><rect x="2.6" y="7" width="14.8" height="2" rx=".9" fill="#8a909b"/><path d="M4 9.2h12l-1.1 9a1.3 1.3 0 0 1-1.3 1.1H6.4a1.3 1.3 0 0 1-1.3-1.1Z" fill="#6c727d"/><path d="M7.4 11v6.2M10 11v6.2M12.6 11v6.2" stroke="#4d525b" stroke-width="1" stroke-linecap="round"/></svg>`;
// 모션이 다 끝나면 풀리는 Promise 를 돌려줌 (그때 목록에서 뺌)
// 유튜브 썸네일 대체: hq720(모바일) → hqdefault → 저장된 썸네일 · 없는 그림(오류 또는 120×90 회색 그림)이면 다음 것으로
window.ytThumbFix = (img) => {
  if (img.naturalWidth > 120) return;
  const s = img.previousElementSibling;
  if (s && s.tagName === "SOURCE") { s.remove(); if (!/hqdefault/.test(img.currentSrc || "")) return; }
  // data-fb 는 띄어쓰기로 여러 개 (앞에서부터 차례로)
  const rest = String(img.dataset.fb || "").split(" ").filter(Boolean);
  if (!rest.length) return;
  img.dataset.fb = rest.slice(1).join(" ");
  img.src = rest[0];
};
function suckInto(ids, catFor, mode = "trash") {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  let done;
  const fin = new Promise((r) => { done = r; });
  const pt = (el) => { const r = el?.getBoundingClientRect(); return r && r.width && r.bottom > 0 && r.top < innerHeight ? { x: r.left + Math.min(r.width / 2, 34), y: r.top + r.height / 2, el } : null; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const trash = mode === "trash";
  const layer = document.createElement("div");
  layer.className = `suck-layer ${mode}`;
  document.body.appendChild(layer);
  const add = (cls, css, html = "") => { const e = document.createElement("i"); e.className = cls; e.style.cssText = css; e.innerHTML = html; layer.appendChild(e); return e; };
  const jobs = [];
  // 여러 건이면 한 건씩 차례로 (앞 글이 거의 빨려 들어갈 즈음 다음 글 출발) · 조각 수를 줄이고 빛 그림자는 한 건일 때만 → 버벅여 모션이 안 보이던 문제
  // 날릴 글 고르기: 채널(도착 메뉴)마다 적어도 한 건은 꼭 (화면 밖 글이면 화면 가장자리에서 출발) → 그다음 화면에 보이는 글을 더해 최대 6건
  const rowOf = (id) => document.querySelector(`.post[data-id="${CSS.escape(id)}"]`);
  const navPt = (id) => pt(document.querySelector(`#nav a[data-cat="${CSS.escape(catFor(id) || "all")}"]`)) || pt(document.querySelector(`#nav a[data-cat="all"]`)) || pt(document.getElementById("menuBtn"));
  const cand = [...ids].map((id) => { const row = rowOf(id); const r = row?.getBoundingClientRect(); const t = r && r.width ? navPt(id) : null; return t ? { id, row, r, t, seen: r.bottom > 0 && r.top < innerHeight } : null; }).filter(Boolean);
  const totals = new Map(); for (const c of cand) totals.set(c.t.el, (totals.get(c.t.el) || 0) + 1);
  const pick = [];
  for (const el of totals.keys()) { const c = cand.find((x) => x.t.el === el && x.seen) || cand.find((x) => x.t.el === el); if (c) pick.push(c); }
  for (const c of cand) if (pick.length < 6 && c.seen && !pick.includes(c)) pick.push(c);
  pick.sort((x, y) => x.r.top - y.r.top);
  const many = pick.length > 1;
  const PREP = trash ? 480 : 520, DUR = many ? 950 : 1150, GAP = many ? 560 : 0;
  const targets = new Map();
  pick.forEach(({ id, row, t }, k) => {
    let r = row.getBoundingClientRect();
    const off = r.bottom < 0 || r.top > innerHeight;
    // 화면 밖 글: 화면 위·아래 가장자리로 끌어와서 출발 (목록에서 그 자리를 가릴 필요 없음)
    if (r.bottom < 0 || r.top > innerHeight) {
      const top = r.top > innerHeight ? innerHeight - r.height - 12 : 80;
      r = { left: r.left, top, width: r.width, height: r.height, bottom: top + r.height };
    }
    if (!targets.has(t.el)) targets.set(t.el, { t, n: 0, total: totals.get(t.el), left: pick.filter((x) => x.t.el === t.el).length, first: k * GAP });
    targets.get(t.el).n++;
    const COLS = many ? Math.max(24, Math.min(36, Math.round(r.width / 30))) : Math.max(36, Math.min(72, Math.round(r.width / 14)));
    const near = t.x < r.left + r.width / 2;
    const cols = [];
    for (let i = 0; i < COLS; i++) {
      const x0 = (i / COLS) * r.width, x1 = ((i + 1) / COLS) * r.width + 1.5;
      const g = row.cloneNode(true);
      g.className = `${row.className.replace(/\b(sel|alerted)\b/g, "")} suck-ghost`;
      g.removeAttribute("data-id");
      g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;transform-origin:${(x0 + x1) / 2}px ${r.height / 2}px;clip-path:inset(0 ${r.width - x1}px 0 ${x0}px)${off && k ? ";visibility:hidden" : ""}`;
      layer.appendChild(g);
      cols.push({ g, cx: r.left + (x0 + x1) / 2, u: near ? i / (COLS - 1) : 1 - i / (COLS - 1), j: 0 });
    }
    // 가비지: 불규칙한 덩어리로 나눠 서로 살짝 어긋나게 → 선 없이 자연스럽게 깨진 틈
    if (trash) {
      for (let i = 0; i < COLS;) {
        const len = Math.round(rnd(3, 9)), ch = { dx: rnd(-2.5, 2.5), dy: rnd(-3.5, 3.5), rot: rnd(-1.6, 1.6), lag: rnd(0, .25) };
        for (let q = i; q < Math.min(COLS, i + len); q++) cols[q].ch = ch;
        i += len;
      }
    }
    // 준비 동작: 제외 = 빛줄기
    let over;
    if (!trash) {
      over = add("suck-sweep", `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`);
      over.animate([{ backgroundPosition: "-60% 0", opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .85 }, { backgroundPosition: "160% 0", opacity: 0 }], { duration: PREP, delay: k * GAP, easing: "ease-in-out", fill: "both" });
    }
    jobs.push({ id, cols, r, t, start: k * GAP, over });
    // 먼지·파편 / 반짝이 가루
    const N = trash ? 14 : 22;
    for (let n = 0; n < N; n++) {
      const sx = r.left + rnd(0, r.width), sy = r.top + rnd(0, r.height);
      const d = trash
        ? add(n % 3 ? "suck-dust" : "suck-shard", `left:${sx}px;top:${sy}px;width:${rnd(3, 9)}px;height:${rnd(3, 7)}px`)
        : add("suck-spark", `left:${sx}px;top:${sy}px;font-size:${rnd(9, 20)}px;color:${["#ffe27a", "#fff", "#ffc6f1", "#b8e6ff", "#c9ffb8"][n % 5]}`, ["✦", "✧", "✨", "⋆", "✦", "❋"][n % 6]);
      const tx = t.x - sx, ty = t.y - sy, st = k * GAP + rnd(trash ? 180 : 0, PREP + 450), mid = rnd(.35, .6);
      d.animate([
        { transform: "translate(0,0) scale(0) rotate(0)", opacity: 0 },
        { transform: `translate(${rnd(-26, 26)}px, ${trash ? rnd(4, 22) : rnd(-30, 4)}px) scale(${trash ? 1 : 1.3}) rotate(${rnd(-90, 90)}deg)`, opacity: 1, offset: .28 },
        { transform: `translate(${tx * mid}px, ${ty * mid - (trash ? 0 : 26)}px) scale(.9) rotate(${rnd(90, 260)}deg)`, opacity: 1, offset: .7 },
        { transform: `translate(${tx}px, ${ty}px) scale(.1) rotate(${rnd(300, 540)}deg)`, opacity: 0 },
      ], { duration: rnd(950, 1250), delay: st, easing: "cubic-bezier(.5,0,.75,.35)", fill: "both" });
    }
  });
  if (!jobs.length) { layer.remove(); return Promise.resolve(); }
  const lerp = (a, b, q) => a + (b - a) * q;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ease = (q) => q * q * (3 - 2 * q);
  const t0 = performance.now();
  const end = Math.max(...jobs.map((j) => j.start)) + PREP + DUR + 400;
  const landed = new Set();
  const land = (j) => {
    // 글마다 도착할 때 메뉴가 반짝 (같은 메뉴로 여러 건이면 +1 · +2 … 로 늘어남)
    const T = targets.get(j.t.el);
    if (landed.has(j)) return;
    landed.add(j);
    T.c = (T.c || 0) + 1;
    const n = j.t.el;
    n.classList.remove("suck-hit", "magic"); void n.offsetWidth; n.classList.add("suck-hit", ...(trash ? [] : ["magic"]));
    // 가비지 쓰레기통: 오물거리는 동안 꽉 찬 쓰레기통으로 잠깐 바뀜
    const ico = trash && n.dataset.cat === "garbage" ? n.querySelector(".ico") : null;
    const was = ico && !ico.dataset.full ? ico.innerHTML : null;
    if (ico) { if (was != null) ico.dataset.was = was; ico.dataset.full = "1"; ico.innerHTML = FULL_BIN; }
    setTimeout(() => {
      n.classList.remove("suck-hit", "magic");
      if (ico && ico.dataset.full) { ico.innerHTML = ico.dataset.was || "🗑"; delete ico.dataset.full; }
    }, 1250);
    const plus = add(`suck-plus ${mode}`, `left:${j.t.x + 70}px;top:${j.t.y}px`, `+${T.c >= T.left ? T.total : T.c}`); // 마지막 도착 때는 그 메뉴로 옮긴 전체 건수
    plus.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-90%) scale(1.25)", opacity: 1, offset: .25 }, { transform: "translate(-50%,-150%) scale(1)", opacity: 1, offset: .7 }, { transform: "translate(-50%,-200%) scale(.9)", opacity: 0 }], { duration: 1100, easing: "ease-out", fill: "both" });
    for (let q = 0; q < (trash ? 10 : 18); q++) {
      const a = (q / (trash ? 10 : 18)) * Math.PI * 2, R = rnd(22, 46);
      const s = trash ? add("suck-dust", `left:${j.t.x}px;top:${j.t.y}px;width:4px;height:4px`) : add("suck-spark", `left:${j.t.x}px;top:${j.t.y}px;font-size:${rnd(8, 15)}px;color:${["#ffe27a", "#fff", "#ffc6f1"][q % 3]}`, "✦");
      s.animate([{ transform: "translate(-50%,-50%) scale(.4)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * R}px), calc(-50% + ${Math.sin(a) * R}px)) scale(1)`, opacity: 0 }], { duration: 650, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" });
    }
  };
  const frame = (now) => {
    const el = now - t0;
    for (const j of jobs) {
      const e = el - j.start;
      if (e < 0 || j.gone) continue;
      // 출발하는 순간 목록의 원래 줄을 가림 (차례를 기다리는 글은 목록에 그대로 보임 · 목록에서 빼는 건 모션이 다 끝난 뒤)
      if (!j.started) { j.started = true; const row = document.querySelector(`.post[data-id="${CSS.escape(j.id)}"]`); if (row) row.style.visibility = "hidden"; for (const c of j.cols) c.g.style.visibility = ""; }
      const prep = clamp(e / PREP);
      const T = clamp((e - PREP) / DUR);
      const cy = j.r.top + j.r.height / 2;
      const pos = j.cols.map((c) => {
        // 메뉴 반대쪽으로 살짝 당겼다가(준비) → 가까운 조각부터 빨려 감
        // 지니 효과: 곡선 경로를 따라 가까운 쪽부터 목이 좁아지며 흘러 들어감
        const q = Math.pow(clamp(T * 1.4 - c.u * 0.4), 2.6); // 천천히 끌려가다 끝에서 빠르게 쪽!
        const pull = (1 - T) * Math.sin(prep * Math.PI / 2) * (trash ? 0 : 6) * (1 - c.u);
        const cx = lerp(c.cx, j.t.x, 0.62), cyc = cy; // 처음엔 수평으로 → 끝에서 휘어 들어감
        const m = 1 - q;
        return { q, x: m * m * c.cx + 2 * m * q * cx + q * q * j.t.x + pull * Math.sign(c.cx - j.t.x), y: m * m * cy + 2 * m * q * cyc + q * q * j.t.y };
      });
      j.cols.forEach((c, i) => {
        const { q, x, y } = pos[i];
        const a = pos[Math.max(0, i - 1)], b = pos[Math.min(pos.length - 1, i + 1)];
        const ang = Math.abs(b.x - a.x) > 0.5 ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
        const skew = Math.max(-1.35, Math.min(1.35, ang)) * (q > 0 && q < 1 ? 1 : 0);
        const sy = lerp(1, 0.05, Math.pow(q, 0.85));
        const gapFix = q > 0 ? Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) / 2 / Math.max(0.5, (j.r.width / j.cols.length))) : 1;
        let extra = "", filt;
        if (trash) {
          const ch = c.ch, crack = ease(clamp((prep - ch.lag) / (1 - ch.lag)));
          const shake = prep < 1 ? Math.sin(e / 22 + ch.dx * 3) * 1.2 * prep : 0;
          extra = ` translate(${ch.dx * crack + shake}px, ${ch.dy * crack + 7 * prep * (1 - q)}px) rotate(${ch.rot * crack * (1 - q)}deg)`; // 무겁게 툭 가라앉았다가 버려짐
          filt = `grayscale(${Math.min(1, prep * 1.5 + q)}) brightness(${1 - 0.25 * prep - 0.35 * q}) contrast(${1 - 0.1 * prep})`; // 색이 빠진 채 버려짐
        } else {
          const glow = Math.sin(prep * Math.PI) * 0.6 + q;
          extra = ` translateY(${-5 * Math.sin(prep * Math.PI / 2) * (1 - q)}px)`;
          filt = `brightness(${1 + 0.35 * prep + 0.7 * q}) saturate(${1 + 0.7 * glow})${many ? "" : ` drop-shadow(0 0 ${3 + 9 * glow}px rgba(255,214,102,${0.45 + 0.5 * Math.min(1, glow)}))`}`;
        }
        c.g.style.transform = `translate(${x - c.cx}px, ${y - cy}px)${extra} skewY(${skew}rad) scale(${Math.min(2.2, gapFix)}, ${sy})`;
        c.g.style.filter = filt;
        c.g.style.opacity = q > 0.88 ? String(1 - (q - 0.88) / 0.12) : "1";
      });
      if (T > 0.9) land(j); // 다 삼킨 뒤 꿀꺽
      if (T >= 1) { j.gone = true; for (const c of j.cols) c.g.remove(); } // 다 들어간 글은 조각을 치워 다음 글이 가볍게
    }
    if (el < end) requestAnimationFrame(frame); else { layer.remove(); done(); }
  };
  requestAnimationFrame(frame);
  return fin;
}
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
const SAFE_NAME = { fire: "🔥 화재", sudden: "💥 급발진·돌진", stall: "⚠️ 시동꺼짐" };
const PERIODS = [["today", "오늘"], ["24h", "24시간"], ["3d", "3일"], ["7d", "7일"], ["30d", "30일"], ["custom", "직접"]];

function rangeOf(p, from, to) {
  const now = new Date();
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === "today") return [sod, null];
  if (p === "24h") return [new Date(now - 86400e3), null];
  // 유튜브 전용: 어제 오전 11시 ~ 오늘 오전 11시 (11시 전이면 그 끝까지)
  if (p === "y11") { const end = new Date(sod.getTime() + 11 * 3600e3); return [new Date(end - 86400e3), end]; }
  if (p === "3d") return [new Date(sod - 2 * 86400e3), null];
  if (p === "7d") return [new Date(sod - 6 * 86400e3), null];
  if (p === "30d") return [new Date(sod - 29 * 86400e3), null];
  // 직접: 날짜·시·분까지 (끝 시각의 그 1분까지 포함)
  return [from ? new Date(from) : new Date(sod - 6 * 86400e3), to ? new Date(new Date(to).getTime() + 60e3) : null];
}

// 관심 동호회 글: 동호회 이름 위에 차종 배지 (대시보드 지역 분포의 차종 칩과 같은 모양·색)
//  C = 글 내용(제목·본문)으로 파악된 차종 (단일 차종 동호회라도 다른 차종 얘기면 그 차종)
//  B = 내용에 차종이 없어 단일 차종 동호회의 차종으로 (basic · 대시보드 차종 통계도 이 차종으로 셈)
//  N = 여러 차종·일반 동호회라 내용으로 파악이 안 돼 작성자 닉네임으로 확인한 보유 차량
function carChip(p) {
  let m = modelsIn(p, 1)[0], k = "C", why = "내용으로 파악된 차종";
  // 관심 동호회가 아닌 글(언론·블로그·유튜브·커뮤니티 등)도 제목·내용에 차종이 나오면 표기 (동호회 차종·닉네임 추정은 관심 동호회만)
  if (p.channel !== "cafe" || !p.fav) return m ? carChipHtml(m, k, why) : "";
  if (!m && !otherBrandIn(p)) { m = sourceModel(p, true); k = "B"; why = "내용에 차종이 없어 동호회 차종으로 (단일 차종 동호회)"; }
  if (!m && p.author) { m = nickModel(p.author); k = "N"; why = "닉네임상 확인 보유 차량"; }
  if (!m) return "";
  return carChipHtml(m, k, why);
}
function carChipHtml(m, k, why) {
  const f = carImg(m);
  return `<span class="src-car" style="--c:${mxColor(m)}" title="${why} · ${esc(m)}"><i class="sc-k sc-${k.toLowerCase()}">${k}</i>${f ? `<img src="/img/cars/${f}.webp" alt="" loading="lazy" decoding="async">` : ""}<span>${esc(m.replace(/\s*수소전기버스$/, ""))}</span></span>`;
}
export async function render(root, store, { arg, qs }) {
  // 이슈로 옮긴 글이 들어갈 메뉴: 그 글의 채널만 담는 카테고리 → 채널을 담는 카테고리 → 전체
  const chanCat = (p) => { const cs = (store.settings.categories || []).filter((c) => !c.fav && c.id !== "garbage" && (c.channels || []).includes(p?.channel)); return (cs.find((c) => c.channels.length === 1) || cs[0])?.id || "all"; };
  // '이슈 글만'은 서버에서 거름 (지역 조건일 땐 지역 색인으로 이미 좁혀져 화면에서 거름)
  const srvIssue = () => !!(st.issueOnly && !st.region && !gScope());
  // '가비지 포함 검색': 이슈 글만 담는 메뉴(관심 동호회 등)에서 가비지로 분류된 같은 범위의 글까지 불러옴 (전체 채널 메뉴는 해당 없음)
  const gScope = () => (st.withGarbage && canGarbage ? { channels: cat.channels, fav: !!cat.fav } : null);
  const catId = arg || "all";
  const cats = store.settings.categories || [];
  // 이슈 구분별 메뉴 (#/posts/it-quality …): 전체 채널의 이슈 글 중 그 구분만
  const itArg = (/^it-(\w+)$/.exec(catId) || [])[1];
  const itSel = ITYPE[itArg] ? itArg : "";
  const akwQ = itSel === "accident" ? qs.get("akw") || "" : "";
  const svcQ = itSel === "service" && ITYPE_SUB.service.items.some(([v]) => v === qs.get("svc")) ? qs.get("svc") : "";
  const subName = akwQ || (svcQ ? ITYPE_SUB.service.items.find(([v]) => v === svcQ)[1] : "");
  const cat = itSel ? { id: "all", name: `이슈 구분 · ${ITYPE[itSel].name}${subName ? ` · ${subName}` : ""}`, channels: ["*"], filter: "issue", itype: itSel } : cats.find((c) => c.id === catId) || cats[0] || { id: "all", name: "전체", channels: ["*"] };
  const chList = cat.channels?.includes("*") ? CH_ORDER : CH_ORDER.filter((c) => cat.channels.includes(c));
  const groups = (store.settings.keywordGroups || []).filter((g) => g.role === "issue");
  const canGarbage = cat.filter === "issue" && (cat.channels || []).length > 0 && !cat.channels.includes("*") && cat.channels.length <= 10;
  const hasYt = (cat.channels || []).includes("youtube") || (cat.channels || []).includes("*");
  const ytOnly = (cat.channels || []).length > 0 && cat.channels.every((c) => c === "youtube"); // 유튜브 카테고리에만 '어제 11시~오늘 11시' 버튼
  const st = {
    period: PERIODS.some(([v]) => v === qs.get("period")) ? qs.get("period") : qs.get("q") ? "30d" : "3d", from: qs.get("period") === "custom" ? qs.get("from") || "" : "", to: qs.get("period") === "custom" ? qs.get("to") || "" : "", sort: ["collectedAt", "alertedAt"].includes(qs.get("sort")) ? qs.get("sort") : "time", q: qs.get("q") || "", alertedOnly: qs.get("alerted") === "1",
    issueOnly: qs.get("issue") === "1" || !!itSel, // 이슈 구분별 메뉴는 이슈 글만
    itype: itSel,
    akw: itSel === "accident" ? qs.get("akw") || "" : "", // 대시보드 사건・사고 낱말 (화재 · 급발진 …)
    svc: svcQ, // 응대한 곳 (블루핸즈 · 하이테크센터 · 카마스터 · 기타)
    withGarbage: qs.get("garbage") === "1",
    commented: qs.get("commented") === "1",
    aiOnly: qs.get("ai") === "1",
    src: qs.get("src") || "",
    club: (qs.get("club") || "").toLowerCase(), // 대시보드 '동호회 이슈 순위'에서 누름: 카페 주소 ID
    // 대시보드 '많이 걸린 키워드'에서 누른 키워드: 그 키워드로 '걸린' 글만 (제목·카페 이름 글자 검색이 아님)
    kw: qs.get("kw") || "",
    // 대시보드 '차량 안전 이슈 추이'에서 누른 종류 (fire 화재 · sudden 급발진·돌진 · stall 시동꺼짐)
    safe: SAFE_NAME[qs.get("safe")] ? qs.get("safe") : "",
    // 대시보드 지도에서 누른 지역 (동호회 닉네임으로 추정한 시·도)
    region: qs.get("region") || "",
    // 숏츠 보기: all 전체 · no 숏츠 제외 · only 숏츠만 (예전 '숏츠 제외' 켬 값도 이어받음)
    noFavYt: (() => { try { return localStorage.getItem("hdmon-nofavyt") === "1"; } catch { return false; } })(),
    shorts: (() => { try { const v = localStorage.getItem("hdmon-shorts"); return v || (localStorage.getItem("hdmon-noshorts") === "1" ? "no" : "all"); } catch { return "all"; } })(),
    ch: new Set((qs.get("ch") || "").split(",").filter((c) => CH[c])), sent: new Set((qs.get("sent") || "").split(",").filter((s) => SENT[s])), grp: "", naverOnly: false, dedupe: false, star: false, showHidden: false,
  };
  let all = [];
  let cursor = null;
  let done = false;
  let loading = false;
  let view = [];
  let allSel = false; // '전체 선택' 체크: 기간 안 전체 글(아직 안 불러온 글 포함)을 고른 상태
  let shown = 0;
  const sel = new Set();
  let newestMs = 0;

  root.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(cat.name)}${st.src ? ` <span class="grad">· ${esc(st.src)}</span>` : ""}${st.club ? ` <span class="grad">· ${esc(cafeTitle(st.club))}</span>` : ""}${st.sent.size ? ` <span class="grad">· ${[...st.sent].map((s) => SENT[s].name).join("·")}</span>` : ""}</h1><p>${cat.itype ? `이슈 글 중 '${ITYPE[cat.itype].name}'으로 구분된 게시물 · 구분이 틀리면 배지를 눌러 바꿀 수 있어요 · 위 채널 버튼으로 채널별로` : cat.filter === "garbage" ? "현대차 관련 글 중 설정된 이슈 키워드에 걸리지 않은 글" : cat.filter === "issue" ? "품질·안전 등 이슈 키워드가 걸린 게시물" + (cat.fav ? " · 관심 목록만" : "") : "수집된 현대차 관련 게시물 전체 (가비지 포함)"}</p></div>
      <div class="actions">${store.isEditor() ? `<button class="btn" id="addPost" title="수집이 놓친 글을 주소로 직접 추가">＋ 글 직접 추가</button>` : ""}<button class="btn" id="xlsAll" title="기간 안 전체 글 (화면 필터·검색 그대로)">${XLS_ICON} 전체 엑셀</button></div>
    </div>
    <div class="card filters" id="fCard">
      <button type="button" class="f-toggle" id="fToggle" aria-expanded="false"><span class="f-t">🔎 검색 옵션 보기</span><span class="f-sum" id="fSum"></span><i class="f-car">▾</i></button>
      <div class="f-body"><div class="f-in">
      <div class="frow"><span class="lbl">기간</span>
        <div class="seg" id="period">${[...PERIODS.slice(0, 2), ...(ytOnly ? [["y11", "어제 11시~오늘 11시"]] : []), ...PERIODS.slice(2)].map(([v, l]) => `<button data-v="${v}" class="${st.period === v ? "on" : ""}">${l}</button>`).join("")}</div>
        <span id="custom" style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap"><input type="datetime-local" class="input" id="from" step="60"> ~ <input type="datetime-local" class="input" id="to" step="60"><button class="btn sm" id="applyRange">조회</button><span class="hourq" id="hourq" title="고른 기간(오늘·24시간·3일·7일·30일)을 그 시각 기준으로 맞춤 · 예) 7일 + 오전 10시 → 7일 전 10:00 ~ 오늘 10:00">${[9, 10, 11, 12].map((hh) => `<button type="button" class="btn xs" data-h="${hh}">${hh === 12 ? "정오 12시" : `오전 ${hh}시`}</button>`).join("")}</span></span>
        <div class="seg" id="sort" style="margin-left:auto"><button data-v="time" class="${st.sort === "time" ? "on" : ""}">작성일 기준</button><button data-v="collectedAt" class="${st.sort === "collectedAt" ? "on" : ""}">수집일 기준</button><button data-v="alertedAt" class="${st.sort === "alertedAt" ? "on" : ""}" title="카톡 알림이 나간 시각 기준 (카톡 발송된 글만)">💬 카톡 발송일 기준</button></div>
      </div>
      ${chList.length > 1 ? `<div class="frow"><span class="lbl">채널</span><div class="chips" id="chs">${chList.map((c) => `<button class="chip ${st.ch.has(c) ? "on" : ""}" data-v="${c}">${chIcon(c, true)} ${CH[c].name}</button>`).join("")}</div></div>` : ""}
      <div class="frow"><span class="lbl">성향</span><div class="chips" id="sents"><button class="chip ${st.sent.size ? "" : "on"}" data-all>전체</button>${SENT_ORDER.map((s) => `<button class="chip ${st.sent.has(s) ? "on" : ""}" data-v="${s}">${SENT[s].name}</button>`).join("")}</div>
        <select class="input" id="grp" style="margin-left:8px"><option value="">키워드 그룹 전체</option>${groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
      </div>
      <div class="frow"><div class="qline"><span class="lbl">검색</span><div class="qsteps" id="qsteps"></div><div class="favq" id="favq"></div></div>
        <div class="qhelp"><b>💡 검색 방법</b>
          <span><kbd>,</kbd> 쉼표 = 하나라도 <em>블루핸즈, 하이테크센터, 파란손</em></span>
          <span><kbd>␣</kbd> 띄어쓰기 = 모두 포함 <em>블루핸즈 불친절</em></span>
          <span><kbd>-</kbd> 빼기 = 제외 <em>-광고</em></span>
          <span><kbd>＋</kbd> 결과 내 검색 = 2차·3차로 좁히기</span></div>
        ${(cat.channels || []).some((c) => c === "news" || c === "*") ? `<label class="toggle-row" title="네이버 뉴스(n.news.naver.com)에 올라온 기사만"><span class="switch"><input type="checkbox" id="naverOnly" ${st.naverOnly ? "checked" : ""}><span></span></span><span class="nv-n">N</span>네이버 기사만</label>` : ""}
        <label class="toggle-row"><span class="switch"><input type="checkbox" id="dedupe" ${st.dedupe ? "checked" : ""}><span></span></span>유사 기사 묶기</label>
        ${canGarbage ? `<label class="toggle-row" title="이 메뉴는 이슈 글만 보여 줌 — 켜면 이슈 키워드가 없어 가비지로 분류된 ${esc(cat.name)} 글까지 함께 찾음 (글이 많아 불러오기가 느려질 수 있음)"><span class="switch"><input type="checkbox" id="withGarbage" ${st.withGarbage ? "checked" : ""}><span></span></span>🗑️ 가비지 포함 검색</label>` : ""}
        ${st.club ? `<button class="chip on" id="clubChip" title="눌러서 동호회 조건 지우기">${esc(cafeTitle(st.club))} ✕</button>` : ""}
        ${st.src ? `<button class="chip on" id="srcChip" title="눌러서 매체 조건 지우기">${esc(st.src)} ✕</button>` : ""}
        ${st.region ? `<button class="chip on" id="regionChip" title="눌러서 조건 지우기">📍 ${esc(st.region)} (닉네임 추정) ✕</button>` : ""}
        ${st.safe ? `<button class="chip on" id="safeChip" title="눌러서 조건 지우기">${SAFE_NAME[st.safe]} ✕</button>` : ""}
        ${st.kw ? `<button class="chip on" id="kwChip" title="눌러서 키워드 조건 지우기">🔑 ${esc(st.kw)} ✕</button>` : ""}
        ${hasYt ? `<div class="seg" id="shortsSeg">${[["all", "전체"], ["no", "숏츠 제외"], ["only", "숏츠만"]].map(([v, l]) => `<button data-v="${v}" class="${st.shorts === v ? "on" : ""}">${l}</button>`).join("")}</div>
        <label class="toggle-row" title="관심 유튜브 채널(설정 › 유튜브)의 영상을 목록에서 뺌"><span class="switch"><input type="checkbox" id="noFavYt" ${st.noFavYt ? "checked" : ""}><span></span></span>관심 유튜브 제외</label>` : ""}
        <label class="toggle-row"><span class="switch"><input type="checkbox" id="issueOnly" ${st.issueOnly ? "checked" : ""}><span></span></span>이슈 글만</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" id="alertedOnly" ${st.alertedOnly ? "checked" : ""}><span></span></span>💬 카톡 발송만</label>
        <label class="toggle-row" title="댓글 수가 1개 이상인 글 (언론은 네이버 뉴스 댓글 · 수집 도우미 1.4.0부터)"><span class="switch"><input type="checkbox" id="commented" ${st.commented ? "checked" : ""}><span></span></span>💬 댓글 달린 글만</label>
        <label class="toggle-row" title="AI(Gemini·Claude)가 성향을 분석한 글만 (규칙·직접 지정한 글은 빼고)"><span class="switch"><input type="checkbox" id="aiOnly" ${st.aiOnly ? "checked" : ""}><span></span></span>🤖 AI 분석만</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" id="star"><span></span></span>중요만</label>
        <label class="toggle-row"><span class="switch"><input type="checkbox" id="showHidden"><span></span></span>숨긴 글</label>
      </div>
      </div></div>
    </div>
    <div id="banner"></div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="list-head"><input type="checkbox" class="cbx" id="selAll" title="기간 안 전체 글 선택 (엑셀은 안 불러온 글까지 모두)"><span class="count" id="count">불러오는 중…</span><span class="hint" id="loaded" style="margin-left:12px"></span>${(cat.channels || []).some((c) => c === "cafe" || c === "*") ? `<span class="cg-wrap"><button type="button" class="cg-btn" id="cgBtn" aria-expanded="false">차종 표기 방식 <i>ⓘ</i></button>
        <div class="cg-pop" id="cgPop" hidden role="dialog" aria-label="차종 표기 방식">
          <div class="cg-h">🚗 차종 표기 방식 <small>관심 동호회 글 · 동호회 이름 위</small></div>
          <div class="cg-row"><span class="cg-ex"><span class="src-car" style="--c:#4d8dff"><i class="sc-k sc-c">C</i>투싼</span></span><div><b>내용으로 파악된 차종</b><p>제목·본문에 나온 차종 · <em>수집 즉시</em> 표시</p></div></div>
          <div class="cg-row"><span class="cg-ex"><span class="src-car" style="--c:#3fbf8f"><i class="sc-k sc-b">B</i>그랜저</span></span><div><b>동호회 차종 (basic)</b><p>내용에 차종이 없을 때 <em>단일 차종 동호회</em>의 차종으로 · 예) 그랜저 동호회 글 → 그랜저<br>다른 차종 얘기면 그 차종(C) · 기아 등 타사 차 얘기면 넣지 않음</p></div></div>
          <div class="cg-row"><span class="cg-ex"><span class="src-car" style="--c:#8a6bff"><i class="sc-k sc-n">N</i>싼타페</span></span><div><b>닉네임상 확인 보유 차량</b><p>여러 차종·일반 동호회 글에 차종이 없을 때 작성자 닉네임에서 · 예) <code>싼타페MX5_수원</code> → 싼타페<br>크롬 수집 도우미가 닉네임을 읽은 뒤 <em>몇 분 늦게</em> 붙음 (새로고침)</p></div></div>
          <div class="cg-row"><span class="cg-ex"><span class="cg-empty">공란</span></span><div><b>확인 불가</b><p>내용·동호회 이름·닉네임 어디에도 차종이 없으면 억지로 넣지 않고 비워 둠</p></div></div>
          <div class="cg-foot"><span><b>우선순위</b> 내용 ＞ 동호회 차종 ＞ 닉네임 <small>(서로 달라도 내용)</small></span><span><b>색</b> 배지 = 대시보드 지역 분포의 차종 색 · <i class="sc-k sc-c">C</i> 파랑 · <i class="sc-k sc-b">B</i> 초록 · <i class="sc-k sc-n">N</i> 주황 고정</span><span><b>대시보드 차종 통계</b>는 내용 → 단일 차종 동호회 차종(B)으로 셈 (닉네임은 안 셈)</span></div>
        </div></span>` : ""}</div>
      <div class="posts" id="list"></div>
      <div class="loadmore" id="more"></div>
    </div>
    <div class="bulkbar" id="bulk"><span class="n" id="bn">0개 선택</span>
      <button class="btn sm primary" data-a="xls">${XLS_ICON} 엑셀</button>
      ${store.isEditor() ? `<button class="btn sm kakao" data-a="kakao">💬 카톡 발송</button>` : ""}
      ${store.isEditor() ? `<button class="btn sm" data-a="ai">🤖 AI 성향 재분석</button>
      <select class="input" data-a="sent" style="height:30px"><option value="">성향 지정…</option>${SENT_ORDER.map((s) => `<option value="${s}">${SENT[s].name}</option>`).join("")}</select>
      <select class="input" data-a="itype" style="height:30px" title="고른 이슈 글의 이슈 구분을 바꿈 (다시 분류해도 유지)"><option value="">이슈 구분 지정…</option>${ITYPE_ORDER.map((t) => `<option value="${t}">${ITYPE[t].name}</option>`).join("")}<option value="none">구분 없음</option><option value="auto">자동 구분으로 되돌림</option></select>
      <button class="btn sm" data-a="star">⭐ 중요</button><button class="btn sm" data-a="hide">🙈 숨김/해제</button>
      <button class="btn sm" data-a="garbage" title="이슈가 아닌 글로 옮김 (다시 분류해도 가비지로 남음)">🗑 가비지로 이동(이슈 제외)</button>
      <button class="btn sm" data-a="toissue" title="이슈 등록 — 가비지 글을 이슈 글로 옮김 · 채널 카테고리(예: 인스타그램)로 이동 · 다시 분류해도 이슈로 남음">✅ 가비지에서 제외 (이슈 등록)</button>` : ""}
      <button class="btn sm ghost" data-a="clear">✕ 선택 해제</button></div>`;
  const $q = (s) => root.querySelector(s);
  const bulk = $q("#bulk");
  document.body.append(bulk); // 화면 아래 고정

  const localStr = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  // 기간 버튼을 누르면 옆 달력·시각 칸에도 그 기간을 채워 보여 줌 (칸을 고치고 '조회'를 누르면 '직접'으로 바뀜)
  const fillRange = (v) => {
    if (v === "custom") return;
    const [f, t] = rangeOf(v);
    $q("#from").value = localStr(f); $q("#to").value = localStr(t || new Date());
  };
  segmented($q("#period"), (v) => {
    st.period = v;
    if (v === "custom") { st.from = $q("#from").value; st.to = $q("#to").value; }
    else fillRange(v);
    reload();
  });
  segmented($q("#sort"), (v) => { st.sort = v; reload(); });
  if (st.period === "custom") { $q("#from").value = st.from; $q("#to").value = st.to; } else fillRange(st.period);
  $q("#applyRange").onclick = () => {
    const f = $q("#from").value, t = $q("#to").value;
    if (f && t && f > t) return toast("시작 시각이 끝 시각보다 늦습니다", "err");
    $q('#period button[data-v="custom"]').click(); // '직접'으로 바꾸고 칸의 기간으로 다시 불러옴
  };
  const chipSet = (box, set) => box?.addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (!b) return; set.has(b.dataset.v) ? set.delete(b.dataset.v) : set.add(b.dataset.v); b.classList.toggle("on"); apply(); });
  chipSet($q("#chs"), st.ch);
  // 성향: '전체' 를 누르면 모두 해제, 하나라도 고르면 '전체' 꺼짐
  $q("#sents").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    if (b.hasAttribute("data-all")) st.sent.clear();
    else st.sent.has(b.dataset.v) ? st.sent.delete(b.dataset.v) : st.sent.add(b.dataset.v);
    $q("#sents").querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.hasAttribute("data-all") ? !st.sent.size : st.sent.has(c.dataset.v)));
    reload(); // 성향은 서버에서 걸러 다시 불러옴
  });
  $q("#grp").onchange = (e) => { st.grp = e.target.value; apply(); };
  let qt;
  // 3단계 검색: 1차 검색 → 그 결과 안에서 2차 → 다시 그 안에서 3차
  st.qs = [st.q || ""];
  const Q_PH = ["제목·내용·채널명 (쉼표, = 하나라도 · 띄어쓰기 = 모두 포함 · -단어 = 제외)", "1차 결과 안에서 다시 검색", "2차 결과 안에서 다시 검색"];
  function drawQ() {
    $q("#qsteps").innerHTML = st.qs.map((v, i) => `${i ? `<span class="qarrow">›</span>` : ""}<div class="qstep" data-lv="${i}"><span class="qlv">${i + 1}차</span><input class="input" data-q="${i}" placeholder="${matchMedia("(max-width: 900px), (max-width: 1100px) and (pointer: coarse)").matches ? ["제목·내용·채널명 검색", "1차 결과 안에서 검색", "2차 결과 안에서 검색"][i] : Q_PH[i]}" value="${esc(v)}">${i ? `<button type="button" class="qx" data-qx="${i}" title="이 단계 지우기">✕</button>` : ""}<span class="qcnt" data-qc="${i}"></span></div>`).join("")
      + (st.qs.length < 3 ? `<button type="button" class="btn sm" id="qAdd" ${st.qs[st.qs.length - 1].trim() ? "" : "disabled"} title="지금 결과 안에서 한 번 더 검색">＋ 결과 내 검색</button>` : "");
  }
  drawQ();
  // 즐겨찾는 검색어 (설정 › 즐겨찾는 검색어): 누르면 1차·2차·3차 검색어를 한 번에 채워 바로 검색 · 다시 누르면 검색 지움
  const favQs = (store.settings.favSearches || []).filter((f) => f && (f.q1 || f.q2 || f.q3));
  const favKey = (qs) => qs.map((x) => String(x || "").trim()).join("\u0001");
  const favOf = (f) => [f.q1, f.q2, f.q3].map((x) => String(x || "").trim()).filter(Boolean);
  const drawFav = () => {
    const box = $q("#favq");
    if (!box) return;
    const cur = favKey(st.qs.filter((x) => String(x || "").trim()));
    box.innerHTML = favQs.length ? `<span class="favq-lbl">⭐</span>${favQs.map((f, i) => `<button type="button" class="chip favq-b ${favKey(favOf(f)) === cur ? "on" : ""}" data-fq="${i}" title="${esc(favOf(f).map((q, k) => `${k + 1}차: ${q}`).join(" › "))}">${esc(f.name || favOf(f)[0] || "검색")}</button>`).join("")}` : "";
  };
  drawFav();
  $q("#favq")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fq]");
    if (!b) return;
    const qs = favOf(favQs[+b.dataset.fq]);
    st.qs = b.classList.contains("on") ? [""] : qs.length ? qs : [""];
    drawQ(); drawFav(); apply(); ensureEnough();
  });
  // 오전 9·10·11시 · 정오 12시 기준: 고른 기간(오늘·24시간=1일 · 3일 · 7일 · 30일)을 그 시각에 맞춤
  //  예) 7일 + 10시 → 7일 전 10:00 ~ 오늘 10:00 · '직접'이면 고른 날짜는 그대로 두고 시각만 그 시각으로
  const DAYS = { today: 1, "24h": 1, y11: 1, "3d": 3, "7d": 7, "30d": 30 };
  let hourBase = st.period !== "custom" ? st.period : null;
  const markHour = (hh) => $q("#hourq").querySelectorAll("[data-h]").forEach((x) => x.classList.toggle("primary", +x.dataset.h === hh));
  $q("#period").addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (b) { hourBase = b.dataset.v !== "custom" ? b.dataset.v : null; markHour(null); } });
  $q("#hourq").addEventListener("click", (e) => {
    const b = e.target.closest("[data-h]");
    if (!b) return;
    const hh = +b.dataset.h;
    const at = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, 0);
    let from, to;
    if (hourBase && DAYS[hourBase]) {
      to = at(new Date());
      from = new Date(to); from.setDate(from.getDate() - DAYS[hourBase]);
    } else {
      // 직접 고른 기간: 날짜는 그대로, 시각만
      const f = $q("#from").value ? new Date($q("#from").value) : new Date(Date.now() - 86400e3);
      const t = $q("#to").value ? new Date($q("#to").value) : new Date();
      from = at(f); to = at(t);
      if (from >= to) from.setDate(from.getDate() - 1);
    }
    $q("#from").value = localStr(from); $q("#to").value = localStr(to);
    const base = hourBase;
    $q('#period button[data-v="custom"]').click();
    hourBase = base; // 다른 시각 버튼을 눌러도 같은 기간(예: 7일) 기준으로
    markHour(hh);
  });
  $q("#qsteps").addEventListener("input", (e) => {
    const lv = e.target.dataset.q;
    if (lv == null) return;
    st.qs[+lv] = e.target.value;
    const add = $q("#qAdd");
    if (add) add.disabled = !st.qs[st.qs.length - 1].trim();
    clearTimeout(qt); qt = setTimeout(() => { drawFav(); apply(); ensureEnough(); }, 220);
  });
  $q("#qsteps").addEventListener("click", (e) => {
    if (e.target.closest("#qAdd")) { st.qs.push(""); drawQ(); $q(`[data-q="${st.qs.length - 1}"]`).focus(); apply(); return; }
    const x = e.target.closest("[data-qx]");
    if (x) { st.qs.splice(+x.dataset.qx); drawQ(); drawFav(); apply(); ensureEnough(); }
  });
  if ($q("#noFavYt")) $q("#noFavYt").onchange = (e) => { st.noFavYt = e.target.checked; try { localStorage.setItem("hdmon-nofavyt", st.noFavYt ? "1" : "0"); } catch {} apply(); };
  if ($q("#shortsSeg")) segmented($q("#shortsSeg"), (v) => { st.shorts = v; try { localStorage.setItem("hdmon-shorts", v); } catch {} apply(); });
  $q("#srcChip")?.addEventListener("click", () => { location.hash = `#/posts/${cat.id}`; });
  $q("#clubChip")?.addEventListener("click", () => { location.hash = `#/posts/${cat.id}`; });
  $q("#regionChip")?.addEventListener("click", () => { location.hash = `#/posts/${cat.id}`; });
  $q("#safeChip")?.addEventListener("click", () => { location.hash = `#/posts/${cat.id}`; });
  $q("#kwChip")?.addEventListener("click", () => { location.hash = `#/posts/${cat.id}`; });
  $q("#naverOnly")?.addEventListener("change", (e) => { st.naverOnly = e.target.checked; apply(); });
  for (const k of ["dedupe", "star", "showHidden", "alertedOnly"]) $q(`#${k}`).onchange = (e) => { st[k] = e.target.checked; apply(); };
  $q("#issueOnly").onchange = (e) => { st.issueOnly = e.target.checked; reload(); }; // 서버에서 거르므로 다시 불러옴
  $q("#withGarbage")?.addEventListener("change", (e) => { st.withGarbage = e.target.checked; reload(); });
  $q("#commented").onchange = (e) => { st.commented = e.target.checked; apply(); ensureEnough(); };
  // 차종 표기 방식 안내 (마우스를 올리거나 눌러서 · 밖을 누르거나 Esc로 닫힘)
  // 모바일: 검색 조건은 접어 두고 '🔎 검색 조건'을 누르면 부드럽게 펼침 · 접힌 상태에선 지금 조건을 한 줄로 요약
  {
    const card = $q("#fCard"), tg = $q("#fToggle"), sum = $q("#fSum");
    const summary = () => {
      const on = (sel) => card.querySelector(sel)?.textContent.trim() || "";
      const bits = [on("#period button.on"), on("#sort button.on").replace(/^💬\s*/, "")];
      const sents = [...card.querySelectorAll("#sents .chip.on:not([data-all])")].map((b) => b.textContent.trim());
      if (sents.length) bits.push(sents.join("·"));
      const q = [...card.querySelectorAll("#qsteps input")].map((i) => i.value.trim()).filter(Boolean);
      if (q.length) bits.push(`"${q.join(" › ")}"`);
      const n = [...card.querySelectorAll(".toggle-row input:checked")].length + (card.querySelector("#grp")?.value ? 1 : 0);
      if (n) bits.push(`켜진 조건 ${n}`);
      sum.textContent = bits.filter(Boolean).join(" · ");
    };
    tg.onclick = () => { const o = card.classList.toggle("f-open"); tg.setAttribute("aria-expanded", o); };
    card.addEventListener("click", () => setTimeout(summary, 0));
    card.addEventListener("change", summary);
    card.addEventListener("input", summary);
    requestAnimationFrame(summary);
  }
  { const btn = $q("#cgBtn"), pop = $q("#cgPop");
    if (btn && pop) {
      let pin = false, t = 0;
      const show = (v) => { clearTimeout(t); pop.hidden = !v; btn.setAttribute("aria-expanded", String(v)); };
      const wrap = btn.parentElement;
      wrap.onmouseenter = () => show(true);
      wrap.onmouseleave = () => { if (!pin) t = setTimeout(() => show(false), 150); };
      btn.onclick = (e) => { e.stopPropagation(); pin = !pin || pop.hidden; show(pin); };
      document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) { pin = false; show(false); } });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") { pin = false; show(false); } });
    } }
  $q("#aiOnly").onchange = (e) => { st.aiOnly = e.target.checked; apply(); ensureEnough(); };

  let totalCount = null;
  // gen: 기간·정렬을 바꿀 때마다 1씩 올림 → 그 전에 출발한 불러오기 결과는 버림 (겹치면 회색 줄이 남거나 화면이 멈추던 문제)
  let gen = 0;
  let pending = null; // 지금 진행 중인 불러오기
  async function reload() {
    const g = ++gen;
    totalCount = null;
    const [cf, ct] = rangeOf(st.period, st.from, st.to);
    store.be.countPosts?.({ cat: cat.id, from: cf, to: ct, sort: st.sort, sents: st.sent.size ? [...st.sent] : null, region: st.region || null, issue: srvIssue(), scope: gScope() }).then((n) => { if (g === gen) { totalCount = n; apply(); } }).catch(() => {});
    all = []; cursor = null; done = false; sel.clear(); allSel = false; { const sa = $q("#selAll"); if (sa) sa.checked = false; } newestMs = 0; drawn = []; shown = 0; searching = false; pending = null; loading = false;
    $q("#banner").innerHTML = "";
    $q("#list").innerHTML = Array.from({ length: 8 }, () => `<div class="post"><span></span><div class="skeleton" style="width:30px;height:30px"></div><div><div class="skeleton" style="height:14px;width:70%"></div><div class="skeleton" style="height:10px;width:40%;margin-top:8px"></div></div><div class="skeleton" style="height:12px"></div><div class="skeleton" style="height:12px"></div></div>`).join("");
    await fetchMore();
    if (g === gen) ensureEnough();
  }
  async function fetchMore(pageSize = 300) {
    if (pending) return pending; // 이미 불러오는 중이면 그걸 기다림 (헛돌지 않음)
    if (done) return;
    const g = gen;
    loading = true;
    if (!searching) $q("#more").innerHTML = `<span class="hint">불러오는 중…</span>`;
    pending = (async () => {
      try {
        const [from, to] = rangeOf(st.period, st.from, st.to);
        const r = await store.be.listPosts({ cat: cat.id, from, to, sort: st.sort, pageSize, cursor, sents: st.sent.size ? [...st.sent] : null, region: st.region || null, issue: srvIssue(), scope: gScope() });
        if (g !== gen) return; // 그사이 기간이 바뀜 → 버림
        all.push(...r.items);
        cursor = r.cursor; done = r.done || !r.items.length;
        if (!newestMs && all[0]) newestMs = toDate(all[0].time)?.getTime() || 0;
      } catch (e) {
        if (g !== gen) return;
        toast(e.message, "err", 6000);
        done = true;
      }
    })();
    try { await pending; } finally {
      if (g === gen) { pending = null; loading = false; apply({ keep: true }); }
    }
  }
  // 검색·필터로 보이는 글이 적으면 기간 안의 글을 더 불러옴 (최대 3,000건 · 검색 중이면 끝까지 최대 15,000건)
  let searching = false;
  async function ensureEnough() {
    if (searching) return;
    const g = gen;
    searching = true;
    try {
      // 검색어가 있으면 더 멀리까지 훑음 (30일이면 수만 건이라 3,000건에서 멈추면 오래된 글을 못 찾음)
      // 검색 중이면 결과가 60건을 넘어도 기간 끝까지(최대 15,000건) 다 훑어서 한 번에 보여 줌 — '더 보기'를 계속 누를 필요 없게
      const q = st.qs.some((x) => x.trim());
      // 대시보드에서 눌러 온 조건(안전 이슈 종류·키워드·채널명)도 검색처럼 기간 끝까지 훑음 — 대시보드 숫자와 목록 건수가 맞게
      const deep = q || !!(st.safe || st.kw || st.src || st.club || st.region || st.ch.size || st.itype || st.akw || st.svc);
      const cap = deep ? (gScope() ? 40000 : 15000) : 3000; // 가비지 포함이면 글이 훨씬 많음 (관심 동호회 1주 ≈ 1만 2천 건)
      while (g === gen && !done && (deep || view.length < 60) && all.length < cap) {
        const before = all.length;
        await fetchMore();
        if (g !== gen || all.length === before) break; // 더 늘지 않으면 멈춤
      }
    } finally {
      if (g === gen) { searching = false; if (!view.length) apply({ keep: true }); else updateMoreBtn(); }
    }
  }

  // 검색어: 쉼표(,)로 나누면 '하나라도 포함'(OR) · 띄어쓰기는 '모두 포함'(AND) · -단어 는 제외
  // 예) 블루핸즈, 하이테크센터, 파란손, 멍든손  →  넷 중 하나라도 들어간 글
  //     블루핸즈 불친절, 파란손 -광고          →  (블루핸즈 그리고 불친절) 또는 파란손, 광고 들어간 글은 뺌
  function parseQ(q) {
    const groups = [], exc = [];
    for (const part of String(q).split(/[,，]/)) {
      const g = [];
      for (const w of part.trim().split(/\s+/).filter(Boolean)) {
        if (w.startsWith("-") && w.length > 1) exc.push(norm(w.slice(1)));
        else g.push(norm(w));
      }
      if (g.length) groups.push(g);
    }
    return { groups, exc, inc: groups.flat() };
  }
  const hit = (p, { groups, exc }) => {
    // 제목·내용 + 채널·매체 이름(설정에서 바꾼 이름 포함 · 예: '인싸' → 인싸 케이k彡 영상)
    //  (대시보드 '많이 걸린 키워드' 클릭은 따로 '실제로 걸린 키워드'로만 거르므로 동호회 이름에 걸리지 않음)
    const t = norm(`${p.title} ${p.desc} ${sourceName(p) || ""} ${p.source || ""}`);
    return (!groups.length || groups.some((g) => g.every((w) => t.includes(w)))) && !exc.some((w) => t.includes(w));
  };
  let drawn = []; // 지금 화면에 그려진 글 id (순서대로)
  function apply({ keep = false } = {}) {
    view = all.filter((p) => {
      if (!st.showHidden && p.hidden) return false;
      if (st.star && !p.star) return false;
      if (st.commented && !(p.comments > 0)) return false;
      if (st.aiOnly && !["gemini", "claude"].includes(p.sentimentBy)) return false;
      if (st.issueOnly && !(p.isIssue || p.must)) return false;
      if (st.itype && itypeOf(p) !== st.itype) return false;
      if (st.akw && !(p.itypeKw || []).includes(st.akw)) return false;
      if (st.svc && svcOf(p) !== st.svc) return false;
      if (st.shorts === "no" && isShorts(p)) return false;
      if (st.shorts === "only" && !isShorts(p)) return false;
      if (hasYt && st.noFavYt && p.channel === "youtube" && p.fav) return false;
      if (st.src && (sourceName(p) || p.source) !== st.src && p.source !== st.src) return false;
      if (st.club && clubOf(p) !== st.club) return false;
      if (st.alertedOnly && !p.alerted) return false;
      if (st.dedupe && p.dupOf) return false;
      if (st.naverOnly && !isNaverNews(p)) return false;
      if (st.ch.size && !st.ch.has(p.channel)) return false;
      if (st.sent.size && !st.sent.has(p.sentiment)) return false;
      if (st.grp && !(p.kwGroups || []).includes(st.grp)) return false;
      // 통계 키는 ~ * . / [ ] 를 띄어쓰기로 바꿔 저장되므로 같은 방식으로 맞춰 비교 (예: '역주행~고속도로' = '역주행 고속도로')
      if (st.region && p.region !== st.region) return false;
      if (st.safe && !((p.isIssue || p.must) && safeKinds(p).includes(st.safe))) return false;
      if (st.kw && !(p.kw || []).some((k) => kwKey(k) === kwKey(st.kw))) return false;
      return true;
    });
    // 검색 단계마다 앞 단계 결과 안에서 다시 거름 · 단계별 남은 건수 표시
    st.qs.forEach((q, i) => {
      const pq = parseQ(q);
      if (pq.groups.length || pq.exc.length) view = view.filter((p) => hit(p, pq));
      const c = $q(`[data-qc="${i}"]`);
      if (c) c.textContent = q.trim() ? `${fmtNum(view.length)}건` : "";
    });
    if (allSel) { view.forEach((p) => sel.add(p.id)); updateBulk(); }
    // keep: 새로 불러온 글만 반영 — 앞부분이 그대로면 다시 그리지 않고 모자란 만큼만 효과 없이 이어 붙임
    const same = keep && drawn.length && view.length >= drawn.length && drawn.every((id, i) => view[i]?.id === id);
    if (same) {
      if (shown < 80) renderMore(true);
      else updateMoreBtn();
    } else {
      shown = 0;
      drawn = [];
      $q("#list").innerHTML = "";
      renderMore(keep && !!all.length);
    }
    // 왼쪽: 기간 안 전체 건수(서버 집계) · 조건으로 거른 경우 그 건수 / 오른쪽: 불러온 글 수
    const total = totalCount ?? (done ? all.length : null);
    const filtered = view.length !== all.length;
    const pName = st.period === "y11" ? "어제 11시~오늘 11시에" : st.period === "custom" ? "고른 기간에" : `${PERIODS.find(([v]) => v === st.period)?.[1] || ""}${st.period === "today" ? "" : " 동안"}`;
    const basis = st.sort === "alertedAt" ? `<span class="basis" title="카톡 알림이 나간 시각 기준입니다 (최신 발송이 위)">ⓘ ${pName} 💬 카톡 발송된 글</span>` : `<span class="basis" title="${st.sort === "time" ? "글이 실제로 쓰인 날짜 기준입니다. 예전에 쓰였지만 오늘 처음 수집된 글은 그 글이 쓰인 날짜에 들어갑니다." : "시스템이 수집한 날짜 기준입니다. 예전에 쓰인 글도 이번에 처음 수집됐으면 들어갑니다."}">ⓘ ${pName} ${st.sort === "time" ? "작성된" : "수집된"} ${cat.filter === "issue" ? "이슈 " : ""}글</span>`;
    $q("#count").innerHTML = `${basis}<b>${total != null ? fmtNum(total) : `${fmtNum(all.length)}+`}</b>건${filtered ? ` <span class="hint">·</span> <span class="cnt-hit">조건에 맞는 글 <b>${fmtNum(view.length)}</b>건</span>${done ? "" : `<span class="hint"> (불러온 글 중)</span>`}` : ""}`;
    $q("#loaded").textContent = `불러온 글 ${fmtNum(all.length)}건${done ? "" : " · 아래로 내리면 더 불러옴"}`;
    updateBulk();
  }

  function words(p) {
    const inc = st.qs.flatMap((q) => parseQ(q).inc);
    return [...(p.kw || []).flatMap((k) => k.split("*")), ...inc];
  }
  // 조회수 · 좋아요 · 댓글수 (수집한 곳에서 보이는 숫자만 · 1만 이상은 '1.2만')
  const IC = {
    views: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5Zm0 11.2A4.2 4.2 0 1 1 12 7.8a4.2 4.2 0 0 1 0 8.4Zm0-6.4a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z"/></svg>`,
    comments: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"/></svg>`,
    likes: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C1 8.4 3 5 6.4 5c2 0 3.4 1.1 4.1 2.3h3C14.2 6.1 15.6 5 17.6 5 21 5 23 8.4 21.6 11.7 19.5 16.4 12 21 12 21Z"/></svg>`,
  };
  const compact = (n) => (n >= 1e8 ? `${(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}억` : n >= 1e4 ? `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}만` : fmtNum(n)).replace(".0", "");
  const statsHtml = (p) => [["views", "조회수"], ["likes", "좋아요"], ["comments", "댓글수"]]
    .filter(([k]) => typeof p[k] === "number")
    .map(([k, t]) => `<span class="pstat ps-${k}" title="${t} ${fmtNum(p[k])}">${IC[k]}${compact(p[k])}</span>`).join("");
  // 썸네일: 저장된 것이 없어도 유튜브는 영상 ID로 만들어 모두 보이게
  //  숏츠 = 흐리고 어둡게 깐 배경 위에 세로 원본(oar2) 그림을 가운데 · 일반 영상 = 꽉 채움
  function thumbHtml(p) {
    const vid = p.channel === "youtube" ? (String(p.url || "").match(/[?&]v=([\w-]{6,})/) || String(p.url || "").match(/shorts\/([\w-]{6,})/) || [])[1] : null;
    const base = p.thumb || (vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : "");
    if (!base) return "";
    if (isShorts(p) && vid) {
      // 숏츠 세로 원본 oar2(1080×1920) → 없으면 hq720(1280×720) → 저장된 썸네일 · 흐린 배경도 hqdefault 로 (mqdefault는 모바일에서 뭉개짐)
      const yt = (n) => `https://i.ytimg.com/vi/${esc(vid)}/${n}.jpg`;
      return `<span class="thumb thumb-s" style="--tb:url('${yt("hqdefault")}'),url('${esc(base)}')"><img loading="lazy" src="${yt("oar2")}" data-fb="${yt("hq720")} ${esc(base)}" onload="ytThumbFix(this)" onerror="ytThumbFix(this)" alt=""></span>`;
    }
    // 유튜브 일반 영상: 모바일(카드 폭 꽉 채움)은 고화질 hq720(1280×720) · PC(작은 칸)는 hqdefault(480×360) — mqdefault(320×180)는 모바일에서 흐릿함
    //  hq720 이 없는 옛·저화질 영상은 hqdefault → 저장된 썸네일 순으로
    //  (유튜브는 없는 그림도 120×90 회색 그림을 주고 오류로 안 끝날 때가 있어, 너비 120 이하면 다음 것으로)
    if (vid) {
      const yt = (n) => `https://i.ytimg.com/vi/${esc(vid)}/${n}.jpg`;
      return `<span class="thumb"><picture><source media="(max-width: 720px)" srcset="${yt("hq720")}"><img loading="lazy" src="${yt("hqdefault")}" data-fb="${esc(base)}" onload="ytThumbFix(this)" onerror="ytThumbFix(this)" alt=""></picture></span>`;
    }
    return `<span class="thumb"><img loading="lazy" src="${esc(base)}" alt=""></span>`;
  }
  // 이슈 구분 칸: 배지 (담당자는 눌러서 바꿈) · 구분이 없는 이슈 글은 담당자에게만 '＋ 구분' 자리
  function itypeCell(p) {
    const t = itypeOf(p);
    if (t) return itypeBadge(t, itypeKwOf(t, p), { manual: !!p.itypeManual });
    return store.isEditor() && (p.isIssue || p.must) ? `<span class="ity-none" title="이슈 구분 없음 · 눌러서 지정">＋ 구분</span>` : "";
  }
  function kwKey(k) { return String(k || "").replace(/[.~*/[\]]/g, " ").replace(/\s+/g, " ").trim(); }
  function rowHtml(p, i) {
    const badges = [
      p.alerted ? `<span class="badge b-kakao" title="${esc(`카톡 발송 ${fmtTime(p.alertedAt, true)} · ${(p.alertedTo || []).join(", ")}`)}">💬 카톡 발송${p.alertedAt ? ` <small class="k-at">${esc(fmtTime(p.alertedAt))}</small>` : ""}</span>` : "",
      sentBadge(p.sentiment, p.sentimentBy, p.sentimentReason),
      p.must ? `<span class="badge b-info">필수 수집</span>` : "",
      st.withGarbage && !(p.isIssue || p.must) ? `<span class="badge b-neu" title="이슈 키워드가 없어 가비지로 분류된 글 ('가비지 포함 검색'으로 함께 보임)">🗑️ 가비지</span>` : "",
      p.unknownModel ? `<span class="badge b-neu" title="차량 사고·화재 글인데 현대차 차종이 안 나옴">차종미상</span>` : "",
      p.fav ? `<span class="badge b-info">⭐ 관심</span>` : "",
      p.dupCount ? `<span class="badge b-warn">유사 ${p.dupCount}건</span>` : "",
      p.channel === "cafe" ? `<a class="badge b-search" href="${esc(cafeSearchUrl(p.title))}" target="_blank" rel="noopener" title="제목을 눌러도 글이 안 보이면 (미가입·등급 제한 등) 네이버 검색으로 열어 보세요">🔍 검색</a>` : "",
      ...(p.kw || []).slice(0, 4).map((k) => `<span class="badge b-kw">#${esc(k)}</span>`),
      p.star ? `<span class="badge b-warn">⭐ 중요</span>` : "",
      p.manualGarbage ? `<span class="badge b-neu" title="담당자가 가비지로 옮긴 글">🗑 직접 가비지</span>` : "",
      p.manualIssue ? `<span class="badge b-info" title="담당자가 가비지에서 제외해 이슈로 옮긴 글">✅ 직접 이슈</span>` : "",
      // 일일동향 확장 프로그램(오전 일일동향 수집)과 맞춘 글: 확장이 찾은 부정 이슈 · 확장 결과에 없어 이슈에서 내린 글
      p.extSync === "issue" ? `<span class="badge b-daily" title="${esc(`온라인 오전 일일동향 확장 프로그램에서 반영된 부정 이슈${p.extCat ? ` · ${p.extCat}` : ""}${p.extCar && p.extCar !== "-" ? ` · ${p.extCar}` : ""}${p.extSummary ? ` · ${p.extSummary}` : ""}`)}">📋 일일동향</span>` : "",
      p.extSync === "out" ? `<span class="badge b-neu" title="일일동향 확장 프로그램 결과에 없어 이슈에서 내린 글 (같은 동호회·커뮤니티·기간)">📋 일일동향 제외</span>` : "",
      p.memo ? `<span class="badge b-kw">📝 메모</span>` : "",
    ].join("");
    const w = words(p);
    const regionB = p.region ? `<span class="badge b-region" title="작성자 닉네임 '${esc(p.author || "")}' 에서 추정한 지역">📍${esc(p.regionPlace && p.regionPlace !== p.region ? `${p.region} ${p.regionPlace}` : p.region)}</span>` : "";
    const tm = p.postedAt || p.postedDay ? fmtTime(p.postedAt || p.time) : fmtTime(p.time);
    return `<div class="post ${sel.has(p.id) ? "sel" : ""} ${p.hidden ? "hid" : ""} ${p.alerted ? "alerted" : ""}" data-id="${esc(p.id)}" style="--i:${i}">
      <input type="checkbox" class="cbx" ${sel.has(p.id) ? "checked" : ""}>
      ${chIcon(p.channel, false, p)}
      <div class="pbody">${thumbHtml(p)}<div class="ptext">${srcPill(p)}${naverN(p)}<span class="tl"><span class="tl-in"><a class="title" href="${esc(p.url)}" target="_blank" rel="noopener">${highlight(p.title, w)}</a></span></span>${isShorts(p) ? `<span class="badge b-shorts">🎬 shorts</span>` : ""}${regionB}
        ${p.desc ? `<div class="desc">${highlight(p.desc, w)}</div>` : ""}<div class="meta">${regionB.replace("b-region", "b-region r-meta")}${statsHtml(p)}${badges}</div></div></div>
      <div class="ity-col${store.isEditor() && (p.isIssue || p.must) ? " ity-edit" : ""}" data-ity>${itypeCell(p)}</div>
      <div class="src">${carChip(p)}<span class="src-nm">${esc(sourceName(p) || CH[p.channel]?.name || "")}</span><small>${esc(CH[p.channel]?.name || "")}</small></div>
      <div class="tm">${esc(tm)}<small>${st.sort === "alertedAt" || p.alerted ? `수집 ${esc(fmtTime(p.collectedAt))}` : `${ago(p.collectedAt)} 수집`}</small>${p.alerted && p.alertedAt ? `<small class="tm-kk">💬 발송 ${esc(fmtTime(p.alertedAt))}</small>` : ""}</div>
      <div class="more"></div>
    </div>`;
  }
  function renderMore(quiet = false) {
    const next = view.slice(shown, shown + Math.max(1, 80 - (quiet ? shown % 80 : 0)));
    if (!next.length && !shown) {
      const msg = loading || searching ? "찾는 중…" : "조건에 맞는 게시물이 없습니다";
      const empty = $q("#list .empty");
      if (empty) empty.innerHTML = `<div class="big">🔭</div>${msg}`; // 같은 자리에서 글자만 바꿈
      else $q("#list").innerHTML = `<div class="empty"><div class="big">🔭</div>${msg}</div>`;
    } else {
      $q("#list .empty")?.remove();
      const html = next.map((p, i) => rowHtml(p, i)).join("");
      $q("#list").insertAdjacentHTML("beforeend", quiet ? html.replace(/class="post /g, 'class="post quiet ') : html);
      drawn.push(...next.map((p) => p.id));
    }
    shown += next.length;
    updateMoreBtn();
  }
  function updateMoreBtn() {
    if (searching && !done) { $q("#more").innerHTML = `<span class="hint">찾는 중… 불러온 글 ${fmtNum(all.length)}건</span>`; return; }
    $q("#more").innerHTML = shown < view.length || !done ? `<button class="btn" id="moreBtn">더 보기 ↓</button>` : `<span class="hint">끝 · ${fmtNum(view.length)}건</span>`;
    $q("#moreBtn")?.addEventListener("click", more);
  }
  async function more() {
    if (shown < view.length) return renderMore();
    await fetchMore();
  }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: "400px" });
  io.observe($q("#more"));

  const byId = (id) => all.find((p) => p.id === id);
  function refreshRow(id) {
    const p = byId(id);
    const el = $q(`.post[data-id="${CSS.escape(id)}"]`);
    if (!p || !el) return;
    const open = el.classList.contains("open");
    const n = h(rowHtml(p, 0));
    n.style.animation = "none";
    el.replaceWith(n);
    if (open) toggleMore(n);
  }

  function toggleMore(el) {
    const p = byId(el.dataset.id);
    const box = el.querySelector(".more");
    if (el.classList.toggle("open")) {
      box.innerHTML = `
        <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:8px">
          ${p.sentimentReason ? `<div class="hint">🤖 ${esc(p.sentimentReason)}</div>` : ""}
          <div class="hint">검색어: ${esc(p.query || "-")} · 키워드 그룹: ${esc((p.kwGroups || []).join(", ") || "-")} · 작성 ${esc(fmtTime(p.postedAt, true) || p.postedDay || "-")} · 수집 ${esc(fmtTime(p.collectedAt, true))}</div>
          ${store.isEditor() ? `<input class="input" data-memo placeholder="메모 (Enter 로 저장)" value="${esc(p.memo || "")}">` : p.memo ? `<div>📝 ${esc(p.memo)}</div>` : ""}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${store.isEditor() ? `<select class="input" data-sent style="height:30px">${SENT_ORDER.map((s) => `<option value="${s}" ${p.sentiment === s ? "selected" : ""}>${SENT[s].name}</option>`).join("")}</select>
          <button class="btn sm" data-ai>🤖 AI 재분석</button><button class="btn sm" data-star>${p.star ? "중요 해제" : "⭐ 중요"}</button><button class="btn sm" data-hide>${p.hidden ? "숨김 해제" : "🙈 숨김"}</button>` : ""}
          <a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener">원문 ↗</a>
        </div>`;
    } else box.innerHTML = "";
  }

  // 성향 지정: 서버가 게시물 · 통계 · 실시간 피드를 함께 바꿈
  async function setSent(ids, sentiment) {
    const r = await store.be.setSentiment(ids, sentiment);
    for (const id of ids) Object.assign(byId(id) || {}, { sentiment, sentimentBy: "manual", sentimentReason: r?.reason || `${store.me.name || "담당자"} 지정` });
  }
  // 이슈 구분 바꾸기: 서버가 게시물 · 일별 통계 · 실시간 피드 배지를 함께 바꿈 ("" = 자동으로 되돌림 · "none" = 구분 없음)
  async function setItype(ids, t) {
    await store.be.setIssueType(ids, t);
    for (const id of ids) { const p = byId(id); if (!p) continue; if (t) p.itypeManual = t; else delete p.itypeManual; }
  }
  // 배지를 누르면 고를 수 있는 작은 메뉴
  function itypeMenu(cell, id) {
    document.querySelector(".ity-menu")?.remove();
    const p = byId(id);
    if (!p) return;
    const cur = p.itypeManual || "";
    const auto = ITYPE[p.itype] ? ITYPE[p.itype].name : "구분 없음";
    const m = h(`<div class="ity-menu" role="menu"><div class="ity-mh">이슈 구분 바꾸기</div>${ITYPE_ORDER.map((t) => `<button type="button" data-t="${t}" class="${itypeOf(p) === t ? "on" : ""}">${itypeBadge(t, [], { mini: true })}</button>`).join("")}<button type="button" data-t="none" class="ity-mx ${cur === "none" ? "on" : ""}">구분 없음</button>${cur ? `<button type="button" data-t="" class="ity-mx">↺ 자동 구분으로 (${esc(auto)})</button>` : ""}</div>`);
    document.body.append(m);
    const r = cell.getBoundingClientRect();
    const w = m.offsetWidth, hh = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    m.style.top = `${r.bottom + hh + 8 > innerHeight ? Math.max(8, r.top - hh - 6) : r.bottom + 6}px`;
    const close = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", close, true); } };
    setTimeout(() => document.addEventListener("pointerdown", close, true), 0);
    m.onclick = async (ev) => {
      const b = ev.target.closest("button[data-t]");
      if (!b) return;
      const t = b.dataset.t;
      m.remove(); document.removeEventListener("pointerdown", close, true);
      if (t === cur && t !== "") return;
      try {
        await setItype([id], t);
        toast(t ? `이슈 구분을 '${t === "none" ? "구분 없음" : ITYPE[t].name}'(으)로 바꿨습니다` : "자동 구분으로 되돌렸습니다");
        if (st.itype && itypeOf(byId(id)) !== st.itype) apply(); else refreshRow(id);
      } catch (err) { toast(err.message, "err", 6000); }
    };
  }
  async function patch(ids, data) {
    for (const id of ids) {
      await store.be.updatePost(id, data);
      Object.assign(byId(id) || {}, data);
    }
  }
  async function runAi(ids) {
    toast(`${ids.length}건 AI 분석 중… (Gemini → 한도 초과 시 Claude)`, "info");
    const r = await store.be.analyze(ids);
    for (const x of r.results) Object.assign(byId(x.id) || {}, { sentiment: x.sentiment, sentimentBy: x.by, sentimentReason: x.reason });
    toast(`AI 분석 완료 ${r.results.length}건 (${[...new Set(r.results.map((x) => x.by))].join(", ")})`);
    return r;
  }

  $q("#list").addEventListener("click", async (e) => {
    const row = e.target.closest(".post");
    if (!row) return;
    const id = row.dataset.id;
    if (e.target.matches(".cbx")) {
      e.target.checked ? sel.add(id) : sel.delete(id);
      allSel = false; { const sa = $q("#selAll"); if (sa) sa.checked = false; }
      row.classList.toggle("sel", e.target.checked);
      return updateBulk();
    }
    if (e.target.closest("a, input, select")) return;
    const ic = e.target.closest(".ity-edit");
    if (ic) { e.stopPropagation(); return itypeMenu(ic, id); }
    const b = e.target.closest("button");
    if (b) {
      const p = byId(id);
      try {
        if (b.matches("[data-ai]")) await busy(b, () => runAi([id]));
        if (b.matches("[data-star]")) await patch([id], { star: !p.star });
        if (b.matches("[data-hide]")) await patch([id], { hidden: !p.hidden });
        refreshRow(id);
      } catch (err) { toast(err.message, "err", 6000); }
      return;
    }
    toggleMore(row);
  });
  $q("#list").addEventListener("change", async (e) => {
    const row = e.target.closest(".post");
    if (row && e.target.matches("[data-sent]")) {
      await setSent([row.dataset.id], e.target.value);
      toast("성향을 바꿨습니다");
      refreshRow(row.dataset.id);
    }
  });
  $q("#list").addEventListener("keydown", async (e) => {
    if (e.key === "Enter" && e.target.matches("[data-memo]")) {
      const id = e.target.closest(".post").dataset.id;
      await patch([id], { memo: e.target.value.slice(0, 500) });
      toast("메모를 저장했습니다");
      refreshRow(id);
    }
  });

  $q("#selAll").onchange = (e) => {
    allSel = e.target.checked;
    (e.target.checked ? view : view.slice(0, shown)).forEach((p) => (e.target.checked ? sel.add(p.id) : sel.delete(p.id)));
    if (!e.target.checked) sel.clear();
    root.querySelectorAll(".post").forEach((r) => { r.classList.toggle("sel", sel.has(r.dataset.id)); r.querySelector(".cbx").checked = sel.has(r.dataset.id); });
    updateBulk();
  };
  function updateBulk() {
    bulk.classList.toggle("on", sel.size > 0);
    bulk.querySelector("#bn").textContent = allSel && !done ? `${fmtNum(sel.size)}개 선택 · 엑셀은 전체 ${fmtNum(totalCount ?? sel.size)}건` : `${fmtNum(sel.size)}개 선택`;
    // '가비지에서 제외 (이슈 등록)'은 가비지 카테고리에서만 · '가비지로 이동(이슈 제외)'은 가비지 밖에서만
    bulk.querySelector('[data-a="toissue"]')?.toggleAttribute("hidden", cat.id !== "garbage");
    bulk.querySelector('[data-a="garbage"]')?.toggleAttribute("hidden", cat.id === "garbage");
  }
  const selected = () => all.filter((p) => sel.has(p.id));
  bulk.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    const ids = [...sel];
    try {
      if (b.dataset.a === "xls") return allSel ? exportAll() : exportExcel(selected(), cat.name, store);
      if (b.dataset.a === "clear") { sel.clear(); allSel = false; const sa = $q("#selAll"); if (sa) sa.checked = false; apply(); return; }
      if (b.dataset.a === "garbage") {
        const allG = selected().every((p) => p.manualGarbage);
        const ok = await modal(allG ? "가비지에서 되돌리기" : "가비지로 이동", `<p>고른 글 <b>${ids.length}건</b>을 ${allG ? "원래 분류로 되돌립니다." : "<b>가비지</b>로 옮깁니다.<br><span class='hint'>이슈 카테고리 목록·통계에서 빠지고 '가비지'에서 볼 수 있습니다. 다시 분류해도 가비지로 남습니다.</span>"}</p>`, { ok: allG ? "되돌리기" : "가비지로 이동", danger: !allG });
        if (!ok) return;
        await busy(b, async () => {
          const r = await store.be.moveToGarbage(ids, allG);
          const anim = suckInto(ids, (id) => (allG ? chanCat(all.find((p) => p.id === id)) : "garbage"), allG ? "magic" : "trash");
          toast(`${r.moved}건을 ${allG ? "되돌렸습니다" : "가비지로 옮겼습니다"}`);
          const changes = [];
          for (const p of selected()) { const before = { ...p }; Object.assign(p, allG ? { manualGarbage: false, isIssue: true } : { manualGarbage: true, manualIssue: false, isIssue: false, must: false, alert: false }); changes.push({ before, after: { ...p } }); }
          store.emit({ type: "moved", changes });
          // 가비지로 옮긴 글은 이슈 카테고리 · '이슈 글만' 목록에서 바로 빠짐 / 되돌린 글은 가비지 목록에서 빠짐
          const gone = allG ? cat.id === "garbage" : cat.id !== "garbage" && (cat.id !== "all" || st.issueOnly);
          if (gone) { const gs = new Set(ids); anim.then(() => { all = all.filter((p) => !gs.has(p.id)); if (totalCount != null) totalCount = Math.max(0, totalCount - changes.length); apply(); }); }
          sel.clear();
        });
      }
      if (b.dataset.a === "toissue") {
        const g = selected().filter((p) => !(p.isIssue || p.must) || p.manualGarbage);
        if (!g.length) return toast("고른 글은 이미 이슈 글입니다");
        const ok = await modal("가비지에서 제외 (이슈 등록)", `<p>고른 글 중 가비지 <b>${g.length}건</b>을 <b>이슈 글</b>로 옮깁니다.<br><span class='hint'>각 채널 카테고리(예: 인스타그램 · 동호회 · 언론)와 대시보드 이슈 통계에 들어가고, 다시 분류해도 이슈로 남습니다.</span></p>`, { ok: "이슈로 옮기기" });
        if (!ok) return;
        await busy(b, async () => {
          const r = await store.be.moveToGarbage(g.map((p) => p.id), false, "issue");
          const anim = suckInto(g.map((p) => p.id), (id) => chanCat(g.find((p) => p.id === id)), "magic");
          toast(`${r.moved}건을 이슈 글로 옮겼습니다`);
          const changes = g.map((p) => { const before = { ...p }; Object.assign(p, { manualGarbage: false, manualIssue: true, isIssue: true }); return { before, after: { ...p } }; });
          store.emit({ type: "moved", changes });
          if (cat.id === "garbage") { const gs = new Set(g.map((p) => p.id)); anim.then(() => { all = all.filter((p) => !gs.has(p.id)); if (totalCount != null) totalCount = Math.max(0, totalCount - g.length); apply(); }); }
          sel.clear();
        });
      }
      if (b.dataset.a === "kakao") {
        if (ids.length > 20) return toast("카톡 발송은 한 번에 20건까지 고를 수 있습니다", "err");
        const body = await modal(`카톡 발송 · ${ids.length}건`, `<div style="display:flex;flex-direction:column;gap:10px">
          <label class="toggle-row"><input type="radio" name="kto" value="me" checked> 나에게만 보내기</label>
          <label class="toggle-row"><input type="radio" name="kto" value="all"> 알림 받는 모든 담당자에게 보내기 (카톡 연결 + 알림 켠 사람)</label>
          <p class="hint" style="margin:0">고른 글마다 한 통씩 보냅니다. 받은 글에는 '💬 카톡 발송' 표시가 붙습니다.</p></div>`, { ok: "보내기" });
        if (!body) return;
        const to = body.querySelector("input[name=kto]:checked").value;
        await busy(b, async () => {
          const r = await store.be.kakaoShare(ids, to);
          for (const p of selected()) Object.assign(p, { alerted: true, alertedAt: new Date(), alertedTo: [...new Set([...(p.alertedTo || []), ...r.people])] });
          toast(`카톡 ${r.sent}통 보냈습니다 (${r.people.join(", ")})${r.fails.length ? ` · 실패 ${r.fails.length}명` : ""}`, r.fails.length ? "err" : "ok", 6000);
        });
      }
      if (b.dataset.a === "ai") {
        if (ids.length > 100) return toast("AI 분석은 한 번에 100건까지 고를 수 있습니다", "err");
        await busy(b, () => runAi(ids));
      }
      if (b.dataset.a === "star") await busy(b, () => patch(ids, { star: !selected().every((p) => p.star) }));
      if (b.dataset.a === "hide") await busy(b, () => patch(ids, { hidden: !selected().every((p) => p.hidden) }));
      apply();
    } catch (err) { toast(err.message, "err", 6000); }
  });
  bulk.querySelector('select[data-a="itype"]')?.addEventListener("change", async (e) => {
    const v = e.target.value;
    if (!v) return;
    const ids = [...sel].filter((id) => { const p = byId(id); return p && (p.isIssue || p.must); });
    if (!ids.length) { e.target.value = ""; return toast("이슈 글을 골라 주세요 (가비지 글은 이슈 구분이 없어요)", "err"); }
    try {
      await setItype(ids, v === "auto" ? "" : v);
      toast(`${ids.length}건 이슈 구분을 ${v === "auto" ? "자동 구분으로 되돌렸습니다" : v === "none" ? "'구분 없음'으로 바꿨습니다" : `'${ITYPE[v].name}'(으)로 바꿨습니다`}`);
    } catch (err) { toast(err.message, "err", 6000); }
    e.target.value = "";
    apply();
  });
  bulk.querySelector('select[data-a="sent"]')?.addEventListener("change", async (e) => {
    if (!e.target.value) return;
    await setSent([...sel], e.target.value);
    toast(`${sel.size}건 성향을 '${SENT[e.target.value].name}'(으)로 바꿨습니다`);
    e.target.value = "";
    apply();
  });
  $q("#addPost")?.addEventListener("click", async (e) => {
    setTimeout(() => {
      const box = [...document.querySelectorAll(".modal-back .mbody")].pop();
      const u = box?.querySelector("#apUrl");
      if (!u) return;
      let last = "";
      const localStr = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
      const go = async () => {
        const v = u.value.trim();
        if (!/^https?:\/\//.test(v) || v === last) return;
        last = v;
        const st = box.querySelector("#apStatus");
        st.textContent = "글 정보를 읽는 중…";
        try {
          const r = await store.be.previewPostUrl(v);
          if (u.value.trim() !== v) return;
          if (!r.ok) { st.innerHTML = `⚠️ 자동으로 못 읽음 (${esc(r.reason || "")}) — 제목을 직접 넣어 주세요`; box.querySelector("#apTitle").focus(); return; }
          const t = box.querySelector("#apTitle"), d = box.querySelector("#apDate"), ds = box.querySelector("#apDesc");
          if (r.title) t.value = r.title;
          if (r.postedAt) d.value = localStr(new Date(r.postedAt));
          if (r.desc && !ds.value) ds.value = r.desc;
          st.textContent = `✓ 자동으로 채웠습니다${r.postedAt ? "" : " (작성 일시는 못 찾음)"} — 필요하면 고쳐서 추가하세요`;
        } catch (err) { st.textContent = `⚠️ 자동으로 못 읽음 (${err.message}) — 직접 넣어 주세요`; }
      };
      u.addEventListener("paste", () => setTimeout(go, 50));
      u.addEventListener("change", go);
      u.addEventListener("blur", go);
    }, 0);
    const body = await modal("글 직접 추가", `<div style="display:flex;flex-direction:column;gap:10px">
      <label class="field">글 주소 (URL) — 넣으면 제목·작성 일시가 자동으로 채워집니다<input class="input" id="apUrl" placeholder="https://…"></label>
      <div class="hint" id="apStatus" style="margin-top:-4px"></div>
      <label class="field">제목<input class="input" id="apTitle"></label>
      <label class="field">작성 일시 (모르면 비워 두기 → 지금 시각)<input class="input" id="apDate" type="datetime-local"></label>
      <label class="field">내용 요약 (선택 · 키워드·성향 판단에 씀)<textarea class="input" id="apDesc" rows="3"></textarea></label>
      <p class="hint" style="margin:0">뽐뿌처럼 서버 접속을 막는 사이트나 로그인이 필요한 카페 글은 자동으로 못 읽으니 제목을 직접 넣어 주세요. 채널은 주소로 자동으로 정합니다 (뽐뿌·보배드림·클리앙·네이버 카페·블로그·유튜브 등, 그 밖은 언론). 키워드가 없어도 저장하며, 이슈 키워드가 있으면 이슈로 분류됩니다.</p></div>`, { ok: "추가" });
    if (!body) return;
    const data = { url: body.querySelector("#apUrl").value.trim(), title: body.querySelector("#apTitle").value.trim(), postedAt: body.querySelector("#apDate").value ? new Date(body.querySelector("#apDate").value).toISOString() : null, desc: body.querySelector("#apDesc").value.trim() };
    try {
      const r = await store.be.addPostManual(data);
      if (r.exists) toast("이미 저장된 글입니다", "info");
      else { toast(`추가했습니다 · ${CH[r.channel]?.name || r.channel} · ${r.isIssue ? "이슈" : "가비지(이슈 키워드 없음)"}`); reload(); }
    } catch (err) { toast(err.message, "err", 6000); }
  });
  $q("#xlsAll").onclick = () => exportAll();
  // 기간 안 전체 글을 끝까지 불러온 뒤(화면 필터·검색 그대로 적용) 엑셀로 — 스크롤로 다 띄울 필요 없음
  let exporting = false;
  async function exportAll() {
    if (exporting) return;
    if (!done) {
      const left = totalCount != null ? Math.max(0, totalCount - all.length) : null;
      const est = left != null ? Math.max(1, Math.round(left / 1000 * 0.7 / 60)) : null;
      const ok = await modal("엑셀 · 기간 안 전체 글", `<p>아직 안 불러온 글${left != null ? ` <b>${fmtNum(left)}건</b>` : ""}까지 모두 불러온 뒤 내려받습니다.${est != null && left > 20000 ? `<br><span class="hint">글이 많아 ${est}분쯤 걸릴 수 있어요 · 그동안 이 탭을 열어 두세요</span>` : ""}</p>`, { ok: "모두 불러와 내려받기" });
      if (!ok) return;
      exporting = true;
      const g = gen;
      const box = document.createElement("div");
      box.className = "xls-prog";
      box.innerHTML = `<b>엑셀 준비 중</b><span class="xp-t">불러오는 중…</span><i class="xp-bar"><i></i></i><button class="btn sm" type="button">중단</button>`;
      document.body.append(box);
      let stop = false;
      box.querySelector("button").onclick = () => { stop = true; };
      const upd = () => {
        const tot = totalCount || all.length;
        box.querySelector(".xp-t").textContent = `불러온 글 ${fmtNum(all.length)} / ${fmtNum(tot)}건`;
        box.querySelector(".xp-bar i").style.width = `${Math.min(100, (all.length / Math.max(1, tot)) * 100)}%`;
      };
      upd();
      try {
        while (!done && !stop && g === gen) {
          const before = all.length;
          await fetchMore(1000);
          upd();
          if (all.length === before) break;
        }
      } finally { box.remove(); exporting = false; }
      if (stop) return toast("엑셀 내려받기를 멈췄습니다", "info");
      if (g !== gen) return toast("기간·조건이 바뀌어 멈췄습니다", "err");
    }
    apply({ keep: true });
    if (!view.length) return toast("내려받을 글이 없습니다", "err");
    exportExcel(view, cat.name, store);
  }

  // 새 글 알림 띠
  const matchCat = (it) => (cat.channels.includes("*") || cat.channels.includes(it.channel)) && (cat.filter !== "issue" || it.isIssue) && (cat.filter !== "garbage" || !it.isIssue);
  const onEv = (ev) => {
    if (ev.type !== "live" || st.period === "custom" || st.period === "y11") return;
    const n = (ev.live.items || []).filter((it) => matchCat(it) && (toDate(it.time)?.getTime() || 0) > newestMs).length;
    if (!n) return;
    $q("#banner").innerHTML = `<div class="new-banner">↑ 새 게시물 ${n}건 · 눌러서 보기</div>`;
    $q("#banner .new-banner").onclick = () => reload();
  };
  store.listeners.add(onEv);

  await reload();
  return { cleanup() { store.listeners.delete(onEv); io.disconnect(); bulk.remove(); } };
}
