// 대시보드: KPI 카운트업 · 채널별 추이 · 성향 도넛 · 부정 비율 · 시간대 히트맵 · 키워드 순위 · 실시간 피드
import { cafeTitle, clubOf, naverN, isShorts, h, esc, countUp, dayKey, fmtNum, CH, CH_ORDER, SENT, SENT_ORDER, chIcon, sentBadge, srcPill, sourceName, ago, segmented, toast, busy, fmtTime, toDate, carImg, setMxColors, ITYPE, ITYPE_ORDER, itypeBadge, itypeKwOf, ITYPE_SUB } from "../ui.js";
import KOREA_MAP from "../korea-map.js";
import { SIDO, SIDO_ORDER } from "../shared/region.js";
import { reportPeriod, ymd, ymd as ymdOf } from "../report-period.js";
import { stackedBars, lineChart, donut, sparkline, heat, negGauge, radialHours, showTip, hideTip } from "../charts.js";

const sum = (o) => Object.values(o || {}).reduce((a, b) => a + (+b || 0), 0);
const add = (into, o) => { for (const [k, v] of Object.entries(o || {})) into[k] = (into[k] || 0) + v; return into; };
const days = (n, end = new Date()) => Array.from({ length: n }, (_, i) => dayKey(new Date(end.getTime() - (n - 1 - i) * 86400e3)));


// 차종 → 현대차·제네시스 공식 사이트 측면 이미지(작게 줄여 /img/cars에 둠) · 없는 차종(단종 등)은 실루엣
// 신차 순서(최근 출시·풀체인지·부분변경이 앞, 2026-12 기준) — 같은 수일 때 신차를 먼저 보여 줌 · 새 차가 나오면 맨 앞에 추가
// GV90(JG) → 투싼(NX5, 26.10) → 아반떼(CN8, 26.8) → 그랜저(GN7 PE, 26.5) → 스타리아 EV(US4 EV, 26.4) → 넥쏘(NH2) → 아이오닉6 N(CE N) → 아이오닉6(CE PE) → GV60(JW)
// → 아이오닉9(ME1) → 팰리세이드(LX3) → 캐스퍼 일렉트릭(AX EV) → 아이오닉5(NE PE) → GV70(JK PE) → G70(IK PE) → G80(RG3 PE) → 싼타페(MX5) → GV80(JX PE)
// → 쏘나타(DN8 PE) → 코나(SX2 · SX2 EV) → 아이오닉5 N(NE N) → 스타리아(US4) → G90(RS4) → 캐스퍼(AX) · 예정: 싼타페 F/L(MX5 PE) 나오면 앞으로
const NEW_CARS = ["GV90", "투싼", "아반떼", "그랜저", "스타리아 EV", "넥쏘", "아이오닉6 N", "아이오닉6", "GV60", "아이오닉9", "팰리세이드", "캐스퍼 일렉트릭", "캐스퍼 EV", "아이오닉5", "GV70", "GV70 EV", "G70", "G80", "G80 EV", "싼타페", "GV80", "쏘나타", "코나", "코나 EV", "아이오닉5 N", "스타리아", "G90", "캐스퍼", "포터 EV", "포터", "베뉴", "카운티", "쏠라티"];
const newRank = (m) => { const i = NEW_CARS.indexOf(String(m)); const j = i >= 0 ? i : NEW_CARS.indexOf(String(m).replace(/\s+/g, "")); return j >= 0 ? j : 999; };
const byNew = (a, b) => newRank(a) - newRank(b) || String(a).localeCompare(String(b), "ko");
// 카드 제목 옆 설명: ' · '로 나뉜 덩어리는 중간에서 끊기지 않게 (길면 덩어리 단위로 2줄)
// 지역 분포 · 차종·관심 동호회 카드 제목 옆 '?' — 두 카드 합계가 다를 수 있는 이유 (마우스를 올리거나 눌러서 봄)
const CNT_Q = `<span class="qtip" tabindex="0" role="button" aria-label="두 카드 숫자가 다른 이유">?<span class="qtip-body" hidden>
  <b>두 카드의 합계는 다를 수 있어요</b>
  <span class="qt-d">둘 다 <em>관심 동호회 이슈 글</em>을 세지만, 세는 조건이 달라요.</span>
  <table><thead><tr><th>글 종류</th><th>📍 지역 분포</th><th>🧭 차종·동호회</th></tr></thead><tbody>
  <tr><td>지역 O · 차종 O</td><td class="y">✅</td><td class="y">✅</td></tr>
  <tr><td>지역 O · 차종 X</td><td class="y">✅ <small>차종 미상</small></td><td class="n">❌</td></tr>
  <tr><td>지역 X · 차종 O</td><td class="n">❌</td><td class="y">✅</td></tr></tbody></table>
  <span class="qt-d">지역은 크롬 수집 도우미가 작성자 닉네임을 읽어야 알 수 있어서, 닉네임을 아직 못 읽었거나 닉네임에 지역이 없는 글은 지도에서 빠져요.</span></span></span>`;
const subH = (t) => String(t).split(" · ").map((x) => `<span class="nw">${esc(x)}</span>`).join(" · ");
const CAR_SVG = `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M4 17.5c0-2.6 1.4-4 4-4.6l8.2-1.8 7.6-5.1c1.4-.9 3-1.4 4.7-1.4h10.3c2 0 3.9.8 5.3 2.2l4.6 4.5 7.1 1.3c2.4.5 4.2 2.5 4.2 5v1.6c0 .9-.7 1.6-1.6 1.6H5.6c-.9 0-1.6-.7-1.6-1.6z" fill="currentColor" opacity=".55"/><circle cx="16" cy="19" r="4.2" fill="currentColor"/><circle cx="48" cy="19" r="4.2" fill="currentColor"/></svg>`;

// 1~3위 리본 달린 메달 (금·은·동) — 직접 그린 SVG라 기기마다 똑같이 보임
const MEDAL = [
  { rib: ["#e2453c", "#2f6fe0"], m: ["#fff7cf", "#f6d24a", "#c58f0c", "#fbe48a", "#9c6600"], ring: "#fff3b0", ink: "#5a3900", edge: "#8a5a00" },
  { rib: ["#2f6fe0", "#e2453c"], m: ["#ffffff", "#e3e8ee", "#97a1ae", "#f1f4f7", "#737d8b"], ring: "#ffffff", ink: "#353d4a", edge: "#5d6674" },
  { rib: ["#2e9e5b", "#e2453c"], m: ["#ffe0c2", "#e2955c", "#9a4f1f", "#eaac78", "#713710"], ring: "#ffd9b5", ink: "#4a2206", edge: "#6a3210" },
];
let medalSeq = 0;
function medal(rank) {
  const c = MEDAL[rank - 1], id = `md${++medalSeq}`;
  return `<svg class="medal" viewBox="0 0 20 23" aria-label="${rank}위"><defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1">${c.m.map((v, i) => `<stop offset="${[0, .25, .5, .68, 1][i]}" stop-color="${v}"/>`).join("")}</linearGradient><clipPath id="${id}c"><circle cx="10" cy="14" r="7.6"/></clipPath><linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<path d="M2.5 0h5.2l3.6 7.2-3.9 1.4z" fill="${c.rib[0]}"/><path d="M2.5 0h1.6l3.9 8.4-.6.5z" fill="#fff" opacity=".35"/><path d="M17.5 0h-5.2L8.7 7.2l3.9 1.4z" fill="${c.rib[1]}"/><path d="M17.5 0h-1.6L12 8.4l.6.5z" fill="#000" opacity=".22"/>
<circle cx="10" cy="14" r="8.2" fill="${c.edge}"/><circle cx="10" cy="14" r="7.6" fill="url(#${id}g)"/><circle cx="10" cy="14" r="5.7" fill="none" stroke="${c.ring}" stroke-width=".7" opacity=".85"/><circle cx="10" cy="14" r="5.2" fill="none" stroke="${c.edge}" stroke-width=".45" opacity=".55"/>
<text x="10" y="17.1" text-anchor="middle" font-size="8.6" font-weight="900" fill="${c.ink}" stroke="${c.ring}" stroke-width=".35" paint-order="stroke">${rank}</text>
<g clip-path="url(#${id}c)"><rect class="medal-sh" x="0" y="5" width="20" height="18" fill="url(#${id}s)"/></g></svg>`;
}
export async function render(root, store) {
  let regionIO = null; // 폰: 지도가 화면에 들어올 때 1위 지역 번쩍임·반사광 다시 시작
  let period = 1; // 기본: 오늘 (월간 실적보고 기준이면 실적 기간 시작~오늘 일수)
  let monthly = false, rp = reportPeriod();
  const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  // 기간 이름 · 게시물 목록 링크용 기간 · 비교 대상 이름
  const PL = () => (monthly ? `${rp.month}월 실적(${md(rp.start)}~${md(rp.end)})` : period === 1 ? "오늘" : `최근 ${period}일`);
  const PQ = () => (monthly ? `custom&from=${ymd(rp.start)}T00:00&to=${ymd(rp.end)}T23:59` : period === 1 ? "today" : period === 30 ? "30d" : "7d");
  const PLs = () => (monthly ? `${rp.month}월 실적` : PL()); // 숫자 카드용 짧은 이름
  // 실적보고 기간 안내 줄 (제목 아래)
  const fullD = (d) => `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}(${"일월화수목금토"[d.getDay()]})`;
  function drawRp() {
    const el = root.querySelector("#rpInfo");
    if (!el) return;
    el.hidden = !monthly;
    if (!monthly) return;
    const total = Math.round((rp.end - rp.start) / 86400e3) + 1, left = Math.max(0, total - rp.days);
    el.innerHTML = `<span class="rp-tag">📊 ${rp.month}월 실적보고 기간</span><b>${fullD(rp.start)} ~ <span class="rp-end" title="실적보고서 작성일">${fullD(rp.end)}</span></b><span class="rp-meta">${rp.days}일째 / ${total}일${left ? ` · 마감까지 ${left}일` : " · 오늘 마감"}</span>`;
  }
  const PREV = () => (monthly ? "전월 실적" : period === 1 ? "어제" : `이전 ${period}일`);
  root.innerHTML = `
    <div class="page-head">
      <div><h1>모니터링 <span class="grad">대시보드</span></h1><p id="sub">현대차·제네시스 온라인 이슈 현황</p><div id="rpInfo" class="rp-info" hidden></div></div>
      <div class="actions dash-actions">
        <div class="now-clock" id="nowClock"><span class="nc"></span><span class="wk-in" id="wkRep" hidden></span></div>
        <div class="dash-btns"><div class="seg" id="period"><button data-v="1" class="on">오늘</button><button data-v="7">7일</button><button data-v="30">30일</button><button data-v="m" class="seg-rp" title="온라인 오전 일일동향 월간 실적보고와 같은 기간: 전월 25일 다음 날 ~ 당월 25일(25일이 주말·공휴일이면 그 전 근무일)">월간 실적보고 기준</button></div>
        ${store.isAdmin() ? `<button class="btn" id="runNow">⚡ 지금 수집</button>` : ""}</div>
      </div>
    </div>
    <details class="basis-wrap"><summary>ⓘ 기준값 안내</summary><div class="basis-note" id="basisNote"></div></details>
    <div class="kpis stagger" id="kpis"></div>
    <div class="card ity-dash" id="ityDash"><h3>🏷️ 이슈 구분별 현황 <span class="sub" id="itySub"></span></h3><div id="ityBody"><div class="skeleton" style="height:120px"></div></div></div>
    <div class="dash-grid stagger" id="grid">
      <div class="card span-8" style="--i:1"><h3>📈 <span id="trendTitle">채널별 이슈 게시물</span> <span class="sub" id="trendSub"></span></h3><div id="trend" style="min-height:260px"></div><div class="legend" id="trendLegend"></div></div>
      <div class="card span-4 feed-card" style="--i:2;grid-row:span 2"><h3><span class="feed-ttl"><span class="feed-ttl-r"><span class="dot"></span> 실시간 수집 피드</span><span class="feed-live"><span class="fl-t">새 글이 들어오면 바로 표시</span><span class="fl-dots" aria-hidden="true"><i></i><i></i><i></i></span></span></span><span class="top-mode feed-mode" id="feedMode"><button data-f="all">전체 게시물</button><button data-f="issue">이슈 게시물</button></span></h3><div class="feed-wrap"><div class="feed" id="feed"></div></div></div>
      <div class="card span-4" style="--i:3"><h3>🎭 성향 분포 <span class="sub basis-sub" data-what="이슈 게시물"></span></h3><div class="donut-wrap"><div id="donut"></div><div class="dlegend" id="dlegend"></div></div><div class="sent-trend" id="sentTrend"></div></div>
      <div class="card span-4" style="--i:4"><h3>🔑 많이 걸린 키워드 TOP 10 <span class="sub basis-sub" data-what="이슈 게시물"></span></h3><div class="rank" id="kw"></div></div>
      <div class="card span-3" style="--i:5"><h3>📉 부정·단순비난 비율 <span class="sub basis-sub" data-what="이슈 게시물 중"></span></h3><div id="negline"></div></div>
      <div class="card span-3" style="--i:6"><h3>🕒 시간대별 수집량 <span class="sub" id="heatSub"></span></h3><div id="heat" style="padding-top:4px"></div><div id="garbage"></div></div>
      <div class="card span-3 top-card" style="--i:6"><h3>👁 조회수 TOP <span class="sub top-sub"></span></h3><div class="top-tabs" id="topViewsTabs"></div><div class="top-list" id="topViews"></div></div>
      <div class="card span-3 top-card" style="--i:6"><h3>💬 댓글수 TOP <span class="sub top-sub"></span></h3><div class="top-tabs" id="topCommentsTabs"></div><div class="top-list" id="topComments"></div></div>
      <div class="card span-4" style="--i:7"><h3>📡 채널별 이슈 <span class="sub basis-sub" data-what="이슈 게시물"></span></h3><div class="rank" id="chs"></div></div>
      <div class="card span-4" style="--i:8"><h3>☕ 관심 동호회 TOP <span class="sub fav-sub"></span></h3><div class="rank" id="favCafe"></div></div>
      <div class="card span-4" style="--i:9"><h3>▶️ 관심 유튜브 TOP <span class="sub fav-sub"></span></h3><div class="rank" id="favYt"></div></div>
      <div class="r3-row">
      <div class="card r3-safe" style="--i:10"><h3>🚨 차량 안전 이슈 추이 <span class="sub" id="safeSub"></span></h3><div class="safe-grid" id="safe"></div></div>
      <div class="card r3-region" style="--i:10"><h3>📍 관심 동호회 이슈 글 지역 분포${CNT_Q} <span class="sub" id="regionSub"></span></h3><div class="region-wrap" id="region"></div></div>
      <div class="card r3-mx" style="--i:10"><h3>🧭 차종 · 관심 동호회 이슈${CNT_Q} <span class="sub" id="mxSub"></span></h3><div class="mx-wrap" id="mx"></div></div>
      </div>
      <div class="card span-12" style="--i:10"><h3>🛰 수집 상태 <span class="sub" id="runSub"></span></h3><div class="status-log" id="runlog"></div></div>
      <div class="card span-12" style="--i:11"><h3>🩺 자가 점검 <span class="sub" id="scSub"></span>${store.isAdmin() ? `<button class="sc-btn" id="scNow" type="button"><span class="sc-ico">🩺</span><span class="sc-lbl">지금 점검</span></button>` : ""}</h3><div class="status-log sc-log" id="sclog"></div></div>
    </div>`;
  $q("#kpis").innerHTML = Array.from({ length: 6 }, () => `<div class="card kpi"><div class="skeleton" style="height:14px;width:60%"></div><div class="skeleton" style="height:30px;width:50%;margin-top:10px"></div></div>`).join("");
  function $q(s) { return root.querySelector(s); }

  let data = null;
  const hiddenSeries = new Set();

  let loadSeq = 0;
  let lastSig = "";
  async function load(first = true) {
    const seq = ++loadSeq;
    if (monthly) { rp = reportPeriod(); period = rp.days; drawRp(); } // 날짜가 바뀌어도 실적 기간을 다시 계산
    const n = Math.max(period, 7);
    const cur = days(n);
    let prevEnd = new Date(Date.now() - period * 86400e3);
    if (monthly) { // 전월 실적 기간의 같은 날수 (그 기간 마감일을 넘지 않게)
      const pp = reportPeriod(new Date(rp.start.getTime() - 86400e3));
      prevEnd = new Date(Math.min(pp.start.getTime() + (period - 1) * 86400e3, pp.end.getTime()) + 12 * 3600e3);
    }
    const prev = days(period, prevEnd);
    // '오늘'이어도 최근 7일 막대 그래프를 그리려면 7일 전부터 읽어야 함 (전에는 어제부터만 읽어 5일이 비었음)
    const from = prev[0] < cur[0] ? prev[0] : cur[0];
    const all = await store.be.getStats(from, cur[cur.length - 1]);
    if (seq !== loadSeq) return; // 더 나중 요청이 있으면 그걸로
    const sig = `${period}|${JSON.stringify(all.map((s) => [s.day, s.total, s.issue, s.garbage, s.cat, s.sentIssue, s.itype]).sort())}`;
    if (!first && sig === lastSig) return; // 숫자가 그대로면 다시 그리지 않음
    lastSig = sig;
    const by = Object.fromEntries(all.map((s) => [s.day, s]));
    data = { by, cur, prev, inPeriod: cur.slice(-period) };
    root.classList.toggle("calm", !first); // 처음·기간 바꿀 때만 그려지는 애니메이션
    draw(first);
  }

  function agg(list) {
    const a = { total: 0, issue: 0, garbage: 0, ch: {}, chIssue: {}, sent: {}, sentIssue: {}, hour: {}, kw: {}, cat: {}, favCafe: {}, favYt: {}, shortCat: {}, favYtShort: {} };
    for (const k of list) {
      const s = data.by[k];
      if (!s) continue;
      a.total += s.total || 0; a.issue += s.issue || 0; a.garbage += s.garbage || 0;
      for (const f of ["ch", "chIssue", "sent", "sentIssue", "hour", "kw", "cat", "favCafe", "favYt", "shortCat", "favYtShort"]) add(a[f], s[f]);
    }
    return a;
  }

  const favCache = (() => { try { return JSON.parse(localStorage.getItem("hdmon-favtop") || "{}"); } catch { return {}; } })();
  const favFetchedAt = {};
  // byPosted: 수집일이 아니라 작성일(실제로 올라온 날) 기준으로 게시물에서 직접 셈 (유튜브: 지난 영상이 한꺼번에 수집돼 순위가 틀어지던 문제)
  const byCount = (a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "ko");
  // 관심 유튜브: 총 영상 수 많은 순 → 제외(숏츠 아닌 영상) 많은 순 → 제외·숏츠 둘 다 있는 채널 먼저 → 영상을 먼저 올린 채널이 위(최근이 아래) → 숏츠 많은 순 → 같으면 가나다순
  const tOf = (e) => e[3] || Infinity;
  const both = (e) => (e[1] - (e[2] || 0) > 0 && (e[2] || 0) > 0 ? 1 : 0);
  const byNonShort = (a, b) => b[1] - a[1] || (b[1] - (b[2] || 0)) - (a[1] - (a[2] || 0)) || both(b) - both(a) || (tOf(a) === tOf(b) ? 0 : tOf(a) < tOf(b) ? -1 : 1) || (b[2] || 0) - (a[2] || 0) || String(a[0]).localeCompare(String(b[0]), "ko");
  // 관심 동호회·유튜브 TOP 줄 수 = 옆 '채널별 이슈' 줄 수 (7~10줄 · 카드 높이를 맞춰 빈 자리 없게)
  let favN = 7;
  function favTop(key, catId, statMap, nameOf, rank, shortMap = null, byPosted = false) {
    const el = $q(`#${key}`);
    const ck = `${key}${byPosted ? ":posted" : ""}:v8:${monthly ? "m" : ""}${period}:${dayKey()}`; // 날짜를 넣어 어제 숫자가 남지 않게
    // 누르면 그 동호회·채널 글만 (보던 기간 그대로)
    // 동호회 이름은 짧게: 설정 › 관심 동호회 이름 → 대괄호 안 이름 (누르면 가는 조건은 원래 이름 그대로)
    // 동호회는 카페 주소 ID로 셈(같은 카페가 이름만 달라 두 줄로 나오던 것) · 이름은 짧게 · 옆에 아주 작게 (바로가기 주소)
    const isCafe = catId === "cafe_fav";
    const clubK = (k) => (String(k).startsWith("club:") ? String(k).slice(5) : "");
    const label = isCafe ? (k) => (clubK(k) ? cafeTitle(clubK(k)) : cafeTitle(`이름:${k}`)) : (k) => k;
    const hrefK = (k) => (clubK(k) ? `#/posts/${catId}?club=${encodeURIComponent(clubK(k))}&period=${PQ()}` : `#/posts/${catId}?src=${encodeURIComponent(k)}&period=${PQ()}`);
    const extOf = (k) => {
      const c = clubK(k); // 유튜브는 채널 주소가 너무 길어서 뺌
      const u = c ? `https://cafe.naver.com/${c}` : "";
      return u ? `<span class="r-ext" data-ext="${esc(u)}" title="새 창으로 열기">(${esc(u.replace(/^https:\/\/(www\.)?/, ""))})</span>` : "";
    };
    if (!el.dataset.extOn) { el.dataset.extOn = 1; el.addEventListener("click", (e) => { const x = e.target.closest(".r-ext"); if (!x) return; e.preventDefault(); e.stopPropagation(); window.open(x.dataset.ext, "_blank", "noopener"); }); }
    const show = (entries) => rank(el, entries.slice(0, favN), label, hrefK, null, extOf);
    const fromStats = Object.entries(statMap || {}).map(([k, v]) => [nameOf(k), v, ...(shortMap ? [shortMap[k] || 0] : [])]).sort(shortMap ? byNonShort : byCount);
    if (fromStats.length && !byPosted) { favCache[ck] = fromStats.slice(0, 10); save(); return show(fromStats); }
    if (favCache[ck]?.length) show(favCache[ck]); // 새로 셀 동안 마지막 순위 그대로
    else if (!el.dataset.html) el.innerHTML = `<div class="skeleton" style="height:120px"></div>`;
    // 통계가 비어 있으면 그 기간의 관심 게시물에서 직접 셈 (10분에 한 번까지)
    if (Date.now() - (favFetchedAt[ck] || 0) < (byPosted ? 3 : 10) * 60e3) return;
    favFetchedAt[ck] = Date.now();
    const from = new Date(new Date().setHours(0, 0, 0, 0) - (period - 1) * 86400e3);
    store.be.listPosts({ cat: catId, from, sort: "time", pageSize: 1000 }).then(({ items }) => {
      const cnt = new Map();
      for (const p of items) {
        const n = p.channel === "cafe" && clubOf(p) ? `club:${clubOf(p)}` : sourceName(p) || p.source || "기타";
        const c = cnt.get(n) || [n, 0, ...(shortMap ? [0] : [])];
        c[1]++;
        if (shortMap && isShorts(p)) c[2]++;
        if (shortMap) { const t = toDate(p.postedAt || p.time)?.getTime() || 0; if (t > (c[3] || 0)) c[3] = t; }
        cnt.set(n, c);
      }
      const entries = [...cnt.values()].sort(shortMap ? byNonShort : byCount); // 같은 수면 이름순 — 새로고침할 때마다 순서가 바뀌지 않게
      favCache[ck] = entries.slice(0, 10); save(); show(entries); // 0건이어도 그대로 보여 줌 (예전 순위를 남기지 않음)
    }).catch(() => {});
    function save() { for (const k of Object.keys(favCache)) if (!k.endsWith(`:${dayKey()}`)) delete favCache[k]; try { localStorage.setItem("hdmon-favtop", JSON.stringify(favCache)); } catch {} }
  }

  // ── 조회수 TOP · 댓글수 TOP (카테고리 탭) ─────────────────────────
  const TOP_GROUP = { youtube: "youtube", cafe: "cafe", bobae: "community", clien: "community", ppomppu: "community", instagram: "instagram", news: "news", blog: "blog", post: "blog" };
  const TOP_NAME = { all: "전체", youtube: "유튜브", cafe: "동호회", community: "커뮤니티", instagram: "인스타그램", news: "언론", blog: "블로그" };
  const TOP_ICON = { views: "👁", comments: "💬" };
  // TOP 보기: issue = 이슈 글만 · all = 전체 글 (커뮤니티 인기글처럼 이슈 키워드가 없는 글도)
  let topMode = (() => { try { return localStorage.getItem("hdmon-topmode") === "all" ? "all" : "issue"; } catch { return "issue"; } })();
  const topTab = (() => { try { return JSON.parse(localStorage.getItem("hdmon-toptab") || "{}"); } catch { return {}; } })();
  let topItems = [];
  // 🚨 차량 안전 이슈 추이: 날짜별 이슈 글 중 화재 · 급발진/돌진 · 시동꺼짐 (오늘이면 최근 7일)
  // 지도 보이는 폭: 울릉도·독도(동쪽 끝)는 빼고 본토·제주까지만 (자리만 차지해서)
  const MAP_W = 392;
  const MAP_X = 44; // 왼쪽 끝: 전남 서쪽 먼 섬은 지도에서 뺐으므로 본토·섬이 시작하는 곳부터 (지도를 더 크게)
  // 지역 × 차종 집계 (지도 옆 순위와 차종 TOP 이 같은 숫자·같은 색을 쓰도록 한곳에서)
  const MX_PAL = ["#4d8dff", "#8a6bff", "#20c4a4", "#ffad1f", "#ff6b8f", "#38c6ff", "#a3d94a", "#ff8a4c", "#d77bff", "#4fd1c5", "#f2c94c", "#7aa2ff"];
  const mxShort = (m) => m.replace("아이오닉(모델 미상)", "아이오닉(미상)");
  const mxCar = (m, cls = "") => { const f = carImg(m); return f ? `<img class="mx-car${cls}" src="/img/cars/${f}.webp" alt="" loading="lazy" decoding="async">` : `<span class="mx-car mx-car-none${cls}">${CAR_SVG}</span>`; };
  // 관심 동호회인지 (통계 키 = 카페 주소 ID 소문자 · 주소를 모르는 글은 '이름:카페이름')
  const isFavCafe = (c) => {
    const fc = store.settings.favCafes || [];
    const k = String(c).toLowerCase();
    return k.startsWith("이름:") ? fc.some((x) => x.name && x.name === String(c).slice(3)) : fc.some((x) => String(x.id || "").toLowerCase() === k);
  };
  function mxPrep() {
    const reg = {}, mod = {}, cell = {};
    for (const d of data.inPeriod) {
      const s = data.by[d] || {};
      for (const [r, n] of Object.entries(s.regionFav || {})) reg[r] = (reg[r] || 0) + n;
      for (const [r, ms] of Object.entries(s.regionModelFav || {})) for (const [m, n] of Object.entries(ms)) {
        mod[m] = (mod[m] || 0) + n;
        (cell[r] ||= {})[m] = (cell[r][m] || 0) + n;
      }
    }
    const UNK = (m) => m === "차종 미상";
    // 차종별 수량은 '차종이 확인된 동호회 이슈 글' 전체로 (아래 동호회 순위 합계와 같은 기준) — 그 통계가 없던 날은 지역 통계로
    const cafeMod = {};
    for (const d of data.inPeriod) for (const [c, mm] of Object.entries(data.by[d]?.cafeModel || {})) if (isFavCafe(c)) for (const [m, n] of Object.entries(mm)) cafeMod[m] = (cafeMod[m] || 0) + n;
    const base = Object.keys(cafeMod).length ? cafeMod : mod;
    const ms = Object.entries(base).filter(([m]) => !UNK(m)).sort((a, b) => b[1] - a[1] || byNew(a[0], b[0]));
    const rs = Object.entries(reg).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "ko"));
    // 차종마다 같은 색 (차종별 수량 순위 기준) — 지역 막대에서도 같은 색으로 이어 보이게
    const colOf = {}; ms.slice(0, MX_PAL.length).forEach(([m], i) => (colOf[m] = MX_PAL[i]));
    setMxColors(colOf); // 게시물 목록(관심 동호회 글)의 차종 배지도 같은 색으로
    const col = (m) => colOf[m] || "var(--mx-other)"; // 색 순위 밖 차종은 연한 회청색 (차종 미상 줄무늬와 구분)
    const unk = Object.entries(mod).filter(([m]) => UNK(m)).reduce((a, [, n]) => a + n, 0);
    return { reg, mod, cell, UNK, ms, rs, colOf, col, unk, tot: Object.values(reg).reduce((a, b) => a + b, 0) };
  }
  // 지역 순위 줄: 메달 · 지역 · 차종별 색 막대 · 건수 + 아래 차종 3개(+N)
  // 동호회 순위 막대 칸의 글자 부분 폭(차 그림 + 차종명 + 수) — 모든 기기에서 같은 눈금으로 꼬리 길이를 계산하려고 어림
  const segW = (name, v, car) => Math.round((car ? 66 : 8) + [...String(name)].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? 11.5 : 7.2), 0) + 3 + String(v).length * 7.2 + 10);
  function mxRegRows(P, rows, href, cell = P.cell, flow = false, label = (r) => r, seg = false) {
    const { UNK, colOf, col } = P;
    const rMax = Math.max(1, ...rows.map(([, n]) => n));
    // 동호회 순위: 모든 줄이 같은 바탕 폭(가장 긴 차종명 칸) + 건수만큼 늘어남 → 막대 길이가 늘 건수 순서와 같음
    const W0 = seg ? Math.max(0, ...rows.map(([r]) => { const top = Object.entries(cell[r] || {}).filter(([m]) => !UNK(m)).sort((a, b) => b[1] - a[1] || byNew(a[0], b[0]))[0]; return top ? segW(mxShort(top[0]), top[1], true) : 0; })) : 0;
    return rows.map(([r, n], i) => {
      // 많은 차종부터 (같으면 색 있는 차종 먼저) — 막대 칸과 아래 차종 목록을 같은 순서·같은 색으로
      const parts = Object.entries(cell[r] || {}).filter(([m]) => !UNK(m)).sort((a, b) => b[1] - a[1] || byNew(a[0], b[0]));
      const known = parts.reduce((a, [, v]) => a + v, 0), rest = Math.max(0, n - known);
      // 동호회 순위: 차종마다 자기 막대(그 차종 건수만큼 · 차종 색) — 이어 붙인 길이 = 동호회 전체 건수
      if (seg) {
        // 차종은 2개까지 막대로, 나머지(+차종 미상)는 '그 밖 N' 한 칸 — 누르면 나머지 차종 목록 (기간이 길어 차종이 많아도 카드 밖으로 안 밀리게)
        const few = parts.length <= 2, shown = parts.slice(0, 2), restParts = parts.slice(2); // 차종 2개까지인 줄은 폰에서도 둘째에 작은 차 그림 · 더 많으면 2개 + 그 밖(폰은 둘째 그림 뺌)
        const oth = restParts.reduce((a, [, v]) => a + v, 0) + rest;
        const othSeg = !oth ? "" : restParts.length
          ? `<span class="rseg unk mx-plus" role="button" tabindex="0" aria-label="나머지 차종 ${restParts.length}종 ${oth}건 보기" style="--lw:${segW("그 밖", oth, false)}px;flex-grow:${oth}"><span class="sn">그 밖<u>${oth}</u></span><span class="mx-pop" role="tooltip"><span class="mx-pop-h">${esc(label(r))} · 그 밖의 차종 ${restParts.length}종 · ${oth}건</span>${restParts.map(([m, v]) => `<span class="mxc" style="--c:${col(m)}">${mxCar(m, " sm")}${esc(mxShort(m))}<u>${v}</u></span>`).join("")}${rest ? `<span class="mxc more">차종 미상 ${rest}</span>` : ""}</span></span>`
          : `<span class="rseg unk" title="글에서 차종을 알 수 없음" style="--lw:${segW("차종 미상", oth, false)}px;flex-grow:${oth}"><span class="sn">차종 미상<u>${oth}</u></span></span>`;
        return `<a class="mxr${few ? " few" : ""}" href="${href(r)}" style="--d:${i * 60}ms" title="${esc(label(r))} 이슈 글 ${n}건 — 눌러서 게시물 보기">
            <span class="rk${i < 3 ? ` t r${i + 1} md` : ""}">${i < 3 ? medal(i + 1) : i + 1}</span><b class="rn">${esc(label(r))}</b><em>${fmtNum(n)}</em>
            <span class="rsegs" style="--w0:${W0}px;--w:${(n / rMax) * 100}">${shown.map(([m, v], k) => `<span class="rseg${k ? " sub" : ""}" style="--c:${col(m)};--lw:${segW(mxShort(m), v, !k) + (k ? 30 : 0)}px;flex-grow:${v}">${mxCar(m, " sm")}<span class="sn">${esc(mxShort(m))}<u>${v}</u></span></span>`).join("")}${othSeg}</span></a>`;
      }
      return `<a class="mxr" href="${href(r)}" style="--d:${i * 60}ms" title="${esc(label(r))} 이슈 글 ${n}건 — 눌러서 게시물 보기">
            <span class="rk${i < 3 ? ` t r${i + 1} md` : ""}">${i < 3 ? medal(i + 1) : i + 1}</span><b class="rn">${esc(label(r))}</b>
            <span class="rbar" style="width:${(n / rMax) * 100}%;--w:${(n / rMax) * 100}">${parts.map(([m, v]) => `<i style="flex:${v};--c:${col(m)}"></i>`).join("")}${rest ? `<i class="etc" style="flex:${rest}" title="차종 미상 ${rest}"></i>` : ""}</span>
            <em>${fmtNum(n)}</em>
            ${flow ? `<span class="rms rms-flow">${parts.map(([m, v]) => `<span class="mxc${v === parts[0][1] ? " top" : ""}" style="--c:${col(m)}">${mxCar(m, " sm")}${esc(mxShort(m))}<u>${v}</u></span>`).join("")}${rest ? `<span class="mxc unk" title="글에서 차종을 알 수 없음">차종 미상<u>${rest}</u></span>` : ""}</span>` : `<span class="rms">${parts.slice(0, 3).map(([m, v]) => `<span class="mxc" style="--c:${col(m)}">${mxCar(m, " sm")}${esc(mxShort(m))}<u>${v}</u></span>`).join("")}${rest && parts.length <= 3 ? `<span class="mxc unk" title="글에서 차종을 알 수 없음">차종 미상<u>${rest}</u></span>` : ""}</span>${parts.length > 3 ? `<span class="mx-plus" role="button" tabindex="0" aria-label="나머지 차종 ${parts.length - 3}개 보기">+${parts.length - 3}</span><span class="mx-pop" role="tooltip"><span class="mx-pop-h">${esc(label(r))} · 그 밖의 차종</span>${parts.slice(3).map(([m, v]) => `<span class="mxc" style="--c:${col(m)}">${mxCar(m, " sm")}${esc(mxShort(m))}<u>${v}</u></span>`).join("")}${rest ? `<span class="mxc more">차종 미상 ${rest}</span>` : ""}</span>` : ""}`}</a>`;
    }).join("");
  }
  // '+N' — 마우스를 올리면 나머지 차종(CSS) · 휴대폰은 눌러서 열고 닫음(줄의 게시물 링크로 넘어가지 않게)
  const closeMxPop = (e) => { if (!e.target.closest?.(".mx-plus")) root.querySelectorAll(".mxr.pop-on").forEach((x) => x.classList.remove("pop-on")); };
  document.addEventListener("click", closeMxPop);
  function bindMxPlus(el) {
    if (el._pop) return;
    el._pop = true;
    el.addEventListener("click", (e) => {
      if (e.target.closest(".mx-pop")) { e.preventDefault(); e.stopPropagation(); return; } // 목록 안을 눌러도 닫히지 않게
      const b = e.target.closest(".mx-plus");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const r = b.closest(".mxr"), on = !r.classList.contains("pop-on");
      el.querySelectorAll(".mxr.pop-on").forEach((x) => x.classList.remove("pop-on"));
      r.classList.toggle("pop-on", on);
    });
    // 바깥을 누르면 닫기: 화면 전체 감시는 대시보드에 하나만 두고, 대시보드를 떠날 때 지움 (화면을 오갈 때마다 쌓이지 않게)
  }
  function drawRegion() {
    const el = $q("#region");
    if (!el || !data) return;
    const days = data.inPeriod;
    const pq = PQ();
    const cnt = Object.fromEntries(SIDO_ORDER.map((k) => [k, days.reduce((a, d) => a + (data.by[d]?.regionFav?.[k] || 0), 0)]));
    const tot = Object.values(cnt).reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...Object.values(cnt));
    $q("#regionSub").innerHTML = `<span class="cnt-basis cb-r">📍 지역 확인된 글 ${fmtNum(tot)}건</span> ${subH(`${PL()} · 닉네임으로 추정`)}`;
    const byId = Object.fromEntries(Object.entries(SIDO).map(([k, id]) => [id, k]));
    const href = (k) => `#/posts/cafe_fav?region=${encodeURIComponent(k)}&issue=1&sort=collectedAt&period=${pq}`;
    const rows = SIDO_ORDER.filter((k) => cnt[k]).sort((a, b) => cnt[b] - cnt[a]);
    // 1~3위(공동 순위 포함)만 파랑 · 나머지 글 있는 지역은 회색 (많을수록 조금 진하게)
    const top3 = cnt[rows[Math.min(2, rows.length - 1)]] || 0;
    const fill = (v) => (!v ? "var(--map-empty)" : v >= top3 ? `rgba(77, 141, 255, ${(0.35 + 0.65 * (v / max)).toFixed(2)})` : `rgba(150, 160, 178, ${(0.22 + 0.33 * (v / Math.max(1, top3))).toFixed(2)})`);
    // 지역별 차종 (많은 순 · 최대 3개 + 그 밖 n)
    const models = Object.fromEntries(SIDO_ORDER.map((k) => {
      const m = {};
      for (const d of days) for (const [name, n] of Object.entries(data.by[d]?.regionModelFav?.[k] || {})) m[name] = (m[name] || 0) + n;
      // 차종을 못 찾은 글은 통계에 차종 없이 지역만 쌓임 → 지역 건수와의 차이를 '차종 미상'으로
      const known = Object.entries(m).filter(([name]) => name !== "차종 미상").reduce((a, [, n]) => a + n, 0);
      const unk = Math.max(0, cnt[k] - known);
      if (unk) m["차종 미상"] = unk; else delete m["차종 미상"];
      return [k, Object.entries(m).sort((a, b) => (a[0] === "차종 미상") - (b[0] === "차종 미상") || b[1] - a[1])];
    }));
    const modelTxt = (k) => {
      const l = models[k];
      if (!l.length) return "";
      // '외 n' 없이 전부 넣고, 칸이 넘치면 전광판처럼 저절로 흐름 (컴퓨터·휴대폰 모두)
      const top = Math.max(0, ...l.filter(([n]) => n !== "차종 미상").map(([, v]) => v)); // 가장 많은 차종(공동 1위 포함)은 진하게
      const shown = l.map(([n, v]) => `<span class="rm${top && v === top && n !== "차종 미상" ? " rm-top" : ""}">${esc(n)} <b>${v}</b></span>`).join("");
      return `<span class="rm-list rm-touch rm-auto">${shown}</span>`;
    };
    const mxP = mxPrep(); // 차종 색을 오른쪽 '차종 TOP'과 맞춤
    const RN = matchMedia("(min-width: 901px)").matches ? 10 : 8; // 넓은 화면(3칸 줄)에선 카드 높이만큼 더 보여 빈칸 없이
    el.innerHTML = `<div class="region-map"><svg viewBox="${MAP_X} 0 ${MAP_W - MAP_X} 631" role="img" aria-label="대한민국 시·도별 관심 동호회 이슈 글 수">
        ${KOREA_MAP.locations.map((l) => { const k = byId[l.id]; return `<a href="${href(k)}" data-k="${k}"><path d="${l.path}" style="fill:${fill(cnt[k])}" class="${cnt[k] ? "has" : ""}${rows[0] === k ? " top1" : ""}"></path></a>`; }).join("")}
        <g class="region-labels"></g></svg><!-- 지도: SVG Maps @svg-maps/south-korea (Victor Cazanave, CC BY 4.0) --></div>
      <div class="region-list mx-regs">${rows.length ? mxRegRows(mxP, rows.slice(0, RN).map((k) => [k, cnt[k]]), href, mxP.cell, true) + (rows.length > RN ? `<div class="hint region-more">그 밖에 ${rows.slice(RN).map((k) => `${k} ${fmtNum(cnt[k])}`).join(" · ")}</div>` : "")
        : `<div class="hint">아직 지역을 알 수 있는 글이 없습니다.<br><small>크롬 수집 도우미(1.6.0 이상)가 동호회 이슈 글의 작성자 닉네임을 읽으면 채워집니다.</small></div>`}</div>`;
    bindMxPlus(el);
    // 지역 이름·건수 표시 (글이 있는 곳만 · 도형 가운데)
    const svg = el.querySelector("svg"), g = svg.querySelector(".region-labels");
    const topA = svg.querySelector("path.top1")?.parentNode; // 1위 지역은 맨 위 층으로 (빛이 이웃 지역에 가려지지 않게)
    if (topA) {
      svg.insertBefore(topA, g);
      // 번쩍임: 아이폰(사파리 엔진)은 SVG 도형에 CSS filter 를 안 먹어서, SVG 자체 흐림 필터 + 투명도 깜빡임으로 그림
      const NS = "http://www.w3.org/2000/svg", mk = (t, at) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); return e; };
      const defs = mk("defs", {}), f = mk("filter", { id: "rgGlowF", x: "-50%", y: "-50%", width: "200%", height: "200%" });
      f.append(mk("feGaussianBlur", { stdDeviation: "5" })); defs.append(f); svg.prepend(defs);
      const d = topA.querySelector("path").getAttribute("d");
      topA.prepend(mk("path", { d, class: "top1-glow", filter: "url(#rgGlowF)" })); // 뒤쪽 파란 빛 번짐
      topA.append(mk("path", { d, class: "top1-hi" })); // 위쪽 밝아짐
      // 반사광: 비스듬한 빛줄기가 지역 모양 안에서만 왼쪽 → 오른쪽으로 훑고 지나감 (SVG 자체 움직임이라 아이폰에서도 됨)
      const bb = topA.querySelector("path").getBBox();
      const cp = mk("clipPath", { id: "rgClip" }); cp.append(mk("path", { d })); defs.append(cp);
      const lg = mk("linearGradient", { id: "rgSheenG", x1: "0", y1: "0", x2: "1", y2: "0" });
      // 넓고 은은한 빛 (가운데도 반투명 · 양쪽으로 길게 흐려짐)
      for (const [o2, a] of [["0", "0"], [".25", ".06"], [".5", ".38"], [".75", ".06"], ["1", "0"]]) lg.append(mk("stop", { offset: o2, "stop-color": "#fff", "stop-opacity": a }));
      defs.append(lg);
      // 빛줄기가 기울어져 있어 끝에 지역 안에 남았다가 처음 자리로 '뚝' 돌아가던 문제 → 기울기만큼 더 멀리서 출발해 완전히 지나간 뒤 돌아감
      const W = Math.max(60, bb.width * 1.1), H = bb.height * 3, slack = H * Math.sin(18 * Math.PI / 180) / 2 + 4;
      const span = bb.width + W + slack * 2;
      const sg = mk("g", { "clip-path": "url(#rgClip)", class: "top1-sheen", "pointer-events": "none" });
      const rect = mk("rect", { x: bb.x - W - slack, y: bb.y - bb.height, width: W, height: H, fill: "url(#rgSheenG)", transform: `rotate(18 ${bb.x + bb.width / 2} ${bb.y + bb.height / 2})` });
      const an = mk("animateTransform", { attributeName: "transform", type: "translate", additive: "sum", values: `0 0;${span} 0;${span} 0`, keyTimes: "0;.5;1", calcMode: "spline", keySplines: ".45 0 .55 1;0 0 1 1", dur: "3.6s", begin: "indefinite", repeatCount: "indefinite" });
      rect.append(an); sg.append(rect); topA.append(sg);
      // 컴퓨터: 계속 · 폰: 지도가 화면에 들어올 때마다 다시 시작해 몇 번만 (끝없이 그리면 같은 화면의 흐르는 줄이 버벅임)
      const phone = matchMedia("(hover: none)").matches;
      const mapEl = el.querySelector(".region-map");
      if (!phone) { mapEl.classList.add("inview"); try { an.beginElement(); } catch {} }
      else {
        an.setAttribute("repeatCount", "3");
        regionIO?.disconnect();
        regionIO = new IntersectionObserver(([e]) => {
          if (e.isIntersecting) { mapEl.classList.remove("inview"); void mapEl.offsetWidth; mapEl.classList.add("inview"); try { an.beginElement(); } catch {} }
          else mapEl.classList.remove("inview");
        }, { threshold: 0.45 });
        regionIO.observe(mapEl);
      }
    }
    const NUDGE = { 경기: [22, 30], 충남: [-8, 0], 경북: [10, 0], 전남: [8, -10], 경남: [0, -8], 인천: [-14, 0] };
    for (const a of svg.querySelectorAll("a[data-k]")) {
      const k = a.dataset.k;
      if (!cnt[k]) continue;
      const b = a.querySelector("path").getBBox();
      const [dx, dy] = NUDGE[k] || [0, 0];
      const right = Math.min(b.x + b.width, MAP_W - 4); // 경북: 울릉도까지 친 폭 말고 본토 가운데에 이름
      g.insertAdjacentHTML("beforeend", `<text x="${(b.x + right) / 2 + dx}" y="${b.y + b.height / 2 + dy}">${k} ${fmtNum(cnt[k])}</text>`);
    }
    // 설명창: PC는 마우스를 올리면 · 터치 화면은 첫 번째 누르면 설명만, 같은 곳을 한 번 더 누르면 게시물 목록으로
    const touch = matchMedia("(hover: none)").matches;
    const tipHtml = (k, last) => `<b>${k}</b> · 관심 동호회 이슈 글 ${fmtNum(cnt[k])}건${(models[k] || []).length ? `<br><small>${models[k].slice(0, 3).map(([n, v]) => `${esc(n)} ${fmtNum(v)}`).join(" · ")}</small>` : ""}${cnt[k] ? `<br><small>${last}</small>` : ""}`;
    let armed = null, armedAt = 0;
    svg.querySelectorAll("a[data-k]").forEach((a) => {
      const k = a.dataset.k;
      a.addEventListener("mousemove", (e) => { if (!touch) showTip(e, tipHtml(k, "눌러서 게시물 보기")); });
      a.addEventListener("mouseleave", () => { if (!touch) hideTip(); });
      a.addEventListener("click", (e) => {
        if (!touch) return;
        if (armed === k && Date.now() - armedAt < 6000 && cnt[k]) { hideTip(); return; } // 두 번째 누름 → 목록으로
        e.preventDefault();
        armed = k; armedAt = Date.now();
        svg.querySelectorAll("a.armed").forEach((x) => x.classList.remove("armed"));
        a.classList.add("armed");
        showTip(e, tipHtml(k, "한 번 더 누르면 게시물 보기 👆"));
      });
    });
  }
  // 지역 × 차종: 위쪽 기간 선택을 따름 — 차종별 수량 막대 + 지역(행)·차종(열) 히트맵
  function drawMx() {
    const el = $q("#mx");
    if (!el || !data) return;
    const pq = PQ();
    const P = mxPrep();
    const { ms, unk, col } = P;
    // 동호회별 · 차종별 이슈 글 수 (차종이 확인된 글만 · 수집일 기준 · 관심 동호회만)
    const cafeCell = {};
    for (const d of data.inPeriod) for (const [c, mm] of Object.entries(data.by[d]?.cafeModel || {})) if (isFavCafe(c)) for (const [m, n] of Object.entries(mm)) (cafeCell[c] ||= {})[m] = (cafeCell[c][m] || 0) + n;
    const topCar = (c) => Object.entries(cafeCell[c] || {}).sort((x, y) => y[1] - x[1] || byNew(x[0], y[0]))[0]?.[0] || "";
    const cs = Object.entries(cafeCell).map(([c, mm]) => [c, Object.values(mm).reduce((a, b) => a + b, 0)]).sort((a, b) => b[1] - a[1] || newRank(topCar(a[0])) - newRank(topCar(b[0])) || cafeTitle(a[0]).localeCompare(cafeTitle(b[0]), "ko"));
    const cTot = cs.reduce((a, [, n]) => a + n, 0);
    $q("#mxSub").innerHTML = `<span class="cnt-basis cb-m">🚗 차종 확인된 글 ${fmtNum(cTot)}건</span> ${subH(PL())}`;
    if (!P.tot && !cTot) { el.innerHTML = `<div class="hint" style="padding:24px 0">이 기간에는 차종이 확인된 관심 동호회 이슈 글이 없습니다.</div>`; el._h = ""; return; }
    const mMax = Math.max(1, ...ms.map(([, n]) => n));
    const cHref = (c) => (String(c).startsWith("이름:") ? `#/posts/all?ch=cafe&src=${encodeURIComponent(String(c).slice(3))}` : `#/posts/all?ch=cafe&club=${encodeURIComponent(c)}`) + `&issue=1&sort=collectedAt&period=${pq}`;
    const html = `
      <div class="mx-sec"><div class="mx-h"><span class="mx-ic">🚗</span>차종별 수량 TOP 5 <small>${ms.length}종 · 관심 동호회 이슈 글</small></div>
        <div class="mx-models">${ms.slice(0, 5).map(([m, n], i) => `<div class="mxm${i === 0 ? " top" : ""}${i < 3 ? ` r${i + 1}` : ""}" style="--d:${i * 70}ms;--c:${col(m)}"><span class="mn${i < 3 ? " md" : ""}">${i < 3 ? medal(i + 1) : i + 1}</span>${mxCar(m)}<b title="${esc(m)}">${esc(mxShort(m))}</b><span class="mb"><i style="width:${(n / mMax) * 100}%"></i></span><em>${fmtNum(n)}</em></div>`).join("") || `<div class="hint">차종이 확인된 글이 없습니다</div>`}</div></div>
      <div class="mx-sec"><div class="mx-h"><span class="mx-ic">☕</span>관심 동호회 이슈 순위 TOP 5 <small>차종 확인된 글 · 많은 차종부터</small></div>
        <div class="mx-regs mx-cafes">${cs.length ? mxRegRows(P, cs.slice(0, 5), cHref, cafeCell, false, cafeTitle, true) : `<div class="hint">차종이 확인된 동호회 이슈 글 집계를 모으는 중입니다</div>`}</div>
        ${cs.length > 5 ? `<div class="hint mx-more">그 밖에 ${cs.slice(5, 12).map(([c, n]) => `${esc(cafeTitle(c))} ${fmtNum(n)}`).join(" · ")}${cs.length > 12 ? ` 외 ${cs.length - 12}곳` : ""}</div>` : ""}</div>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; } // 같은 내용이면 다시 그리지 않음(애니메이션 재시작 방지)
    bindMxPlus(el);
  }
  // 이슈 구분별: 구분 카드 6개(건수 · 이전 기간 대비 · 날짜별 막대) + 채널 × 구분 표 + 사건・사고 낱말
  function drawItype() {
    const el = $q("#ityBody");
    if (!el || !data) return;
    const ds = data.inPeriod, pv = data.prev;
    const pq = PQ();
    const tot = (list, t) => list.reduce((a, d) => a + (data.by[d]?.itype?.[t] || 0), 0);
    const cnt = Object.fromEntries(ITYPE_ORDER.map((t) => [t, tot(ds, t)]));
    const all = sum(cnt);
    const issue = ds.reduce((a, d) => a + (data.by[d]?.issue || 0), 0);
    $q("#itySub").innerHTML = `<span class="cnt-basis">이슈 게시물 ${fmtNum(issue)}건 중 구분된 글 ${fmtNum(all)}건</span><span class="ity-info" tabindex="0" role="button" aria-label="구분된 글 설명">ⓘ<span class="ity-tipbox" role="tooltip"><b>구분된 ${fmtNum(all)}건</b> 이슈 글 중 내용을 보고 품질 · 응대 · 결품 · 사건・사고 · 보안・유출 · 리콜 6가지 중 하나로 나눈 글이에요.<br><b>나머지 ${fmtNum(Math.max(0, issue - all))}건</b> 이슈어에 걸렸지만 6가지 어디에도 딱 맞지 않는 글이에요. 예) 신차·가격 소식, 출고·시승 후기, 판매 실적, 업계 일반 기사, 관심 채널·동호회의 일상 글<br><small>구분이 틀리면 게시물 목록에서 배지를 눌러 바꿀 수 있어요.</small></span></span> ${subH(`${PL()} · 작성일 기준 · 담당자가 바꾼 구분 포함`)}`;
    const spark = period === 1 ? data.cur.slice(-7) : ds;
    const cards = ITYPE_ORDER.map((t) => {
      const n = cnt[t], p = tot(pv, t), d = n - p;
      const vals = spark.map((x) => data.by[x]?.itype?.[t] || 0), mx = Math.max(1, ...vals);
      const share = all ? Math.round((n / all) * 100) : 0;
      return `<a class="ity-card" style="--ic:${ITYPE[t].c}" href="#/posts/it-${t}?period=${pq}" title="${ITYPE[t].name} 게시물 보기"><i class="ity-wm" aria-hidden="true">${ITYPE[t].ic}</i>
        <div class="ity-ch">${itypeBadge(t)}<span class="ity-share">${share}%</span></div>
        <div class="ity-n">${fmtNum(n)}<small>건</small></div>
        <div class="ity-d ${d > 0 ? "up" : d < 0 ? "down" : ""}">${PREV()} ${d > 0 ? `▲ ${fmtNum(d)}` : d < 0 ? `▼ ${fmtNum(-d)}` : "변동 없음"}</div>
        <div class="ity-sp">${vals.map((v, i) => `<i style="height:${Math.max(6, (v / mx) * 100)}%" title="${spark[i].slice(5).replace("-", "/")} · ${v}건"></i>`).join("")}</div>
      </a>`;
    }).join("");
    // 채널 × 구분
    const m = {};
    for (const d of ds) for (const [t, o] of Object.entries(data.by[d]?.itypeCh || {})) for (const [c, v] of Object.entries(o)) ((m[c] ||= {})[t] = (m[c][t] || 0) + v);
    const chs = CH_ORDER.filter((c) => m[c] && sum(m[c])).sort((a, b) => sum(m[b]) - sum(m[a]));
    // 3D 면 그래프: 바닥 = 채널 × 이슈 구분 · 높이 = 글 수 (반투명 면 + 얇은 선) · 점에 마우스 = 숫자 · 누르면 그 글 목록
    const table = chs.length ? (() => {
      const C = chs, nI = C.length, nJ = ITYPE_ORDER.length;
      const Z = (i, j) => m[C[i]]?.[ITYPE_ORDER[j]] || 0;
      const max = Math.max(1, ...C.flatMap((c) => Object.values(m[c])));
      // 카드 칸의 실제 가로:세로 비율에 맞춰 그림 판 크기를 정함 → 가로·세로 모두 꽉 참 (칸 크기가 바뀌면 다시 그림)
      const sr = el.querySelector(".ity-surf")?.getBoundingClientRect();
      const H = 228, W = sr?.width > 50 && sr?.height > 50 ? Math.max(300, Math.min(900, (H * sr.width) / sr.height)) : 520, span = nI - 1 + nJ - 1;
      // 위 9(봉우리 숫자) · 아래 23(이름 글자) 빼고, 바닥 깊이 42% · 봉우리 높이 58%
      // 이름 글자가 줄마다 한 줄 높이(12) 이상 떨어지게 바닥 깊이를 잡음 → 채널 이름 · 구분 이름이 서로 안 겹침
      const sx = (W - 62) / Math.max(1, span), sy = Math.max(12, (0.42 * (H - 32)) / Math.max(1, span));
      const hz = Math.max(60, H - 32 - span * sy), oy = 9 + hz, ox = 28 + (nJ - 1) * sx;
      // 높이: 1건만 있어도 바닥(0)과 확실히 떨어지게 최소 14% 띄우고, 나머지는 제곱근 비율 (작은 수끼리도 차이가 보이게 · 순서는 그대로)
      const zh = (z) => (z > 0 ? (0.14 + 0.86 * Math.sqrt(z / max)) * hz : 0);
      const P = (i, j, z) => [ox + (i - j) * sx, oy + (i + j) * sy - zh(z)];
      const f1 = (n) => n.toFixed(1);
      const ln = (p, q, cls) => `<line class="${cls}" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(q[0])}" y2="${f1(q[1])}"/>`;
      let g = `<defs><linearGradient id="sfFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b7cff" stop-opacity=".16"/><stop offset="1" stop-color="#22d3ee" stop-opacity=".05"/></linearGradient><linearGradient id="sfWall" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#7c8cff" stop-opacity=".14"/><stop offset="1" stop-color="#7c8cff" stop-opacity="0"/></linearGradient></defs>`;
      {
        const pp = (...q) => q.map((p) => p.map(f1).join(",")).join(" ");
        const up = (p) => [p[0], p[1] - hz];
        const a0 = P(0, 0, 0), aI = P(nI - 1, 0, 0), aJ = P(0, nJ - 1, 0), aIJ = P(nI - 1, nJ - 1, 0);
        g += `<polygon class="sf-wall" points="${pp(a0, aI, up(aI), up(a0))}" fill="url(#sfWall)"/><polygon class="sf-wall" points="${pp(a0, aJ, up(aJ), up(a0))}" fill="url(#sfWall)"/>`;
        g += `<polygon class="sf-floor" points="${pp(a0, aI, aIJ, aJ)}" fill="url(#sfFloor)"/>`;
        const lv = (i, j, h) => [ox + (i - j) * sx, oy + (i + j) * sy - h]; // 높이 눈금은 높이 기준 같은 간격 (값 계산과 무관)
        for (let k = 1; k <= 3; k++) { const h = (hz * k) / 4; g += `<polyline class="sf-lvl" points="${pp(lv(nI - 1, 0, h), lv(0, 0, h), lv(0, nJ - 1, h))}"/>`; }
      }
      g += `<g class="sf-guide"></g>`; // 안내선 층: 바닥 판 바로 위 · 격자 · 면 · 선 · 점 · 숫자 모두 그 위에
      for (let i = 0; i < nI; i++) g += ln(P(i, 0, 0), P(i, nJ - 1, 0), "sf-grid");
      for (let j = 0; j < nJ; j++) g += ln(P(0, j, 0), P(nI - 1, j, 0), "sf-grid");
      const o = P(0, 0, 0);
      g += ln(o, [o[0], o[1] - hz - 6], "sf-ax") + ln(o, P(nI - 1, 0, 0), "sf-ax") + ln(o, P(0, nJ - 1, 0), "sf-ax");
      const quads = [];
      for (let i = 0; i < Math.max(1, nI - 1); i++) for (let j = 0; j < nJ - 1; j++) quads.push([i, j]);
      quads.sort((x, y) => (x[0] + x[1]) - (y[0] + y[1]));
      const ii = (i) => Math.min(i, nI - 1);
      for (const [i, j] of quads) {
        const zs = [Z(i, j), Z(ii(i + 1), j), Z(ii(i + 1), j + 1), Z(i, j + 1)];
        const hi = zs.indexOf(Math.max(...zs));
        const col = ITYPE[ITYPE_ORDER[hi === 0 || hi === 1 ? j : j + 1]].c;
        const op = 0.12 + (zs.reduce((x, y) => x + y, 0) / 4 / max) * 0.55;
        const ps = [P(i, j, zs[0]), P(ii(i + 1), j, zs[1]), P(ii(i + 1), j + 1, zs[2]), P(i, j + 1, zs[3])];
        const zero = zs.every((z) => !z); // 네 꼭짓점이 모두 0인 칸은 어느 구분 색도 아님 → 옅은 회색
        g += `<polygon class="sf-q${zero ? " z0" : ""}" style="--d:${(i + j) * 40}ms" points="${ps.map((p) => p.map(f1).join(",")).join(" ")}" fill="${zero ? "rgb(6,9,20)" : col}" fill-opacity="${zero ? "0.32" : op.toFixed(2)}" stroke="${col}"/>`;
      }
      // 선: 한 채널 안에서 구분끼리 잇는 선(이슈별 연결, sf-lc) = 얇고 촘촘한 점선 · 같은 구분을 채널끼리 잇는 선(sf-li) = 실선
      {
        const seg = (p, q, col, cls) => `<line class="${cls}" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(q[0])}" y2="${f1(q[1])}" stroke="${col}"/>`;
        // 구분끼리 잇는 점선: 넘어가는 쪽(앞 구분, 예: 사건·사고 → 결품이면 결품) 색
        for (let i = 0; i < nI; i++) for (let j = 0; j < nJ - 1; j++) g += seg(P(i, j, Z(i, j)), P(i, j + 1, Z(i, j + 1)), ITYPE[ITYPE_ORDER[j]].c, "sf-lc");
        for (let j = 0; j < nJ; j++) for (let i = 0; i < nI - 1; i++) g += seg(P(i, j, Z(i, j)), P(i + 1, j, Z(i + 1, j)), ITYPE[ITYPE_ORDER[j]].c, "sf-li");
      }
      // 점: 모든 칸 (마우스 = 숫자 · 누르면 목록) · 채널마다 가장 많은 구분은 숫자 표시
      const tmax = ITYPE_ORDER.map((t, j) => Math.max(0, ...C.map((c, i) => Z(i, j))));
      C.forEach((c, i) => {
        let bj = 0; ITYPE_ORDER.forEach((t, j) => { if (Z(i, j) > Z(i, bj)) bj = j; });
        ITYPE_ORDER.forEach((t, j) => {
          const z = Z(i, j); if (!z) return;
          const [x, y] = P(i, j, z), top = z === tmax[j]; // 구분마다 가장 많은 점(빛 번지는 점)만 크게
          const fl = P(i, j, 0), ce = P(i, nJ - 1, 0), te = P(nI - 1, j, 0);
          g += `<a class="sf-pt" href="#/posts/it-${t}?ch=${c}&period=${pq}" data-c="${esc(c)}" data-t="${t}" data-n="${z}" data-g="${[x, y, ...fl, ...ce, ...te].map(f1).join(",")}">${z === tmax[j] ? `<circle class="sf-pulse" cx="${f1(x)}" cy="${f1(y)}" r="3" style="--ic:${ITYPE[t].c}"/><circle class="sf-pulse d2" cx="${f1(x)}" cy="${f1(y)}" r="3" style="--ic:${ITYPE[t].c}"/>` : ""}<circle class="sf-hit" cx="${f1(x)}" cy="${f1(y)}" r="7"/><circle class="sf-dot${top ? " top" : ""}" cx="${f1(x)}" cy="${f1(y)}" r="${top ? 2.8 : 1.8}" style="--ic:${ITYPE[t].c}"/><text class="sf-v${top ? " top" : ""}" x="${f1(x + 4)}" y="${f1(y - 4)}" style="fill:${ITYPE[t].c}">${z}</text></a>`;
        });
      });
      C.forEach((c, i) => { const [x, y] = P(i, nJ - 1, 0); g += `<foreignObject class="sf-chi" data-c="${esc(c)}" x="${f1(x - 21)}" y="${f1(y + 1)}" width="15" height="15"><div xmlns="http://www.w3.org/1999/xhtml" title="${esc(CH[c]?.name || c)}">${chIcon(c, true)}</div></foreignObject>`; });
      const tfs = Math.max(8, Math.min(10, sx * 0.4)); // 구분 이름 글자: 칸이 좁으면 작게 (두 줄 이름끼리 안 겹치게)
      ITYPE_ORDER.forEach((t, j) => { const [x, y] = P(nI - 1, j, 0); g += `<a class="sf-tl" data-t="${t}" href="#/posts/it-${t}?period=${pq}"><text class="sf-t" x="${f1(x + 6)}" y="${f1(y + 12)}" style="fill:${ITYPE[t].c};font-size:${tfs}px">${(() => { const w = ITYPE[t].name.split(/\s*・\s*/); return w.length > 1 ? `<tspan x="${f1(x + 6)}" dy="${f1(-tfs * 0.4)}">${w[0]}</tspan><tspan x="${f1(x + 6)}" dy="${f1(tfs * 1.02)}">${w[1]}</tspan>` : w[0]; })()}</text></a>`; });
      return `<div class="ity-surf"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}</svg></div>`;
    })() : `<div class="empty">구분된 이슈 글이 아직 없어요</div>`;
    // 사건・사고 낱말
    const ak = {};
    for (const d of ds) add(ak, data.by[d]?.accKw);
    const akl = ITYPE_SUB.accident.items.map(([w]) => [w, ak[w] || 0]); // 사건・사고 유형: 왼쪽 하위 메뉴와 같은 4가지 · 같은 순서 (화재 · 급발진 · 시동꺼짐 · 역주행)
    const amax = Math.max(1, ...akl.map(([, v]) => v));
    const acc = akl.some(([, v]) => v) ? akl.map(([w, v]) => `<a class="ity-ak" href="#/posts/it-accident?akw=${encodeURIComponent(w)}&period=${pq}" title="사건・사고 중 '${esc(w)}' ${v}건"><span>${esc(w)}</span><i style="width:${(v / amax) * 100}%"></i><b>${fmtNum(v)}</b></a>`).join("") : `<div class="empty">사건・사고 글이 없어요</div>`;
    // 응대 · 어디서 (블루핸즈 · 하이테크센터 · 카마스터 · 기타)
    const sv = {};
    for (const d of ds) add(sv, data.by[d]?.svcAt);
    const svs = sum(sv), svMax = Math.max(1, ...Object.values(sv));
    const svc = svs ? ITYPE_SUB.service.items.map(([k, n]) => `<a class="ity-ak ity-sv" href="#/posts/it-service?svc=${k}&period=${pq}" title="응대 중 ${esc(n)} ${sv[k] || 0}건"><span>${esc(n)}</span><i style="width:${((sv[k] || 0) / svMax) * 100}%"></i><b>${fmtNum(sv[k] || 0)}<small>${Math.round(((sv[k] || 0) / svs) * 100)}%</small></b></a>`).join("") : `<div class="empty">${cnt.service ? `응대 글 ${fmtNum(cnt.service)}건 · 어디서 통계는 새로 쌓이는 중` : "응대 글이 없어요"}</div>`;
    // 구분별 성향 (부정 · 단순비난 · 중립 · 긍정 비율)
    const ss = {};
    for (const d of ds) for (const [t, o] of Object.entries(data.by[d]?.itypeSent || {})) add((ss[t] ||= {}), o);
    // 구분별 부정 비율: 구분마다 큰 숫자 하나 (부정+단순비난 ÷ 그 구분 글) + 얇은 막대 하나
    const sTot = {}; for (const t of ITYPE_ORDER) add(sTot, ss[t]);
    const tn = sum(sTot), tBad = (sTot.neg || 0) + (sTot.abuse || 0);
    const sentAll = tn ? Math.round((tBad / tn) * 100) : null;
    // 방사형(육각형): 축 6개 = 이슈 구분 · 빨간 면 = 부정·단순비난 비율 · 파란 선 = 긍정 비율 (바깥 테두리 = 100%)
    const RW = 340, RH = 232, cx = RW / 2, cy = 112, rr = 72;
    const pt = (i, v) => { const a = (-90 + i * 60) * Math.PI / 180; return [cx + Math.cos(a) * rr * v, cy + Math.sin(a) * rr * v]; };
    const poly = (fn) => ITYPE_ORDER.map((t, i) => pt(i, fn(t)).map((x) => x.toFixed(1)).join(",")).join(" ");
    const rate = (t, ks) => { const o = ss[t] || {}, n = sum(o); return n ? ks.reduce((x, k) => x + (o[k] || 0), 0) / n : 0; };
    const grid = [0.25, 0.5, 0.75, 1].map((v) => `<polygon class="rd-g${v === 1 ? " rd-o" : ""}" points="${poly(() => v)}"/>`).join("") + ITYPE_ORDER.map((t, i) => { const [x, y] = pt(i, 1); return `<line class="rd-ax" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join("");
    const dots = ITYPE_ORDER.map((t, i) => { const v = rate(t, ["neg", "abuse"]); const [x, y] = pt(i, v); return sum(ss[t]) ? `<circle class="rd-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" style="--ic:${ITYPE[t].c}"/>` : ""; }).join("");
    const labels = ITYPE_ORDER.map((t, i) => {
      const [x, y] = pt(i, 1.24), n = sum(ss[t]), v = Math.round(rate(t, ["neg", "abuse"]) * 100);
      const anc = Math.abs(x - cx) < 4 ? "middle" : x > cx ? "start" : "end";
      const dy = y < cy - rr * 0.9 ? -6 : y > cy + rr * 0.9 ? 12 : 0;
      return `<a href="#/posts/it-${t}?sent=neg,abuse&period=${pq}"><title>${ITYPE[t].name} ${n}건 중 부정·단순비난 ${v}% — 눌러서 보기</title><text class="rd-l${n ? "" : " rd-none"}" x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anc}"><tspan class="rd-n" style="fill:${ITYPE[t].c}">${ITYPE[t].name}</tspan><tspan class="rd-v${v >= 60 ? " hot" : ""}" dx="5">${n ? `${v}%` : "–"}</tspan></text></a>`;
    }).join("");
    const sents = tn ? `<div class="ity-radar"><div class="ity-rd-box"><svg viewBox="0 0 ${RW} ${RH}" preserveAspectRatio="xMidYMid meet">${grid}<g class="rd-shape"><polygon class="rd-pos" points="${poly((t) => rate(t, ["pos"]))}"/><polygon class="rd-neg" points="${poly((t) => rate(t, ["neg", "abuse"]))}"/>${dots}</g>${labels}</svg></div><div class="ity-rd-lg"><span class="neg"><i></i>부정·단순비난</span><span class="pos"><i></i>긍정</span><span class="mut">바깥 선 = 100%</span></div></div>` : `<div class="empty">구분된 이슈 글이 없어요</div>`;
    // 품질 이슈 많은 차종 TOP 10
    const qm = {};
    for (const d of ds) add(qm, data.by[d]?.qModel);
    const qml = Object.entries(qm).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const qmax = Math.max(1, ...qml.map(([, v]) => v));
    const qtot = sum(qm);
    const qual = qml.length ? qml.map(([m, v], i) => `<a class="ity-qm" href="#/posts/it-quality?q=${encodeURIComponent(m)}&period=${pq}" title="품질 이슈 · ${esc(m)} ${v}건 — 눌러서 보기"><em class="${i < 3 ? "top" : ""}">${i + 1}</em>${mxCar(m, " ity-qcar")}<span>${esc(m)}</span><i style="width:${(v / qmax) * 100}%"></i><b>${fmtNum(v)}<small>${qtot ? Math.round((v / qtot) * 100) : 0}%</small></b></a>`).join("") : `<div class="empty">차종이 확인된 품질 글이 아직 없어요<br><small>(통계가 새로 쌓이는 중)</small></div>`;
    const html = `<div class="ity-cards">${cards}</div><div class="ity-row2"><div class="ity-box ity-b-ch"><h4>📡 채널별 이슈 구분</h4>${table}</div><div class="ity-box"><h4>🧭 구분별 성향${sentAll != null ? `<span class="ity-h-r">전체 <b>${sentAll}%</b></span>` : ""}</h4>${sents}</div><div class="ity-box"><h4 style="--ic:${ITYPE.quality.c}">🔧 품질 이슈 차종 TOP</h4><div class="ity-qms">${qual}</div></div><div class="ity-stack"><div class="ity-box"><h4 style="--ic:${ITYPE.service.c}">🎧 응대 · 어디서</h4><div class="ity-aks">${svc}</div></div><div class="ity-box"><h4 style="--ic:${ITYPE.accident.c}">🚨 사건・사고 유형</h4><div class="ity-aks">${acc}</div></div></div></div>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    // 칸 크기(가로:세로)가 바뀌면 3D 면 그래프를 그 비율로 다시 그림
    if (!el._sfRO && window.ResizeObserver) {
      let last = 0, raf = 0;
      el._sfRO = new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = el.querySelector(".ity-surf")?.getBoundingClientRect();
          if (!r || r.width < 50 || r.height < 50) return;
          const k = r.width / r.height;
          if (Math.abs(k - last) / (last || 1) < 0.03) return;
          const first = !last; last = k;
          if (!first || Math.abs(k - 520 / 228) > 0.02) { el._h = null; drawItype(); }
        });
      });
      el._sfRO.observe(el);
    }
    // 3D 면 그래프 점: 말풍선 (채널 아이콘 · 구분 뱃지 · 글 수)
    if (!el._sfTip) {
      el._sfTip = true;
      el.addEventListener("mouseover", (e) => {
        const a = e.target.closest?.(".sf-pt"), box = a?.closest(".ity-b-ch");
        if (!a || !box) return;
        clearTimeout(el._sfHideT);
        // 말풍선은 화면 맨 위층(body)에 띄워 카드 밖으로도 나올 수 있게 · 그래프를 덜 가리게 기본은 점 위쪽
        let tip = document.querySelector("body > .sf-tip");
        if (!tip) { tip = document.createElement("div"); tip.className = "sf-tip"; tip.setAttribute("aria-hidden", "true"); document.body.appendChild(tip); }
        const c = a.dataset.c, t = a.dataset.t, n = +a.dataset.n || 0;
                let tot = 0; a.closest("svg").querySelectorAll(`.sf-pt[data-c="${c}"]`).forEach((x) => (tot += +x.dataset.n || 0));
        tip.innerHTML = `<div class="sf-tip-row">${chIcon(c, true)}<b class="sf-tip-c">${esc(CH[c]?.name || c)}</b><span class="sf-tip-it sf-it-${t}" style="--ic:${ITYPE[t]?.c}"><svg class="sf-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" style="fill:var(--ic)"/><g class="sf-icg">${(ITYPE[t]?.ic || "").replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g></svg>${esc((ITYPE[t]?.name || t).replace(/\s*・\s*/g, "·"))}</span><span class="sf-tip-n${n >= 10000 ? " xs" : n >= 1000 ? " s" : ""}" style="--ic:${ITYPE[t]?.c}">${fmtNum(n)}<small>건</small></span></div><div class="sf-tip-f">${esc(CH[c]?.name || c)} 이슈 글의 ${tot ? Math.round((n / tot) * 100) : 0}% · 눌러서 보기</div>`;
        tip.style.setProperty("--ic", ITYPE[t]?.c || "#888");
        // 구분 아이콘: 동그라미와 아이콘을 한 그림 안에 넣고, 아이콘 실제 크기를 재서 정가운데에 놓음 (화면 반올림으로 어긋나지 않게)
        //  사건・사고 삼각형은 아래가 무거워 보여서 눈으로 보는 가운데에 맞게 살짝 위로
        const icg = tip.querySelector(".sf-icg");
        if (icg) { try { const bb = icg.getBBox(), m = Math.max(bb.width, bb.height); if (m > 0) { const k = 12 / m, dy = t === "accident" ? -0.6 : 0; icg.setAttribute("transform", `translate(${(12 - (bb.x + bb.width / 2) * k).toFixed(3)} ${(12 + dy - (bb.y + bb.height / 2) * k).toFixed(3)}) scale(${k.toFixed(4)})`); } } catch {} }
        const r = a.querySelector(".sf-dot").getBoundingClientRect(), br = box.getBoundingClientRect();
        const x = r.left + r.width / 2, w = tip.offsetWidth, h = tip.offsetHeight, gap = 12;
        // 가로: 점 가운데 기준 · 카드 왼쪽/오른쪽 끝에 닿으면 반대쪽으로 펼치고 꼬리만 점을 가리킴
        const left = Math.max(br.left + 6, Math.min(x - w / 2, br.right - 6 - w));
        // 세로: 위쪽 우선 · 화면 위 끝에 닿을 때만 아래로
        const below = r.top - gap - h < 6;
        tip.style.left = `${left}px`;
        tip.style.top = `${below ? r.bottom + gap : r.top - gap - h}px`;
        tip.style.setProperty("--ax", `${Math.max(12, Math.min(w - 12, x - left))}px`);
        tip.classList.toggle("below", below);
        tip.classList.add("on");
        // 안내선: 점 → 바닥으로 내려가서 → 바닥 격자를 따라 채널 아이콘 쪽 · 구분 이름 쪽으로 쭉 뻗음
        const svg = a.closest("svg"), gd = svg.querySelector(".sf-guide"), v = (a.dataset.g || "").split(",").map(Number);
        // 같은 점에 마우스 올림이 두 번 와도(터치 때 브라우저 + 탭 처리) 한 번만 그림 → 두 번 번쩍이지 않게
        const same = el._sfCurPt === a; el._sfCurPt = a;
        if (gd && v.length === 8 && !same) {
          const [px, py, fx, fy, cx, cy, tx, ty] = v, col = ITYPE[t]?.c || "#fff";
          const draw = () => {
            gd.classList.remove("out", "fast");
            const seg = (d, cls, delay) => `<path class="sf-gl ${cls}" d="${d}" style="--gc:${col};animation-delay:${delay}ms" pathLength="1"/>`;
            gd.innerHTML = seg(`M${px} ${py}V${fy}`, "drop", 0) + seg(`M${fx} ${fy}L${cx} ${cy}`, "run", 180) + seg(`M${fx} ${fy}L${tx} ${ty}`, "run", 180)
              + `<circle class="sf-gfoot" cx="${fx}" cy="${fy}" r="2" style="--gc:${col}"/><circle class="sf-gend" cx="${cx}" cy="${cy}" r="2.4" style="--gc:${col}"/><circle class="sf-gend" cx="${tx}" cy="${ty}" r="2.4" style="--gc:${col}"/>`;
            svg.classList.add("sf-hov"); svg.style.setProperty("--gc", col);
            svg.querySelectorAll(".sf-chi, .sf-tl").forEach((n) => n.classList.toggle("on", n.dataset.c === c || n.dataset.t === t));
            svg.querySelectorAll(".sf-pt").forEach((n) => n.classList.toggle("on", n === a));
          };
          clearTimeout(el._sfOut);
          // 앞 선이 남아 있으면(다른 점으로 바로 옮김): 빠르게 되감은 뒤 새 점 선을 그림
          if (gd.innerHTML) {
            svg.classList.add("sf-hov");
            svg.querySelectorAll(".sf-chi.on, .sf-tl.on").forEach((n) => n.classList.remove("on"));
            // 이미 되감는 중이면(앞 점에서 마우스가 빠져나간 직후) 처음부터 다시 되감지 않음 → 두 번 번쩍이지 않게
            if (!gd.classList.contains("out")) { void gd.getBoundingClientRect(); gd.classList.add("out", "fast"); }
            el._sfOut = setTimeout(draw, 150);
          } else draw();
        }
      });
      // 말풍선 · 안내선 닫기 (마우스 아웃 · 화면 이동 · 다른 곳 터치 때 같이 씀)
      const sfHide = (svg) => {
        document.querySelector("body > .sf-tip")?.classList.remove("on");
        el._sfSel = null; el._sfCurPt = null;
        if (!svg) return;
        svg.classList.remove("sf-hov");
        // 안내선: 그릴 때와 반대 순서로 되감기듯 사라짐 (끝점 → 바닥 선 → 내려온 선)
        const gd = svg.querySelector(".sf-guide");
        if (gd && gd.innerHTML) { gd.classList.add("out"); clearTimeout(el._sfOut); el._sfOut = setTimeout(() => { gd.innerHTML = ""; gd.classList.remove("out"); }, 270); }
        svg.querySelectorAll(".sf-chi.on, .sf-tl.on, .sf-pt.on").forEach((n) => n.classList.remove("on"));
      };
      el.addEventListener("mouseout", (e) => {
        const a = e.target.closest?.(".sf-pt");
        // 바로 다른 점으로 옮겨 가면 끄지 않고 바로 바꿈 (껐다 켜면서 그래프 전체가 밝아졌다 어두워져 번쩍임)
        if (a && !a.contains(e.relatedTarget) && el._ptr !== "touch") { const svg = a.closest("svg"); clearTimeout(el._sfHideT);
          // 그래프 밖으로 나가면 바로 끄고, 그래프 안에서 점 사이를 지나는 중이면 잠깐 기다림
          if (!e.relatedTarget?.closest?.(".ity-surf")) sfHide(svg); else el._sfHideT = setTimeout(() => sfHide(svg), 400); }
      });
      // 터치(모바일): 첫 번째 탭 = 말풍선 · 안내선만 · 같은 점을 한 번 더 탭 = 그 글 목록으로
      el.addEventListener("pointerdown", (e) => { el._ptr = e.pointerType; }, true);
      el.addEventListener("click", (e) => {
        const a = e.target.closest?.(".sf-pt");
        if (!a || el._ptr !== "touch") return;
        if (el._sfSel === a) { sfHide(a.closest("svg")); return; } // 두 번째 탭: 그대로 이동
        e.preventDefault();
        if (el._sfSel && el._sfSel !== a) el._sfSel.closest("svg")?.querySelectorAll(".sf-pt.on").forEach((n) => n.classList.remove("on"));
        el._sfSel = a;
        if (el._sfCurPt !== a) a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      });
      // 그래프 밖을 터치하면 닫기 · 다른 화면으로 가면(뒤로 가기 포함) 말풍선이 남지 않게 — 화면을 다시 열어도 한 번만 등록
      el._sfHide = sfHide; window._sfCur = el;
      if (!window._sfGlobal) {
        window._sfGlobal = true;
        document.addEventListener("pointerdown", (e) => { const c = window._sfCur; if (c?._sfSel && !e.target.closest?.(".sf-pt")) c._sfHide(c._sfSel.closest("svg")); }, true);
        window.addEventListener("hashchange", () => { document.querySelector("body > .sf-tip")?.classList.remove("on"); const c = window._sfCur; if (c) c._sfSel = null; });
      }
    }
  }
  function drawSafe() {
    const el = $q("#safe");
    if (!el || !data) return;
    const ds = period === 1 ? data.cur.slice(-7) : data.inPeriod;
    $q("#safeSub").innerHTML = subH(`${period === 1 ? "최근 7일" : PL()} · 수집일 기준`);
    const KINDS = [["fire", "🔥 화재", "#e0322f"], ["sudden", "💥 급발진 · 돌진", "#ff8a1f"], ["stall", "⚠️ 시동꺼짐", "#e6b800"]];
    el.innerHTML = KINDS.map(([k, name, col]) => {
      const vals = ds.map((d) => data.by[d]?.safe?.[k] || 0);
      const max = Math.max(1, ...vals), sum = vals.reduce((a, b) => a + b, 0);
      const dense = ds.length > 10;
      // 날짜 글자: 7일 이하는 매일, 8~14일은 하루 걸러, 그 이상은 7일마다 (카드 밖으로 밀리지 않게)
      const lblStep = ds.length <= 7 ? 1 : ds.length <= 14 ? 2 : 7;
      const base = `#/posts/all?safe=${k}&issue=1&sort=collectedAt`;
      const all = `${base}&period=custom&from=${ds[0]}T00:00&to=${ds[ds.length - 1]}T23:59`;
      return `<div class="safe-box"><a class="safe-h" href="${all}" title="이 기간 ${name} 게시물 보기"><b>${name}</b><span class="safe-sum" style="color:${col}">${fmtNum(sum)}<small>건</small></span></a>
        <div class="safe-bars${dense ? " dense" : ""}">${ds.map((d, i) => `<a class="safe-col" href="${base}&period=custom&from=${d}T00:00&to=${d}T23:59" title="${d.slice(5).replace("-", "/")} · ${vals[i]}건 — 눌러서 게시물 보기"><span class="safe-n">${vals[i] && !dense ? vals[i] : ""}</span><i class="${vals[i] && vals[i] === Math.max(...vals) ? "pk" : ""}${i === ds.length - 1 ? " now" : ""}" style="height:${(vals[i] / max) * 100}%;--c:${col};animation-delay:${i * 40}ms"></i><small>${(ds.length - 1 - i) % lblStep ? "&nbsp;" : d.slice(5).replace("-", "/")}</small></a>`).join("")}</div></div>`;
    }).join("");
  }
  async function loadTop() {
    try { topItems = (await store.be.getTop?.()) || []; } catch { topItems = []; }
    drawTop("views", true); drawTop("comments", true);
  }
  function drawTop(kind, anim = false) {
    const list = $q(kind === "views" ? "#topViews" : "#topComments");
    const tabsEl = $q(kind === "views" ? "#topViewsTabs" : "#topCommentsTabs");
    if (!list) return;
    const since = monthly ? rp.start.getTime() : period === 1 ? new Date().setHours(0, 0, 0, 0) : Date.now() - period * 86400e3;
    // 유튜브 숏츠는 빼고 (짧은 영상이라 조회수·댓글수 순위를 차지해 버려서)
    const rows = topItems.filter((x) => typeof x[kind] === "number" && x[kind] > 0 && x.time >= since && !isShorts(x) && (topMode === "all" || x.issue !== false)).sort((a, b) => b[kind] - a[kind] || String(a.id).localeCompare(String(b.id)));
    const groups = ["all", ...["youtube", "cafe", "community", "instagram", "news", "blog"].filter((g) => rows.some((x) => TOP_GROUP[x.channel] === g))];
    let tab = groups.includes(topTab[kind]) ? topTab[kind] : "all";
    const tabsHtml = groups.map((g) => `<button data-g="${g}" class="${g === tab ? "on" : ""}">${TOP_NAME[g]}</button>`).join("");
    if (tabsEl.dataset.html !== tabsHtml) {
      tabsEl.dataset.html = tabsHtml;
      tabsEl.innerHTML = tabsHtml;
      tabsEl.onclick = (e) => {
        const b = e.target.closest("button[data-g]");
        if (!b) return;
        topTab[kind] = b.dataset.g;
        try { localStorage.setItem("hdmon-toptab", JSON.stringify(topTab)); } catch {}
        drawTop(kind, true);
      };
    }
    tabsEl.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.g === tab));
    const shown = rows.filter((x) => tab === "all" || TOP_GROUP[x.channel] === tab).slice(0, 6);
    const max = shown[0]?.[kind] || 1;
    const html = shown.length ? shown.map((x, i) => `<a class="tp" href="${esc(x.url)}" target="_blank" rel="noopener" style="--i:${i}" title="${esc(x.title)}">
        <span class="tp-n">${i + 1}</span>${chIcon(x.channel, true)}
        <span class="tp-t"><b>${esc(x.title)}</b><small>${esc(sourceName(x) || x.source || CH[x.channel]?.name || "")}${x.short ? `<span class="badge b-shorts tp-sh">🎬 shorts</span>` : ""}</small></span>
        <span class="tp-v ${kind}">${TOP_ICON[kind]} <em data-to="${x[kind]}">${fmtNum(x[kind])}</em></span>
        <span class="tp-bar ${kind}"><i style="width:${Math.max(3, (x[kind] / max) * 100)}%"></i></span></a>`).join("")
      : `<div class="hint" style="padding:14px 2px">${topItems.length ? "이 기간·카테고리에 숫자가 있는 글이 없습니다" : "조회수·댓글수를 모으는 중입니다 (유튜브는 30분마다 갱신)"}</div>`;
    if (list.dataset.html === html && !anim) return;
    list.dataset.html = html;
    list.innerHTML = html;
    list.classList.toggle("anim", anim);
    if (anim) list.querySelectorAll("em[data-to]").forEach((e) => countUp(e, +e.dataset.to, { dur: 900 }));
    root.querySelectorAll(".top-sub").forEach((e) => {
      const h = `${PL()} <span class="top-mode">${[["issue", "이슈 글"], ["all", "전체 글"]].map(([v, l]) => `<button data-m="${v}" class="${topMode === v ? "on" : ""}">${l}</button>`).join("")}</span>`;
      if (e.dataset.html === h) return;
      e.dataset.html = h; e.innerHTML = h;
      e.onclick = (ev) => {
        const b = ev.target.closest("button[data-m]");
        if (!b || b.dataset.m === topMode) return;
        topMode = b.dataset.m;
        try { localStorage.setItem("hdmon-topmode", topMode); } catch {}
        drawTop("views", true); drawTop("comments", true);
      };
    });
  }

  // KPI 숫자: 바뀐 자릿수만 아주 큰 숫자가 무작위 순서로 위에서 '뚝' 떨어져 제자리에 앉음 (처음엔 모든 자릿수)
  function dropDigits(el, to, base = 0) {
    if (!el) return;
    const next = fmtNum(to);
    const prev = el.dataset.shown ?? "";
    if (prev === next && el.children.length) return;
    el.dataset.shown = next; // (data-s 는 옆 숫자 칸 표시라 겹치면 안 됨)
    el.dataset.v = to;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pad = Math.max(prev.length, next.length);
    const a = prev.padStart(pad, " "), b = next.padStart(pad, " ");
    const changed = [...b].map((c, i) => !prev || c !== a[i]);
    const order = changed.map((c, i) => (c ? i : -1)).filter((i) => i >= 0).sort(() => Math.random() - 0.5);
    let acc = base;
    const delayOf = new Map(order.map((i) => { const d = acc; acc += 55 + Math.random() * 55; return [i, d]; }));
    el.classList.add("dd-wrap");
    el.innerHTML = [...b].map((c, i) => {
      if (c === " ") return "";
      if (!/\d/.test(c)) return `<span class="dd-sep">${c}</span>`;
      if (!changed[i] || reduce) return `<span class="dd">${c}</span>`;
      // 위에서 떨어지거나 아래에서 솟아오름 (거리·좌우·각도·크기 모두 무작위)
      const fromTop = Math.random() < 0.55;
      const dy = (fromTop ? -1 : 1) * Math.round(110 + Math.random() * 120);
      const rot = Math.round((Math.random() - 0.5) * 70), sc = (2.2 + Math.random() * 2.2).toFixed(2), dx = Math.round((Math.random() - 0.5) * 240);
      return `<span class="dd drop" style="--dl:${Math.round(delayOf.get(i))}ms;--rot:${rot}deg;--sc:${sc};--dx:${dx}px;--dy:${dy}%;--bo:${fromTop ? 8 : -8}%">${c}</span>`;
    }).join("");
    // 떨어진 뒤 카드가 살짝 '쿵' 흔들림
    if (!reduce && order.length) {
      const card = el.closest(".kpi");
      const last = Math.max(...order.map((i) => delayOf.get(i))) + 520;
      setTimeout(() => { card?.classList.remove("thud"); void card?.offsetWidth; card?.classList.add("thud"); }, last);
    }
  }

  // 성향별 목록으로 (대시보드에서 보던 기간 그대로, 이슈 게시물 기준)
  // 대시보드 숫자와 같은 기준(수집일)으로 목록 열기
  const pq = () => `sort=collectedAt&period=${PQ()}`; // 카드와 같은 기간 · 수집일 기준
  const sentHref = (sent) => `#/posts/all?sent=${sent}&issue=1&sort=collectedAt&period=${PQ()}`;

  function draw(first = false) {
    if (!data) return;
    const A = agg(data.inPeriod);
    const P = agg(data.prev);
    const series = (f) => data.cur.map((k) => f(data.by[k] || {}));
    const neg = (s) => (s.sentIssue?.neg || 0) + (s.sentIssue?.abuse || 0);
    const kpis = [
      { label: "전체 수집", icon: "🗂", suffix: monthly ? { cls: "kpi-ns kpi-fit", pre: "가비지 포함 ", n: A.total + A.garbage, post: "건" } : null, v: A.total, p: P.total, sp: series((s) => s.total || 0), color: "--s1", href: `#/posts/all?${pq()}` },
      { label: "이슈 게시물", icon: "🚨", v: A.issue, p: P.issue, sp: series((s) => s.issue || 0), color: "--s2", href: `#/posts/all?issue=1&${pq()}` },
      { label: "부정·단순비난", icon: "😡", v: neg(A), p: neg(P), sp: series(neg), color: "--s8", href: sentHref("neg,abuse"), suffix: A.issue ? { cls: "kpi-ns kpi-pct", n: Math.round((neg(A) / A.issue) * 100), post: "%" } : null },
      { label: "가비지", icon: "🗑", v: A.garbage, p: P.garbage, sp: series((s) => s.garbage || 0), color: "--s7", href: `#/posts/garbage?${pq()}`, good: true },
      { label: "관심 동호회 이슈", icon: "⭐", v: A.cat.cafe_fav || 0, p: P.cat.cafe_fav || 0, sp: series((s) => s.cat?.cafe_fav || 0), color: "--s6", href: `#/posts/cafe_fav?${pq()}` },
      { label: "관심 유튜브", icon: "▶️", suffix: { cls: "kpi-ns", pre: "숏츠 제외 ", n: Math.max(0, (A.cat.youtube_fav || 0) - (A.shortCat?.youtube_fav || 0)) }, v: A.cat.youtube_fav || 0, p: P.cat.youtube_fav || 0, sp: series((s) => s.cat?.youtube_fav || 0), color: "--s5", href: `#/posts/youtube_fav?${pq()}` },
    ];
    const kEl = $q("#kpis");
    // 옆 작은 숫자가 카드 폭을 넘으면 글자를 조금씩 줄임 (한 줄 유지)
    const fitSuf = (sf) => {
      const card = sf.closest(".kpi");
      if (!card) return;
      sf.style.fontSize = ""; sf.classList.remove("fit-wrap");
      let fs = parseFloat(getComputedStyle(sf).fontSize);
      const edge = () => { const r = card.getBoundingClientRect(); return r.right - parseFloat(getComputedStyle(card).paddingRight || 0); };
      while (sf.getBoundingClientRect().right > edge() + 1 && fs > 9.5) { fs -= 0.5; sf.style.fontSize = `${fs}px`; }
      // 그래도 넘치면(카드가 아주 좁을 때) 큰 숫자 아래 줄로
      if (sf.getBoundingClientRect().right > edge() + 1) { sf.style.fontSize = ""; sf.classList.add("fit-wrap"); }
    };
    if (!kEl.dataset.fitBound) { kEl.dataset.fitBound = "1"; window.addEventListener("resize", () => kEl.querySelectorAll(".kpi-fit").forEach(fitSuf)); }
    if (first || kEl.children.length !== kpis.length || kEl.querySelector(".skeleton")) {
      kEl.innerHTML = kpis.map((k, i) => `<a class="card kpi hover" style="--i:${i};--accent:var(${k.color})" href="${k.href || "#/dashboard"}">
        <div class="k-label"><span class="k-ttl">${k.icon} ${esc(k.label)}</span><small class="k-basis">${PLs()} 수집</small></div><div class="k-val"><span data-k="${i}">0</span><small class="k-suf" data-s="${i}"></small></div>
        <div class="k-delta" data-d="${i}"></div>${sparkline(k.sp.slice(-Math.max(period, 7)), k.color)}</a>`).join("");
    }
    // 카드마다 무작위 순서로 차례차례 (동시에 떨어지지 않게)
    const cardOrder = kpis.map((_, i) => i).sort(() => Math.random() - 0.5);
    const cardDelay = new Map(cardOrder.map((ci, n) => [ci, n * 130 + Math.random() * 70]));
    kpis.forEach((k, i) => {
      // 자릿수가 많아지면(십만·백만 단위) 자간을 좁혀 카드 안에 여유 있게
      const kv = kEl.querySelector(`[data-k="${i}"]`)?.closest(".k-val");
      if (kv) { const d = String(Math.round(Math.abs(Number(k.v) || 0))).length; kv.classList.toggle("k-d6", d === 6); kv.classList.toggle("k-d7", d >= 7); }
      dropDigits(kEl.querySelector(`[data-k="${i}"]`), k.v, cardDelay.get(i));
      // 옆 숫자(부정 % · 숏츠 제외): 큰 숫자가 떨어진 뒤 톡 튀어나오며 숫자가 올라감 (값이 바뀔 때마다)
      const sf = kEl.querySelector(`[data-s="${i}"]`);
      if (sf && k.suffix && sf.dataset.n !== String(k.suffix.n)) {
        const em0 = sf.querySelector("em");
        const from = em0 ? +em0.dataset.v || 0 : 0;
        sf.dataset.n = k.suffix.n;
        sf.className = `k-suf ${k.suffix.cls}`;
        sf.innerHTML = k.suffix.cls.includes("kpi-fit") ? `<span class="pre">${(k.suffix.pre || "").trim()}</span><span><em data-v="${from}">${fmtNum(from)}</em>${k.suffix.post || ""}</span>` : `${k.suffix.pre || ""}<em data-v="${from}">${fmtNum(from)}</em>${k.suffix.post || ""}`; // 가비지 포함 → 숫자 오른쪽에 2줄
        const wait = cardDelay.get(i) + 420;
        sf.style.setProperty("--sd", `${wait}ms`);
        sf.classList.remove("in"); void sf.offsetWidth; sf.classList.add("in");
        setTimeout(() => countUp(sf.querySelector("em"), k.suffix.n, { dur: 650 }), wait);
        if (k.suffix.cls.includes("kpi-fit")) { [0, wait + 950, wait + 2200].forEach((t) => setTimeout(() => fitSuf(sf), t)); document.fonts?.ready.then(() => fitSuf(sf)); } // 큰 숫자 굴림·글꼴 로딩이 끝난 뒤에도 다시 맞춤
      } else if (sf && !k.suffix) { sf.className = "k-suf"; sf.innerHTML = ""; delete sf.dataset.n; }
      const d = kEl.querySelector(`[data-d="${i}"]`);
      const diff = k.v - k.p;
      const pct = k.p ? Math.round((diff / k.p) * 100) : null;
      d.className = `k-delta ${diff > 0 ? "up" : diff < 0 ? "down" : "flat"}${k.good ? " good" : ""}`;
      d.innerHTML = `${diff > 0 ? "▲" : diff < 0 ? "▼" : "–"} ${fmtNum(Math.abs(diff))}${pct !== null ? ` (${Math.abs(pct)}%)` : ""}<small>${PREV()} 대비</small>`;
    });

    // 추이
    if (period === 1) {
      const hrs = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
      const today = data.by[dayKey()] || {};
      // 시간대별 이슈 글: 하루치가 온전히 쌓인 날만 (중간부터 쌓인 날은 앞 시간이 0으로 보이므로 전체 수집으로)
      const hiSum = Object.values(today.hourIssue || {}).reduce((a, v) => a + (v || 0), 0);
      const hi = today.hourIssue && (today.issue || 0) > 0 && hiSum >= (today.issue || 0) * 0.9 ? today.hourIssue : null;
      stackedBars($q("#trend"), { labels: hrs.map((x) => `${+x}시`), series: [{ key: "all", name: hi ? "이슈" : "수집", color: "--s1", values: hrs.map((x) => (hi ? hi[x] : today.hour?.[x]) || 0) }], live: new Date(Date.now() + 9 * 3600e3).getUTCHours() });
      $q("#trendTitle").textContent = hi ? "시간대별 이슈 게시물" : "시간대별 게시물";
      $q("#trendSub").innerHTML = subH(hi ? "오늘 · 수집 시각 기준" : "오늘 · 전체 수집 (가비지 포함)");
      $q("#trendLegend").innerHTML = "";
    } else {
      const labels = data.inPeriod.map((k) => k.slice(5).replace("-", "/"));
      const ser = CH_ORDER.filter((c) => A.chIssue[c] || A.ch[c]).map((c) => ({ key: c, name: CH[c].name, color: CH[c].color, values: data.inPeriod.map((k) => data.by[k]?.chIssue?.[c] || 0) }));
      stackedBars($q("#trend"), { labels, series: ser, hidden: hiddenSeries });
      $q("#trendTitle").textContent = "채널별 이슈 게시물";
      $q("#trendSub").innerHTML = subH(`${PL()} · 막대에 마우스를 올려 보세요`);
      $q("#trendLegend").innerHTML = ser.map((s) => `<span data-s="${s.key}" class="${hiddenSeries.has(s.key) ? "off" : ""}"><i style="background:var(${s.color})"></i>${esc(s.name)} ${fmtNum(A.chIssue[s.key] || 0)}</span>`).join("");
      $q("#trendLegend").querySelectorAll("[data-s]").forEach((sp) => sp.onclick = () => { hiddenSeries.has(sp.dataset.s) ? hiddenSeries.delete(sp.dataset.s) : hiddenSeries.add(sp.dataset.s); draw(); });
    }

    // 도넛
    const parts = SENT_ORDER.map((k) => ({ name: SENT[k].name, value: A.sentIssue[k] || 0, color: SENT[k].color }));
    const tot = parts.reduce((a, p) => a + p.value, 0);
    donut($q("#donut"), { parts, center: fmtNum(tot), sub: "이슈 게시물", onClick: (i) => (location.hash = sentHref(SENT_ORDER[i])) });
    // 날짜별 성향 추이: 하루 이슈 게시물의 성향 비율을 쌓은 막대 (오늘 보기면 최근 7일)
    {
      const days = period === 1 ? data.cur.slice(-7) : data.inPeriod;
      const dense = days.length > 10;
      $q("#sentTrend").innerHTML = `<div class="st-head">날짜별 성향 비율 <span>${period === 1 ? "최근 7일" : PL()} 수집 · 이슈 게시물</span></div>
        <div class="st-bars ${dense ? "dense" : ""}">${days.map((k, i) => {
          const s = data.by[k]?.sentIssue || {};
          const t = SENT_ORDER.reduce((a, x) => a + (s[x] || 0), 0);
          const segs = SENT_ORDER.map((x) => (t && s[x] ? `<i style="height:${(s[x] / t) * 100}%;background:var(${SENT[x].color})"></i>` : "")).join("");
          const tip = esc(`<b>${k.slice(5).replace("-", "/")}</b>${SENT_ORDER.map((x) => `${SENT[x].name} ${fmtNum(s[x] || 0)}`).join(" · ")}`);
          return `<div class="st-col${i === days.length - 1 ? " today" : ""}" style="--i:${i}" data-tip="${tip}"><div class="st-stack">${segs || `<i class="empty"></i>`}</div><small>${dense && (days.length - 1 - i) % 7 ? "" : k.slice(5).replace("-", "/")}</small></div>`;
        }).join("")}</div>`;
      $q("#sentTrend").querySelectorAll("[data-tip]").forEach((c) => {
        c.addEventListener("mousemove", (e) => showTip(e, c.dataset.tip));
        c.addEventListener("mouseleave", hideTip);
      });
    }
    $q("#dlegend").innerHTML = parts.map((p, i) => `<a class="dl-link" href="${sentHref(SENT_ORDER[i])}" title="${p.name} 게시물 보기"><div class="r"><span class="badge b-sent ${SENT[SENT_ORDER[i]].cls}">${p.name}</span><b>${fmtNum(p.value)}</b><span class="hint">${tot ? Math.round((p.value / tot) * 100) : 0}%</span></div>
      <div class="bar-bg"><div style="width:${tot ? (p.value / tot) * 100 : 0}%;background:var(${p.color});color:var(${p.color});animation-delay:${i * 120}ms"></div></div></a>`).join("");

    // 키워드
    // 이슈 글만 센 키워드(kwIssue): 이 칸이 생긴 뒤 처음부터 쌓인 날(12/6~)·다시 계산한 날만 쓰고, 그 전 날은 예전 칸(가비지 포함)으로
    const KWI_FROM = "2026-12-06", KWI_AT = Date.parse("2026-12-04T23:40:00Z");
    const kwAll = {};
    for (const k of data.inPeriod) {
      const s = data.by[k]; if (!s) continue;
      const ok = s.kwIssue && (k >= KWI_FROM || (s.rebuiltAt?.toMillis ? s.rebuiltAt.toMillis() : +new Date(s.rebuiltAt || 0)) >= KWI_AT);
      add(kwAll, ok ? s.kwIssue : s.kw);
    }
    const kws = Object.entries(kwAll).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "ko")).slice(0, 10);
    const kmax = kws[0]?.[1] || 1;
    $q("#kw").innerHTML = kws.length ? kws.map(([k, v], i) => `<a class="r" href="#/posts/all?kw=${encodeURIComponent(k)}&issue=1&sort=collectedAt&period=${PQ()}"><span class="n">${i + 1}</span><span class="name">${esc(k)}</span><b>${fmtNum(v)}</b><span class="track"><div style="width:${(v / kmax) * 100}%;animation-delay:${i * 70}ms"></div></span></a>`).join("") : `<div class="hint">이 기간에 해당하는 글이 없습니다</div>`;

    // 부정 비율
    const labels = data.inPeriod.map((k) => k.slice(5).replace("-", "/"));
    const ratio = data.inPeriod.map((k) => { const s = data.by[k] || {}; return s.issue ? (neg(s) / s.issue) * 100 : 0; });
    // 부정·단순비난: 기간 전체 비율 게이지 + 날짜별 막대 (오늘이면 최근 7일)
    const gDays = (period === 1 ? data.cur.slice(-7) : data.inPeriod).map((k) => { const s = data.by[k] || {}; const n = neg(s); return { label: k.slice(5).replace("-", "/"), pct: s.issue ? (n / s.issue) * 100 : 0, n, issue: s.issue || 0 }; });
    drawSafe();
    drawItype();
    drawRegion();
    drawMx();
    negGauge($q("#negline"), { neg: A.sentIssue?.neg || 0, abuse: A.sentIssue?.abuse || 0, issue: A.issue || 0, prevPct: P.issue ? (neg(P) / P.issue) * 100 : null, days: gDays });

    // 히트맵
    const hrs = (o) => Array.from({ length: 24 }, (_, i) => o?.hour?.[String(i).padStart(2, "0")] || 0);
    radialHours($q("#heat"), hrs(A), hrs(P), PREV());
    $q("#heatSub").innerHTML = subH(period === 1 && !monthly ? "오늘 수집" : `${PL()} 수집 합계`);
    root.querySelectorAll(".basis-sub").forEach((e) => (e.textContent = `${PL()} 수집 · ${e.dataset.what}`));
    root.querySelectorAll(".k-basis").forEach((e) => (e.textContent = `${PLs()} 수집`));
    // 숫자 기준 안내: '찾아온 날' vs '올라온 날' 두 가지로 쉽게
    const pl = PL();
    $q("#basisNote").innerHTML = `
      <div class="bn"><span class="bn-tag bn-c">📥 찾아온 날 기준</span><span><b>바로 아래 숫자 카드</b>(전체 수집·이슈·부정·가비지·관심 동호회·관심 유튜브)<b>와 그래프</b> — ${pl} 시스템이 <b>새로 찾아온</b> 글 수<small>어제 올라온 글도 ${period === 1 ? "오늘" : "이 기간에"} 처음 찾았으면 포함</small></span></div>
      <div class="bn"><span class="bn-tag bn-p">✍️ 올라온 날 기준</span><span><b>조회수·댓글수 TOP, 관심 동호회·유튜브 TOP, 왼쪽 메뉴 숫자, 게시물 목록</b> — ${pl} 실제로 <b>올라온</b> 글 수<small>그래서 숫자 카드와 다를 수 있어요</small></span></div>`;
    const issueN = A.total - A.garbage, gp = A.total ? (A.garbage / A.total) * 100 : 0;
    $q("#garbage").innerHTML = `<div class="ig-bar"><i style="width:${100 - gp}%;background:var(--grad)"></i><i style="width:${gp}%;background:var(--s7);opacity:.55;animation-delay:.3s"></i></div>
      <div class="ig-legend"><span>전체 <b>${fmtNum(A.total)}</b></span><span style="color:var(--brand)">이슈 <b style="color:var(--brand)">${fmtNum(issueN)}</b></span><span>가비지 <b>${fmtNum(A.garbage)}</b> (${Math.round(gp)}%)</span></div>`;

    // 채널·관심
    const rank = (el, entries, nameOf, hrefOf, icon, extOf) => {
      const max = Math.max(1, ...entries.map((e) => e[1] || 0)); // 순위가 수 순서가 아닐 수도 있어 가장 큰 수 기준
      const html = entries.length ? entries.map(([k, v, sh], i) => `<a class="r" href="${hrefOf(k)}"><span class="n">${icon ? icon(k) : i + 1}</span><span class="name">${esc(nameOf(k))}${extOf ? extOf(k) : ""}</span><b>${sh != null ? `<small class="r-sh">숏츠 ${fmtNum(sh)} · 제외 ${fmtNum(Math.max(0, v - sh))}</small>` : ""}${fmtNum(v)}</b><span class="track"><div style="width:${(v / max) * 100}%;animation-delay:${i * 70}ms"></div></span></a>`).join("") : `<div class="hint">이 기간에 해당하는 글이 없습니다</div>`;
      // 내용이 그대로면 다시 그리지 않음 (깜빡임 방지)
      if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
    };
    const catOf = { news: "news", cafe: "cafe", blog: "blog", post: "blog", youtube: "youtube", bobae: "community", clien: "community", ppomppu: "community", instagram: "instagram" };
    favN = Math.min(10, Math.max(7, Object.values(A.chIssue).filter((v) => v > 0).length));
    rank($q("#chs"), Object.entries(A.chIssue).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "ko")), (k) => CH[k]?.name || k, (k) => `#/posts/all?ch=${k}&issue=1&${pq()}`, (k) => chIcon(k, true));
    const ytName = Object.fromEntries((store.settings.favYoutube || []).map((c) => [c.id, c.name]));
    // 관심 동호회·유튜브 TOP: 통계 → (비어 있으면) 게시물에서 직접 센 값 → 마지막으로 본 순위를 유지하다가 바뀌면 갱신
    // 기준 설명: 선택한 기간에 수집된 관심 동호회·채널 게시물 수, 많은 순 7곳
    root.querySelectorAll(".fav-sub").forEach((e) => (e.textContent = `${PL()} 수집된 글 수 · 많은 순`));
    const cafeName = Object.fromEntries((store.settings.favCafes || []).map((c) => [c.id.toLowerCase(), c.name]));
    favTop("favCafe", "cafe_fav", A.favCafe, (k) => cafeName[k.toLowerCase()] || k, rank, null, true); // 목록과 같은 기준: 이슈 글 · 작성일
    $q("#favCafe").parentElement.querySelector(".fav-sub").textContent = `${PL()} 이슈 글 수(작성일) · 많은 순`;
    drawTop("views", first); drawTop("comments", first);
    favTop("favYt", "youtube_fav", A.favYt, (k) => ytName[k] || k, rank, A.favYtShort || {}, true);
    $q("#favYt").parentElement.querySelector(".fav-sub").textContent = `${PL()} 올라온 영상 수(작성일) · 많은 순`;
    drawStatus();
  }

  function drawStatus() {
    const r = store.status?.lastRun;
    $q("#runSub").innerHTML = subH(r ? `마지막 수집 ${fmtTime(r.at)} (${ago(r.at)}) · ${Math.round((r.ms || 0) / 1000)}초 · 받은 글 ${fmtNum(r.fetched)} · 새 글 ${fmtNum(r.created)} · 검색어 ${fmtNum(store.status.queries || 0)}개` : "아직 수집 기록이 없습니다");
    const x = store.status?.extLast;
    const extLine = x ? `<div>› 🧩 크롬 수집 도우미(네이버·뽐뿌): ${esc(fmtTime(x.at))} (${esc(ago(x.at))}) · 받은 글 ${fmtNum(x.received)} · 새 글 ${fmtNum(x.created)}${x.naver ? ` · ${esc(x.naver)}` : ""}</div>` : `<div>› 🧩 크롬 수집 도우미(네이버·뽐뿌): 아직 받은 기록 없음 (설정 → API 키 → 크롬 수집 도우미)</div>`;
    // AI 성향 분석: 마지막 시도 성공·실패 + 마지막 성공 + 오늘 모델별 사용 수
    const a = store.status?.ai;
    const ms = (t) => t?.toMillis ? t.toMillis() : +t;
    const short = (m) => String(m || "").replace(/^gemini-/, "").replace(/-latest$/, "");
    const pools = (a?.pools || []).map((p) => `${esc(short(p.model))} ${p.used}/${p.max}${p.blockedUntil > Date.now() ? ` (${esc(fmtTime(p.blockedUntil).slice(-5))}까지 쉼)` : ""}`).join(" · ");
    const aiLine = !a?.last ? `<div>› 🤖 AI 성향 분석: 아직 기록 없음</div>`
      : `<div>› 🤖 AI 성향 분석: ${a.last.ok ? `<b style="color:#2ecc71">✅ 성공</b> ${fmtNum(a.last.n)}건` : a.last.limit ? `<b style="color:#ffad1f">⏸ 오늘 무료 몫 다 씀</b> · 오후 5시 초기화 뒤 못 한 글 이어서 분석` : `<b style="color:#ff5a5a">❌ 실패</b>`} · ${esc(fmtTime(ms(a.last.at)))} (${esc(ago(ms(a.last.at)))})${a.last.model ? ` · ${esc(short(a.last.model))}` : ""}${!a.last.ok && a.last.msg && !a.last.limit ? ` · ${esc(a.last.msg)}` : ""}`
        + `${!a.last.ok && a.lastOk ? ` · 마지막 성공 ${esc(fmtTime(ms(a.lastOk.at)))} (${fmtNum(a.lastOk.n)}건)` : ""}${pools ? ` · 오늘 사용 ${pools}` : ""}</div>`;
    // 자가 점검 (30분마다): 스스로 고친 것(🛠)·확인이 필요한 것(⚠️) — 문제 없으면 한 줄로
    const sc = store.status?.selfCheck;
    // 자가 점검은 수집 상태와 따로 (확인 필요 → 스스로 고침 → 정상 순)
    $q("#scSub").innerHTML = subH(sc ? `${fmtTime(ms(sc.at))} (${ago(ms(sc.at))}) · 30분마다 자동 · 정상 ${fmtNum(sc.ok || 0)} · 스스로 고침 ${fmtNum(sc.fixed || 0)} · 확인 필요 ${fmtNum(sc.warn || 0)}` : "30분마다 자동으로 점검합니다");
    const ORDER = { warn: 0, fix: 1, ok: 2 };
    const ICO = { warn: "⚠️", fix: "🛠", ok: "✅" };
    const past = (sc?.recent || []).filter((x) => !(sc.items || []).some((y) => y.msg === x.msg)).slice(0, 5);
    $q("#sclog").innerHTML = !sc ? `<div class="hint">아직 점검 기록이 없습니다 (배포 후 30분 안에 첫 점검)</div>`
      : [...(sc.items || [])].sort((a, b) => ORDER[a.level] - ORDER[b.level]).map((x) => `<div class="sc-${x.level}">${ICO[x.level] || "·"} ${esc(x.msg)}</div>`).join("")
        + (past.length ? `<div class="hint" style="margin-top:6px">최근 스스로 고친·알린 기록</div>` + past.map((x) => `<div class="sc-past">${ICO[x.level] || "·"} <span class="hint">${esc(fmtTime(x.at))}</span> ${esc(x.msg)}</div>`).join("") : "");
    $q("#runlog").innerHTML = ((r?.log || []).map((l) => `<div>› ${esc(l)}</div>`).join("") || `<div class="hint">설정 → API 키를 넣으면 5분마다 자동으로 수집합니다.</div>`) + extLine + aiLine;
  }

  // 실시간 피드
  const shown = new Set();
  // 피드 탭: 전체 게시물 · 이슈 게시물 (고른 탭은 기억)
  let feedMode = (() => { try { return localStorage.getItem("hdmon-feedmode") === "issue" ? "issue" : "all"; } catch { return "all"; } })();
  function drawFeed(animateNew) {
    root.querySelectorAll("#feedMode button").forEach((b) => b.classList.toggle("on", b.dataset.f === feedMode));
    const items = feedMode === "issue" ? (store.live?.issues || (store.live?.items || []).filter((p) => p.isIssue)) : (store.live?.items || []);
    // 새 글이 들어올 때 잠깐 깔리는 옅은 배경 = 채널 아이콘·이름표 색
    const FEED_COLOR = { news: "#2f7bff", cafe: "#03c75a", blog: "#17b978", post: "#12a5a5", youtube: "#ff3b3b", bobae: "#ff8a1f", clien: "#3a6df0", ppomppu: "#a259ff", instagram: "#d6249f" };
    let k = 0; // 새 글 순서: 위에서부터 차례로 날아오게
    $q("#feed").innerHTML = items.length ? items.slice(0, 30).map((p) => `<a class="feed-item ${animateNew && !shown.has(p.id) ? "new" : ""}" style="--k:${animateNew && !shown.has(p.id) ? k++ : 0};--chc:${FEED_COLOR[p.channel] || "var(--brand)"}" href="${esc(p.url)}" target="_blank" rel="noopener">
      ${chIcon(p.channel, false, p)}<div style="min-width:0"><div class="t">${srcPill(p)}${naverN(p)}${esc(p.title)}</div><div class="m">${sentBadge(p.sentiment, p.sentimentBy)}${p.isIssue ? `<span class="badge b-warn b-shine">이슈</span>` : ""}${p.it ? itypeBadge(p.it, itypeKwOf(p.it, p), { mini: true }) : ""}<span>${esc(sourceName(p) || p.source || "")}</span><span>· ${ago(p.time)}</span></div></div></a>`).join("")
      : `<div class="empty"><div class="big">📡</div>${feedMode === "issue" ? "새 이슈 게시물을 기다리는 중…" : "수집을 기다리는 중…"}</div>`;
    items.forEach((p) => shown.add(p.id));
  }
  $q("#feedMode").onclick = (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b || b.dataset.f === feedMode) return;
    feedMode = b.dataset.f;
    try { localStorage.setItem("hdmon-feedmode", feedMode); } catch {}
    drawFeed(false);
  };
  drawFeed(false);
  loadTop();

  segmented($q("#period"), (v) => {
    monthly = v === "m";
    rp = reportPeriod();
    period = monthly ? rp.days : +v;
    $q("#period").classList.toggle("rp-on", monthly);
    drawRp();
    load();
  });
  // 지금 점검: 누르면 '점검 중' 진행 모션 (돌아가는 고리 + 흐르는 진행 줄 + 점검 항목이 차례로 바뀜)
  $q("#scNow")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (b.classList.contains("run")) return;
    const lbl = b.querySelector(".sc-lbl");
    const STEPS = ["학습 단어 점검 중", "AI 검토 중", "그래프 숫자 맞춰 보는 중", "알림·수집 확인 중"];
    let i = 0;
    b.classList.add("run"); b.disabled = true; lbl.textContent = STEPS[0];
    $q("#sclog").classList.add("sc-dim");
    const tick = setInterval(() => { lbl.textContent = STEPS[++i % STEPS.length]; }, 1800);
    try { const r = await store.be.selfCheckRun(); toast(`자가 점검 완료 · 스스로 고침 ${r.fixed}건 · 확인 필요 ${r.warn}건`); }
    catch (err) { toast(err.message, "err", 6000); }
    finally { clearInterval(tick); b.classList.remove("run"); b.disabled = false; lbl.textContent = "지금 점검"; $q("#sclog")?.classList.remove("sc-dim"); }
  });
  $q("#runNow")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try { const r = await store.be.runNow(); toast(`수집 완료 · 새 글 ${r.created}건`); load(); } catch (err) { toast(err.message, "err", 6000); }
  }));

  const onEv = (ev) => {
    if (ev.type === "live") { drawFeed(true); load(false); loadTop(); }
    if (ev.type === "liveEdit") { drawFeed(false); load(false); }
    if (ev.type === "status") drawStatus();
    if (ev.type === "theme") { root.classList.add("calm"); draw(); }
  };
  // '?' 안내 레이어: 카드(배경 흐림 효과) 안에서는 잘리므로 화면 맨 위(body)에 하나 띄워 내용을 옮겨 보여 줌 · 오른쪽·아래 끝을 넘지 않게
  const qPop = document.body.appendChild(Object.assign(document.createElement("div"), { className: "qtip-pop" }));
  qPop.setAttribute("role", "tooltip");
  let qOn = null;
  const showQ = (e) => {
    const q = e.target.closest?.(".qtip"); if (!q || q === qOn) return;
    qOn = q; qPop.innerHTML = q.querySelector(".qtip-body").innerHTML;
    const r = q.getBoundingClientRect(), w = Math.min(400, innerWidth - 24);
    qPop.style.width = `${w}px`; qPop.classList.add("on");
    const h = qPop.offsetHeight;
    qPop.style.left = `${Math.max(12, Math.min(r.left - 12, innerWidth - w - 12))}px`;
    qPop.style.top = `${r.bottom + 8 + h > innerHeight - 8 && r.top - 8 - h > 8 ? r.top - 8 - h : r.bottom + 8}px`;
  };
  const hideQ = (e) => { if (!qOn || (e?.relatedTarget && qOn.contains(e.relatedTarget))) return; qOn = null; qPop.classList.remove("on"); };
  root.addEventListener("mouseover", showQ);
  root.addEventListener("focusin", showQ);
  root.addEventListener("mouseout", (e) => { if (e.target.closest?.(".qtip") && document.activeElement !== qOn) hideQ(e); });
  root.addEventListener("focusout", (e) => { if (e.target.closest?.(".qtip")) hideQ(e); });
  const blurQ = () => { if (qOn) { qOn.blur(); hideQ(); } }; // 스크롤하면 레이어 닫음
  addEventListener("scroll", blurQ, { passive: true });
  store.listeners.add(onEv);
  let rt;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { root.classList.add("calm"); draw(); }, 200); };
  window.addEventListener("resize", onResize);
  const tick = setInterval(() => drawFeed(false), 60000);
  await load();
  // 오늘 날짜 · 현재 시각 (1초마다)
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  // 공휴일(대체공휴일 포함) — 일요일과 함께 빨간색
  const HOLI = new Set(["2026-01-01", "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-01", "2026-03-02", "2026-05-05", "2026-05-24", "2026-05-25", "2026-06-03", "2026-06-06", "2026-08-15", "2026-08-17", "2026-09-24", "2026-09-25", "2026-09-26", "2026-10-03", "2026-10-05", "2026-10-09", "2026-12-25",
    "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13", "2027-06-06", "2027-08-15", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27"]);
  // 이번 주 마지막 근무일(보통 금요일 · 금요일이 쉬면 그 전 근무일)이면 '주간 보고서 작성 날' 표시 — 날짜가 바뀔 때만 다시 그림
  const isWork = (x) => { const y = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; return !(HOLI.has(y) || x.getDay() === 0 || x.getDay() === 6 || y.slice(5) === "05-01"); };
  let wkDay = "";
  const drawWk = (d, ymd, kind) => {
    if (wkDay === ymd) return;
    wkDay = ymd;
    let last = kind === "근무일";
    for (let i = 1; last && d.getDay() + i <= 7; i++) { const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i); if (n.getDay() !== 0 && isWork(n)) last = false; }
    if (/[?&]wk=1/.test(location.search)) last = true; // 화면 확인용
    // 월간 실적보고서 작성일 = 실적 기간 마감일(25일 · 쉬는 날이면 그 전 근무일)
    const mon = ymd === ymdOf(reportPeriod(d).end) || /[?&]wk=m/.test(location.search);
    const w = $q("#wkRep");
    if (!w) return;
    const W = `<b class="k-wk">'주간 보고서'</b>`, M = `<b class="k-mon">'월간 실적보고서'</b>`;
    const what = mon && last ? `${M}·${W}` : mon ? M : W;
    w.hidden = !(last || mon);
    w.classList.toggle("mon", mon);
    w.innerHTML = last || mon ? `<i>${mon ? "📊" : "📝"}</i><span>오늘은 ${what} 작성 날입니다!</span>` : "";
    $q("#nowClock")?.classList.toggle("wk-on", last || mon);
  };
  const drawClock = () => {
    const d = new Date();
    const el = $q("#nowClock");
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // 공휴일 · 휴무일(토·일) = 빨강 / 근무일 = 파랑
    // 노동절(5/1)은 회사 휴무일
    const kind = HOLI.has(ymd) ? "공휴일" : d.getDay() === 0 || d.getDay() === 6 || ymd.slice(5) === "05-01" ? "휴무일" : "근무일";
    const red = kind !== "근무일";
    drawWk(d, ymd, kind);
    if (el) el.querySelector(".nc").innerHTML = `<span class="day-pill${red ? " off" : ""}">${kind}</span><span class="d${red ? " red" : ""}">${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()} (${WD[d.getDay()]})</span><b>${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}<span class="sec">:${String(d.getSeconds()).padStart(2, "0")}</span></b>`;
  };
  // 시계 상자 폭을 위 '모니터링 대시보드' 글자 폭에 맞춤
  const fitClock = () => {
    const h1 = root.querySelector(".page-head h1"), el = $q("#nowClock");
    if (!h1 || !el) return;
    const r = document.createRange();
    r.selectNodeContents(h1);
    const w = Math.round(r.getBoundingClientRect().width);
    if (w > 120) el.style.width = `${w}px`;
  };
  void fitClock; // 시계는 오른쪽 버튼 위로 옮김 (폭은 글자에 맞춤)
  drawClock();
  const clock = setInterval(drawClock, 1000);
  // 조회수·댓글수 TOP: 서버 문서가 바뀔 때마다 바로 다시 그림 (게시판 조회수·댓글수만 바뀌어도)
  let topSig = "";
  const unTop = store.be.watchTop?.((items) => {
    const sig = JSON.stringify(items.map((x) => [x.id, x.views, x.comments]));
    if (sig === topSig) return;
    const first = !topSig;
    topSig = sig; topItems = items;
    drawTop("views", first); drawTop("comments", first);
  });
  return { cleanup() { store.listeners.delete(onEv); window.removeEventListener("resize", onResize); removeEventListener("scroll", blurQ); document.removeEventListener("click", closeMxPop); qPop.remove(); clearInterval(tick); clearInterval(clock); unTop?.(); regionIO?.disconnect(); } };
}
