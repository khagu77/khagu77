// 예시 데이터 (주소에 ?demo) — Firebase 없이 화면·모션 확인용. 실제 분류 코드(shared)를 그대로 사용
import { DEFAULT_SETTINGS } from "./shared/defaults.js";
import { buildContext, classify, safeKinds, modelOf } from "./shared/classify.js";
import { regionOf } from "./shared/region.js";
import { svcOf } from "./ui.js";

const TITLES = {
  news: [
    "현대차 아이오닉5 ICCU 결함 무상수리 확대…12만대 대상", "[단독] 현대차 아이오닉5 ICCU 결함 무상수리 확대 12만대", "팰리세이드 2열 전동시트 끼임 사고…국토부 조사 착수",
    "현대차 3분기 영업이익 3조원대 회복", "고속도로 터널서 승용차 화재…운전자 대피", "제네시스 GV80 2열 컨트롤러 진동 불만 잇따라",
    "현대차, 신형 넥쏘 사전계약 1만대 돌파", "싼타페 하이브리드 누수 리콜 결정", "정의선 회장 美 조지아 공장 방문", "그랜저 페이스리프트 유출 사진 공개",
    "급발진 의심 사고 차량 블랙박스 공개…제조사 '결함 없다'", "현대차 블루멤버스 포인트 개편 논란",
  ],
  cafe: [
    "팰리세이드 3열 폴딩하다 손 끼일 뻔했어요", "아이오닉5 ICCU 경고등 떴습니다 ㅠㅠ", "그랜저 GN7 엔진오일 감소 저만 그런가요", "싼타페 MX5 하이브리드 출고 후기",
    "코나 EV 충전 중 경고등", "캐스퍼 일렉트릭 겨울 주행거리 실측", "GV70 블루핸즈 예약 너무 어렵네요", "스타리아 슬라이딩 도어 잡소리 해결 방법",
  ],
  blog: ["팰리세이드 LX3 3개월 실사용 후기", "아반떼 CN8 풀체인지 예상도 정리", "넥쏘 수소충전소 고장 또… 답답", "현대차 블루포인트 사용처 총정리"],
  youtube: ["팰리세이드 전동시트 끼임 실험해봤습니다", "현대차가 숨기고 싶은 ICCU 결함의 진실", "신형 그랜저 실내 최초 공개!", "아이오닉9 겨울 장거리 테스트", "오늘의 브이로그 | 공장 견학"],
  bobae: ["싼타페 급발진 의심 사고 블랙박스", "역시 흉기차 ㅉㅉ", "현대차 서비스센터 대응 최악이네요", "그랜저 누수로 3번째 입고"],
  clien: ["아이오닉6 긴급제동 오작동 경험담", "현대차 신차 일정 정리 (2027)", "코나 일렉트릭 화재 기사 보셨나요"],
  ppomppu: ["팰리세이드 하이브리드 계약했습니다 만족", "투싼 NX4 엔진 떨림 무상수리 대상인가요", "현대몰 포인트 이벤트 공유"],
};
const SOURCES = {
  news: ["연합뉴스", "한국경제", "매일경제", "모터그래프", "뉴시스", "조선비즈", "오토헤럴드"],
  cafe: [["LX3 클럽", "gamewinds"], ["팰리세이드 오너스 클럽", "tobloomer"], ["아이오닉 멤버스", "cafeclip"], ["그랜저GN7오너스", "allfm03"], ["자동차 동호회", "carclub"], ["싼타페MX5클럽", "choids"]],
  blog: ["카라이프", "드라이브로그", "모터리뷰"],
  youtube: [["인싸 케이", "UCjYS1a6ENGSfUfxEJpVCOtQ"], ["모트라인", "UCMTZqwCdw9Nynw9BkCgfeRQ"], ["한문철TV", "UCH5U89kvHrVxxS80xpoOydw"], ["오토카", "UCother"]],
  bobae: ["보배드림 국산차"], clien: ["클리앙 자동차당"], ppomppu: ["뽐뿌 자동차포럼"],
};
const WEIGHT = { news: 30, cafe: 26, blog: 14, youtube: 9, bobae: 9, clien: 6, ppomppu: 6 };

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const pickCh = () => {
  const tot = Object.values(WEIGHT).reduce((a, b) => a + b, 0);
  let r = rnd() * tot;
  for (const [k, w] of Object.entries(WEIGHT)) { r -= w; if (r <= 0) return k; }
  return "news";
};

const settings = structuredClone(DEFAULT_SETTINGS);
settings.siteUrl = location.origin;
settings.kakaoClientId = "demo";
const ctx = buildContext(settings);
const posts = [];
let n = 0;

function makePost(t) {
  const ch = pickCh();
  const title = pick(TITLES[ch]);
  const src = pick(SOURCES[ch]);
  const [source, sourceId] = Array.isArray(src) ? src : [src, ""];
  const item = { channel: ch, title, desc: `${title} — 관련 내용 요약 미리보기 문장입니다. 실제 화면에서는 검색 결과의 요약이 나옵니다.`, source, sourceId };
  const cls = classify(item, ctx) || classify({ ...item, title: `현대차 ${title}` }, ctx);
  const id = `d${++n}`;
  const url = ch === "youtube" ? `https://www.youtube.com/watch?v=demo${n}` : ch === "cafe" ? `https://cafe.naver.com/${sourceId}/${1000 + n}` : `https://example.com/${ch}/${n}`;
  const alerted = !!(cls.alert && rnd() < 0.35);
  const short = ch === "youtube" && rnd() < 0.4;
  return { id, ...item, url, site: ch === "news" ? pick(["yna.co.kr", "hankyung.com", "mk.co.kr", "motorgraph.com", "newsis.com", "chosun.com"]) : null, alerted, short, alertedAt: alerted ? t : null, alertedTo: alerted ? ["관리자", "김담당"] : [], ...cls, time: t, collectedAt: t, postedAt: t, dupOf: null, dupCount: ch === "news" && rnd() < 0.2 ? Math.ceil(rnd() * 6) : 0, ...(ch === "youtube" ? { views: Math.floor(rnd() * 250000), likes: Math.floor(rnd() * 4000), comments: Math.floor(rnd() * 600) } : ["bobae", "clien", "cafe"].includes(ch) ? { comments: Math.floor(rnd() * 40) } : {}), memo: "", star: rnd() < 0.05, hidden: false,
    thumb: ch === "youtube" ? null : null };
}

// 예시용 이슈 구분 (실제 구분은 서버 issuetype.js)
const DEMO_ACC = [["화재", /화재/], ["급발진", /급발진/], ["끼임", /끼임|끼일/], ["제동 불량", /긴급제동|브레이크/]];
function demoItype(p) {
  if (!(p.isIssue || p.must)) return { itype: "", itypeKw: [] };
  const t = p.title;
  const kw = DEMO_ACC.filter(([, re]) => re.test(t)).map(([w]) => w);
  const it = /유출|해킹/.test(t) ? "leak" : /리콜|무상수리/.test(t) ? "recall" : kw.length || /사고/.test(t) ? "accident" : /부품|결품/.test(t) ? "stock" : /블루핸즈|서비스센터|대응/.test(t) ? "service" : (p.kwGroups || []).some((g) => g === "quality" || g === "lx3") || /결함|누수|떨림|소음|잡소리|경고등|오작동|감소/.test(t) ? "quality" : "";
  return { itype: it, itypeKw: kw };
}
const now = Date.now();
for (let i = 0; i < 900; i++) {
  const ageH = Math.pow(rnd(), 1.6) * 24 * 14;
  const d = new Date(now - ageH * 3600e3);
  if (d.getHours() < 6 && rnd() < 0.6) continue;
  posts.push(makePost(d));
}
posts.forEach((p) => Object.assign(p, demoItype(p)));
posts.sort((a, b) => b.time - a.time);
// 예시: 동호회 글 작성자 닉네임 (지역 추정 보기용)
const NICKS = ["싼타페MX5_수원", "대구팰리", "부산해운대쏘나타", "일산투싼아빠", "그랜저GN7", "천안아산GV80", "서울강남캐스퍼", "청주아이오닉", "제주감귤코나", "광주첨단지구", "창원스타리아", "분당K8", "인천송도팰리", "포항넥쏘", "전주아반떼"];
posts.forEach((p, i) => { if (p.channel === "cafe") { p.author = NICKS[i % NICKS.length]; const r = regionOf(p.author); p.region = r?.sido || ""; p.regionPlace = r?.place || ""; } });

const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function stats() {
  const by = {};
  for (const p of posts) {
    const k = dk(p.collectedAt);
    const s = (by[k] ||= { day: k, total: 0, issue: 0, garbage: 0, ch: {}, cat: {}, sent: {}, hour: {}, kw: {}, grp: {}, favCafe: {}, favYt: {}, chIssue: {}, sentIssue: {} });
    const inc = (o, key) => { o[key] = (o[key] || 0) + 1; };
    s.total++; inc(s.ch, p.channel); inc(s.sent, p.sentiment); inc(s.hour, String(p.collectedAt.getHours()).padStart(2, "0"));
    for (const c of p.cats) { inc(s.cat, c); if (p.short) inc((s.shortCat ||= {}), c); }
    if (p.isIssue || p.must) { s.issue++; for (const w of p.kw) inc((s.kwIssue ||= {}), w); inc((s.hourIssue ||= {}), String(p.collectedAt.getHours()).padStart(2, "0")); inc(s.chIssue, p.channel); inc(s.sentIssue, p.sentiment); for (const k of safeKinds(p)) inc((s.safe ||= {}), k); if (p.region) { inc((s.region ||= {}), p.region); const m = modelOf(p); if (m) inc(((s.regionModel ||= {})[p.region] ||= {}), m); } } else s.garbage++;
    for (const w of p.kw) inc(s.kw, w);
    for (const g of p.kwGroups) inc(s.grp, g);
    if (p.fav && p.channel === "cafe") inc(s.favCafe, p.sourceId);
    if ((p.isIssue || p.must) && p.region && p.fav && p.channel === "cafe") { inc((s.regionFav ||= {}), p.region); const m = modelOf(p); if (m) inc(((s.regionModelFav ||= {})[p.region] ||= {}), m); }
    if ((p.isIssue || p.must) && p.channel === "cafe") { const m = modelOf(p); if (m && m !== "차종 미상") inc(((s.cafeModel ||= {})[String(p.sourceId || "기타").toLowerCase()] ||= {}), m); }
    if (p.fav && p.channel === "youtube") inc(s.favYt, p.sourceId);
    { const it = p.itypeManual === "none" ? "" : p.itypeManual || p.itype; if ((p.isIssue || p.must) && it) { inc((s.itype ||= {}), it); inc(((s.itypeCh ||= {})[it] ||= {}), p.channel); inc(((s.itypeSent ||= {})[it] ||= {}), p.sentiment || "neu"); if (it === "service") inc((s.svcAt ||= {}), svcOf(p)); if (it === "quality") { const m = modelOf(p); if (m && m !== "차종 미상") inc((s.qModel ||= {}), m); } if (it === "accident") for (const w of p.itypeKw || []) inc((s.accKw ||= {}), w); } }
  }
  return by;
}

const live = { items: [], at: new Date() };
const liveSubs = new Set();
const toLive = (p) => ({ id: p.id, title: p.title, channel: p.channel, source: p.source, url: p.url, time: p.time, sentiment: p.sentiment, isIssue: p.isIssue || p.must, kw: p.kw.slice(0, 3), ...((p.itypeManual === "none" ? "" : p.itypeManual || p.itype) ? { it: p.itypeManual || p.itype, itk: p.itypeKw || [] } : {}) });
live.items = posts.slice(0, 30).map(toLive);
setInterval(() => {
  const p = makePost(new Date());
  Object.assign(p, demoItype(p));
  posts.unshift(p);
  live.items = [toLive(p), ...live.items].slice(0, 40);
  live.at = new Date();
  liveSubs.forEach((cb) => cb({ ...live }));
}, 7000);

const users = [
  { uid: "u1", name: "관리자", email: "admin@example.com", dept: "품질", role: "admin", status: "active", kakaoConnected: true, alertOn: true, seenAt: new Date(), lastLoginAt: new Date(Date.now() - 2 * 3600e3) },
  { uid: "u2", name: "김담당", email: "kim@example.com", dept: "고객", role: "editor", status: "active", kakaoConnected: false, alertOn: false, seenAt: new Date(Date.now() - 3 * 3600e3), lastLoginAt: new Date(Date.now() - 26 * 3600e3) },
  { uid: "u3", name: "이신규", email: "lee@example.com", dept: "홍보", role: "viewer", status: "pending" },
];
const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));

function demoDaily() {
  const day = 864e5, t0 = new Date(); t0.setHours(7, 30, 0, 0);
  const runs = Array.from({ length: 12 }, (_, i) => { const end = +t0 - i * day; return { id: `run-${end + 3000e3}`, startedAt: end - 1800e3, finishedAt: end + 3000e3 - i * 60e3, range: { start: end - day, end }, count: 290 + ((i * 37) % 80), report: 6 + (i % 5), costUsd: 1.1 + (i % 4) * 0.13, model: "claude-opus-5-5", base: i === 3 ? "근무일 합본 2회" : "", stopped: i === 5, blocked: "", auto: true }; });
  const dk = (i) => { const d = new Date(+t0 - i * day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const ymd = (i) => dk(i).slice(2).replace(/-/g, "");
  return {
    runs,
    ppts: Array.from({ length: 10 }, (_, i) => ({ id: `${dk(i)}-${i % 3 ? "system" : "full"}-1`, date: dk(i), kind: i % 3 ? "system" : "full", name: `${ymd(i)}_현대차 온라인 이슈 보고서.pptx`, count: 6 + (i % 5), at: +t0 - i * day + 5400e3, size: 900000 + i * 30000, file: "x" })),
    raws: Array.from({ length: 6 }, (_, i) => ({ id: `raw-${i}`, date: dk(i), name: `${ymd(i)}_차종별 온라인 동향 raw data.xlsx`, at: +t0 - i * day + 6000e3, size: 3100000, detail: "품질 5행 · 응대 2행", file: "x" })),
    dts: Array.from({ length: 6 }, (_, i) => ({ id: `dt-${i}`, date: dk(i), name: `${ymd(i)}_일일동향_리스트.xlsx`, added: 6 + i, at: +t0 - i * day + 6600e3, file: "x" })),
    weeks: [{ at: +t0 - 2 * day, start: dk(6), end: dk(2), name: `${ymd(2)}_주간 모니터링 보고서.pptx`, count: 10, file: "x" }],
    months: [{ id: "mo-1", ym: dk(8).slice(0, 7), reportDate: dk(8), name: `${dk(8).slice(2, 7).replace("-", "")}_월간 실적 보고.pptx`, at: +t0 - 8 * day, file: "x" }],
    files: 419, size: 404234567, last: Date.now() - 120e3,
  };
}

export function createDemoBackend() {
  let authCb = null;
  let signed = true;
  return {
    demo: true,
    onAuth: (cb) => { authCb = cb; setTimeout(() => cb(signed ? { uid: "u1", email: "admin@example.com" } : null), 50); return () => {}; },
    signIn: async () => { signed = true; authCb?.({ uid: "u1", email: "admin@example.com" }); },
    signUp: async () => { signed = true; authCb?.({ uid: "u1", email: "admin@example.com" }); },
    signOut: async () => { signed = false; authCb?.(null); },
    resetPw: async () => {},
    changeEmail: async () => {},
    currentEmail: () => "admin@example.com",
    me: async () => ({ uid: "u1", ...users[0] }),
    getSettings: async () => settings,
    watchSettings: (cb) => { cb(settings); return () => {}; },
    saveSettings: async (patch) => { Object.assign(settings, patch); await delay(); },
    resetSettings: async (key) => { settings[key] = structuredClone(DEFAULT_SETTINGS[key]); },
    async countPosts({ cat = "all", from, to, sort = "time", short = null, sents = null, scope = null }) { if (scope) { cat = "all"; sents = null; short = null; } return posts.filter((p) => p.cats.includes(cat) && (!scope || (scope.channels.includes(p.channel) && (!scope.fav || p.fav))) && (!sents?.length || sents.includes(p.sentiment)) && (short === null || !!p.short === short) && (!from || p[sort] >= from) && (!to || p[sort] < to)).length; },
    async listPosts({ cat = "all", from, to, sort = "time", pageSize = 200, cursor = null, sents = null, scope = null }) {
      await delay(350);
      if (scope) { cat = "all"; sents = null; }
      let list = posts.filter((p) => p.cats.includes(cat) && (!scope || (scope.channels.includes(p.channel) && (!scope.fav || p.fav))) && (!sents?.length || sents.includes(p.sentiment)) && (!from || p[sort] >= from) && (!to || p[sort] < to)).sort((a, b) => b[sort] - a[sort]);
      const start = cursor || 0;
      const items = list.slice(start, start + pageSize);
      return { items, cursor: start + pageSize, done: start + pageSize >= list.length };
    },
    updatePost: async (id, patch) => { Object.assign(posts.find((p) => p.id === id) || {}, patch); },
    async previewPostUrl(url) { await delay(600); return /ppomppu/.test(url) ? { ok: false, reason: "사이트가 서버 접속을 막음" } : { ok: true, title: "(예시) 자동으로 읽은 제목", postedAt: new Date(Date.now() - 3600e3).toISOString(), desc: "자동으로 읽은 요약" }; },
    async addPostManual(d) { await delay(500); return { created: 1, channel: /ppomppu/.test(d.url) ? "ppomppu" : "news", isIssue: false, cats: ["all", "garbage"] }; },
    async moveToGarbage(ids, undo = false, mode = "") {
      if (mode === "unfav") { for (const id of ids) { const p = posts.find((x) => x.id === id); if (p) Object.assign(p, { favOut: true, alert: false, cats: (p.cats || []).filter((c) => !/_fav$/.test(c)) }); } return { moved: ids.length }; }
      for (const id of ids) { const p = posts.find((x) => x.id === id); if (p) Object.assign(p, { isIssue: undo, must: false, manualGarbage: !undo, cats: undo ? p.cats : ["all", "garbage"] }); }
      return { moved: ids.length };
    },
    async kakaoShare(ids, to) {
      await delay(900);
      for (const id of ids) Object.assign(posts.find((p) => p.id === id) || {}, { alerted: true, alertedAt: new Date(), alertedTo: ["관리자"] });
      return { sent: ids.length * (to === "all" ? 3 : 1), people: to === "all" ? ["관리자", "담당자1", "담당자2"] : ["관리자"], fails: [] };
    },
    async setSentiment(ids, sentiment) {
      for (const id of ids) Object.assign(posts.find((p) => p.id === id) || {}, { sentiment, sentimentBy: "manual", sentimentReason: "관리자 지정" });
      live.items = (live.items || []).map((p) => (ids.includes(p.id) ? { ...p, sentiment } : p));
      liveSubs.forEach((f) => f({ ...live }));
      return { updated: ids.length, reason: "관리자 지정" };
    },
    async setIssueType(ids, itype) {
      await delay(300);
      for (const id of ids) { const p = posts.find((x) => x.id === id); if (!p) continue; if (itype) p.itypeManual = itype; else delete p.itypeManual; }
      live.items = (live.items || []).map((x) => { if (!ids.includes(x.id)) return x; const p = posts.find((y) => y.id === x.id); return p ? toLive(p) : x; });
      liveSubs.forEach((f) => f({ ...live }));
      return { changed: ids.length };
    },
    watchLive: (cb) => { liveSubs.add(cb); cb(live); return () => liveSubs.delete(cb); },
    // 예시: 상단 카톡 알림 띠 (6초 뒤 새 카톡 1건 발송)
    watchKakao: (cb) => {
      const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      const al = posts.filter((p) => p.alerted).slice(0, 6).map((p, i) => ({ id: p.id, title: p.title, url: p.url, channel: p.channel, source: p.source, emoji: "", at: new Date(Date.now() - (i * 17 + 3) * 60e3) }));
      cb({ items: al, day, today: al.length });
      const t = setTimeout(() => { const p = posts.find((x) => !x.alerted && x.isIssue) || posts[0]; cb({ items: [{ id: "demo-new", title: p.title, url: p.url, channel: p.channel, source: p.source, emoji: "🔥", at: new Date() }, ...al], day, today: al.length + 1 }); }, 6000);
      return () => clearTimeout(t);
    },
    watchStatus: (cb) => { cb({ extLast: { client: "수집 도우미 1.6.5" }, lastRun: { at: new Date(Date.now() - 90e3), ms: 21400, fetched: 812, created: 37, log: ["네이버: 검색 83회 (전체 405개 중 83개 차례), 받은 글 690건", "유튜브 관심 채널 48곳 확인, 새 영상 3건", "커뮤니티 게시판 7곳, 새 글 41건", "Google 뉴스: 요청이 많아 잠시 쉬는 중 (11분 뒤 다시)", "저장: 후보 455건 중 새 글 37건", "알림: 2건 (메시지 6통)"] }, queries: 135 }); return () => {}; },
    async getStats(fromDay, toDay) { await delay(300); return Object.values(stats()).filter((s) => s.day >= fromDay && s.day <= toDay); },
    getCafeBook: async () => ({ cafegba: "★그랜저 공식 동호회[GBA 오너스 클럽]하이브리드" }),
    getTop: async () => posts.filter((p) => (p.isIssue || p.must) && (typeof p.views === "number" || typeof p.comments === "number")).map((p) => ({ id: p.id, title: p.title, url: p.url, channel: p.channel, source: p.source, time: +p.time, short: !!p.short, views: p.views ?? null, comments: p.comments ?? null })),
    getRuns: async () => [],
    async analyze(ids) {
      await delay(1500);
      const res = ids.map((id) => {
        const p = posts.find((x) => x.id === id);
        const s = /흉기차|ㅉㅉ/.test(p.title) ? "abuse" : /결함|누수|화재|끼|오작동|최악|사고|경고등|떨림/.test(p.title) ? "neg" : /만족|후기|공개|돌파|회복/.test(p.title) ? "pos" : "neu";
        Object.assign(p, { sentiment: s, sentimentBy: "gemini", sentimentReason: "예시 분석 결과" });
        return { id, sentiment: s, reason: "예시 분석 결과", by: "gemini" };
      });
      return { results: res, log: [] };
    },
    selfCheckRun: async () => ({ fixed: 0, warn: 0, ok: 10 }),
    runNow: async () => { await delay(2000); return { created: 12, fetched: 300, ms: 18000, log: ["(예시) 수집 완료"] }; },
    reclassify: async () => { await delay(1500); return { scanned: posts.length, changed: 42, days: 3 }; },
    listKwLog: async () => [
      { id: "k1", at: new Date(Date.now() - 3600e3), action: "add", word: "JX1", reason: "최근 7일 9건 · 매체 5곳에서 신차 관련 제목에 반복 등장", samples: ["제네시스 GV90 다음은 코드명 JX1…신형 대형 세단 출시 임박"], by: "auto" },
      { id: "k3", at: new Date(Date.now() - 5400e3), action: "suggest_remove", group: "lexicon:negative", word: "피해", reason: "이 단어가 든 글 27건 중 '부정'로 정해진 건 1건뿐 — 사전에서 뺄지 확인해 주세요", by: "auto" },
      { id: "k4", at: new Date(Date.now() - 5400e3), action: "add", group: "lexicon:positive", word: "만족", reason: "담당자·AI가 정한 성향 12건 중 92%가 '긍정'", by: "auto" },
      { id: "k2", at: new Date(Date.now() - 86400e3), action: "suggest_remove", word: "satafe", reason: "60일 동안 이 단어가 들어간 글이 하나도 없음 — 지울지 확인해 주세요", by: "auto" },
    ],
    listSettingsHistory: async () => [{ id: "h1", at: new Date(Date.now() - 7200e3), names: ["키워드"], diff: ["현대차 관련 기본어 ➕ JX1"], by: "자동 고도화" }],
    saveSettingsTracked: async () => ({ ok: true, needRe: true }),
    autoTuneRun: async () => { await delay(800); return { added: [], removed: [], suggested: [], log: ["(예시) 키워드 자동 고도화: 추가 0"] }; },
    autoTuneAct: async () => { await delay(400); return { ok: true }; },
    restoreSettings: async () => { await delay(400); return { ok: true }; },
    listUsers: async () => users,
    updateUser: async (uid, patch) => Object.assign(users.find((u) => u.uid === uid), patch),
    createUser: async (d) => { users.push({ uid: `u${users.length + 1}`, status: "active", ...d }); },
    deleteUser: async (uid) => users.splice(users.findIndex((u) => u.uid === uid), 1),
    updateMe: async (patch) => Object.assign(users[0], patch),
    secretsStatus: async () => ({ naverKeys: 2, youtubeKeys: 1, geminiKey: true, claudeKey: false, kakaoRestKey: true, kakaoSecret: true }),
    saveSecrets: async () => ({ naverKeys: 2, youtubeKeys: 1, geminiKey: true, claudeKey: true, kakaoRestKey: true, kakaoSecret: true }),
    kakaoConnect: async () => {},
    kakaoTest: async () => { await delay(600); },
    instagramConnect: async () => ({ username: "demo", page: "데모 페이지" }),
    makeIngestToken: async () => ({ token: "demo0123456789abcdef0123456789abcdef01234567" }),
    dailyBackupStatus: async () => ({ files: 419, size: 404234567, last: Date.now() - 120e3, runs: 91, ppts: 149 }),
    dailyDbIndex: async () => demoDaily(),
    dailyDbRun: async (id) => {
      const C = [["투싼 패밀리", "NX5"], ["그랜저 리더스 클럽", "GN7 PE"], ["GV80 멤버스", "JX PE"], ["아이오닉9 오너스", "ME1"], ["캐스퍼 일렉트릭 클럽", "AX EV"], ["클럽 싼타페", "MX5"]];
      const S = ["엔진 경고등 점등 후 견인 입고했으나 소비자 과실 판정에 응대 불만", "시동 OFF 시 운전석 시트 등받이가 기울어지는 증상 지속", "주행 중 진동 발생 및 가속 불가로 사고 위험 경고", "변속 시 떨림 발생 후 변속기 교체 우려", "앱 원격 잠금 후 도어 잠금 해제 반복", "ICCU 무상수리 입고했으나 부품 재고 없어 3주 대기", "겨울철 전면 냉각팬 굉음 및 냉각수 감소 문의", "브레이크 밟을 때 페달 간섭으로 신발 걸림", "서비스센터 예약 지연 및 안내 미흡 불만"];
      const rows = Array.from({ length: 34 }, (_, i) => ({ url: i % 7 ? `https://cafe.naver.com/club${i % 6}/${1500 + i}` : [`https://www.bobaedream.co.kr/view?code=national&No=${i}`, `https://www.clien.net/service/board/cm_car/${i}`, `https://www.ppomppu.co.kr/zboard/view.php?id=car&no=${i}`][(i / 7) % 3], title: S[i % 9], community: i % 7 ? C[i % 6][0] : ["보배드림", "클리앙", "뽐뿌"][(i / 7) % 3], date: Date.now() - (i + 2) * 1800e3, car: C[i % 6][1], year: i % 4 ? "" : `${23 + (i % 3)}년식`, category: ["품질", "품질", "응대", "결품"][i % 4], kind: i % 7 ? "cafe" : "community", summary: S[i % 9], views: [310, 4308, 166, 1790, 41, 512][i % 6], ccount: [7, 26, 4, 11, 1, 22][i % 6], report: i % 5 === 0, highlight: i % 8 === 3 ? "안전" : "" }));
      return { ...demoDaily().runs.find((r) => r.id === id), rows };
    },
    dailyDbEdit: async () => ({ ok: true }),
    dailySettings: async (d) => (d.op === "get" ? { settings: { model: "claude-opus-5-5", autoRun: true, autoRunTime: "06:50", rangeStartTime: "07:30", cutoffTime: "07:30", workdayReport: true, collectOnHolidays: true, workdays: "1,2,3,4,5", holidays: "2027-01-01 신정", speed: "normal", kakaoOn: true, kakaoManual: true, fileName: "{날짜}_차종별 온라인 동향_통합", priorityCars: "ME1, NH2, CN8, NX5, GN7 PE, US4 EV, JW", cafes: [{ name: "그랜저 리더스 클럽", id: "suddenattackskincafe", car: "GN7 PE / GN7", on: true }, { name: "영운모", id: "truckerking", car: "QZ / QV / QT", on: true, viaSearch: true, boards: "265" }, { name: "자동차 정비 공유 카페", id: "autowave21", car: "", on: false }], communities: [{ name: "보배드림", url: "https://www.bobaedream.co.kr/list?code=national", on: true }], highlights: [{ car: "LX3", topic: "2열·3열 전동 시트만" }], keywords: "품질: 고장, 불량", terms: "계기판 > 계기반", carCodes: "# 코드표\nCN7 PE: 아반떼", customPrompt: "" }, pc: { at: Date.now() - 30e3, client: "daily 1.10.191" }, edit: null, last: { at: Date.now() - 3600e3, keys: ["autoRunTime"] } } : { ok: true }),
    dailyExtension: async (d) => (d.op === "version" ? { version: "1.10.191" } : { version: "1.10.191", b64: btoa("PK") }),
    dailyCollect: async (d) => (d.op === "liveRun" ? { run: { id: "demo", at: Date.now() - 12e3, running: true, done: 13, total: 55, range: { start: Date.now() - 86400e3, end: Date.now() },
      sources: [["싼타페 패밀리", "42", "9", "9", "3", "완료"], ["투싼 패밀리", "35", "7", "4", "1", "본문 확인 중 (4/7)"], ["아반떼 동호회", "", "", "", "", "대기"]].map(([name, listed, cand, read, issues, status]) => ({ name, listed, cand, read, issues, status })),
      rows: [{ community: "싼타페 패밀리", car: "싼타페(MX5)", category: "품질", summary: "2열 전동시트 작동 중 끼임 불만", title: "시트", url: "https://cafe.naver.com/demo/1", date: Date.now() - 3600e3, highlight: true, report: true, views: 1200, ccount: 21, year: "24년식" },
        { community: "싼타페 패밀리", car: "싼타페(MX5)", category: "응대", summary: "서비스센터 수리 지연 불만", title: "센터", url: "https://cafe.naver.com/demo/2", date: Date.now() - 7200e3, views: 300, ccount: 4 },
        { community: "투싼 패밀리", car: "투싼(NX4)", category: "품질", summary: "주행 중 계기반 경고등 점등", title: "경고등", url: "https://cafe.naver.com/demo/3", date: Date.now() - 5400e3, safety: true, report: true, views: 800, ccount: 12 }] } }
      : d.op === "status" ? { now: Date.now(), pc: { at: Date.now() - 20e3, client: "daily 1.10.188", busy: false }, live: { running: true, at: Date.now() - 8e3, msg: "투싼 패밀리: 글 35개 확인", n: 17, done: 13, total: 55, range: { start: Date.now() - 86400e3, end: Date.now() } }, cmd: null, last: { op: "start", done: Date.now() - 300e3, result: "수집 화면을 열어 시작함", by: "데모" } } : { ok: true, cmd: { id: "c0000000000000demo" } }),
    dailyWebSave: async (d) => (d.op === "begin" ? { id: "w0000000000000demo", part: 3145728 } : d.op === "pending" ? { saves: [] } : { ok: true }),
    dailyDbFile: async (path) => {
      // 명령 프롬프트 예시 (데모)
      const now = Date.now(), pm = { "local/pptRules.json": [{ at: now - 864e5, rule: "아이오닉9(ME1) 테일게이트 글은 '전동 테일게이트 작동 불량'으로 쓴다", request: "카드 수정 요청", car: "ME1" }], "local/captureExcludes.json": [{ at: now - 2 * 864e5, text: "카페 공지: 게시판 이용 안내" }],
        "local/learned.json": [{ at: now - 3600e3, community: "그랜저 리더스 클럽", title: "주행 중 쏠림 문의", ch: { car: ["GN7", "GN7 PE"] } }], "local/pptLearned.json": [{ at: now - 7200e3, cafe: "투싼 패밀리", car: "NX4", ch: { short: ["소음", "2열 시트 잡소리"] } }] };
      if (pm[path]) return new Blob([JSON.stringify(pm[path])]); try { const r = await fetch(`/api/daily-file?path=${encodeURIComponent(path)}`); if (r.ok) return await r.blob(); } catch {} return new Blob(["demo"]); },
    kakaoUnlink: async () => { users[0].kakaoConnected = false; },
  };
}
