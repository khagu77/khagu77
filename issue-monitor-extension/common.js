// 여러 파일이 같이 쓰는 도구들

const timerWorker = (() => {
  try {
    if (typeof Worker === "undefined") return null;
    const w = new Worker("timer-worker.js");
    const waiting = new Map();
    let next = 1;
    w.onmessage = (e) => {
      const r = waiting.get(e.data);
      waiting.delete(e.data);
      if (r) r();
    };
    return {
      sleep: (ms) =>
        new Promise((r) => {
          const id = next++;
          waiting.set(id, r);
          w.postMessage({ id, ms: Math.max(0, ms) });
        }),
    };
  } catch {
    return null;
  }
})();
const sleep = (ms) => (timerWorker ? timerWorker.sleep(ms) : new Promise((r) => setTimeout(r, ms)));
const randomBetween = ([min, max]) => min + Math.floor(Math.random() * (max - min));
const pad2 = (n) => String(n).padStart(2, "0");

class StopError extends Error {}
class BlockedError extends Error {} // 네이버 보호조치·로그인 풀림 등 → 네이버 수집 즉시 중단
class PassError extends Error {} // 네이버 검색 경유로도 본문 확인 불가 → 그 글은 판정 없이 넘김

// 수집 기본 규칙 (명령 프롬프트 화면에 표시)
const COLLECT_RULES = [
  "네이버 카페 글을 바로 열었을 때 본문이 보이지 않으면(권한 제한·등급 제한 등), 넥쏘 카페·영운모에서 쓰는 방식처럼 네이버 검색(카페 탭)에서 제목으로 같은 글을 찾아 그 링크로 들어가 본문을 확인하는 것을 기본으로 한다. (넥쏘 카페·영운모는 처음부터 검색 경유)",
  "네이버 검색을 거쳐서도 본문을 확인하지 못한 글은 과감하게 넘긴다(pass). 검색 결과의 요약 문장만으로 판정하지 않으며, 보고서·데일리 DB 에도 넣지 않는다.",
  "넘긴 글은 수집 기록에 '본문 확인 불가 → 패스' 로 남기고, 커뮤니티 표의 상태에 패스 건수를 함께 보여 준다.",
];

// 속도 설정별 대기 시간(ms)
const DELAYS = {
  normal: { listPage: [3000, 6000], article: [5000, 10000], cafeGap: [4000, 8000], restEvery: 8, rest: [20000, 40000], community: [3000, 6000] },
  slow: { listPage: [6000, 10000], article: [9000, 16000], cafeGap: [8000, 15000], restEvery: 5, rest: [40000, 80000], community: [5000, 9000] },
};

// 네이버 카페 한 번 수집할 때 여는 화면 수 상한 (안전장치)
const NAVER_MAX_PAGEVIEWS = 700;
const NAVER_MAX_LIST_PAGES = 30; // 카페 하나당 목록 페이지 상한
const COMMUNITY_MAX_LIST_PAGES = 80;

function fmtDateTime(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function toLocalInputValue(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// 영어 오류·상태 문구를 한글로 (진행 상태·기록에 보이는 브라우저/서버 오류)
const KOR_MESSAGES = [
  [/Failed to fetch|NetworkError[^)]*|network error|net::ERR_[A-Z_]+|Connection error\.?/gi, "네트워크 연결 오류"],
  [/Request timed out\.?|\btimed? ?out\b|\bTimeout\b/gi, "응답 시간 초과"],
  [/(?:HTTP\s*)?\b429\b(?:\s*Too Many Requests)?|Too Many Requests|rate[_ ]?limit(?:_error)?/gi, "요청이 많아 잠시 제한됨"],
  [/overloaded_error|\bOverloaded\b|\b529\b/gi, "AI 서버 혼잡"],
  [/invalid x-api-key|authentication_error|\b401\b(?:\s*Unauthorized)?/gi, "API 키 오류"],
  [/credit balance[^.)]*|\bbilling\b[^.)]*/gi, "API 크레딧 부족"],
  [/Internal Server Error|Service Unavailable|Bad Gateway|\bapi_error\b|\bHTTP\s*50[0234]\b/gi, "서버 오류"],
  [/No tab with id[^.)]*\.?|No matching signature[^.)]*|Frame with ID[^.)]*|Cannot access contents of[^.)]*|The tab was closed\.?/gi, "작업 탭 오류(탭이 닫혔거나 바뀜)"],
  [/\bAbortError\b|The operation was aborted\.?/gi, "중단됨"],
  [/Unexpected token[^)]*|is not valid JSON|JSON\.parse[^)]*/gi, "응답 해석 오류"],
  [/Cannot read properties of (?:undefined|null)[^)]*|\S+ is not a function|\S+ is not defined/gi, "프로그램 내부 오류"],
  [/\bNot Found\b/g, "페이지 없음"],
  [/\bForbidden\b/g, "접근 거부"],
  [/^Error:\s*/i, ""],
];
function korMsg(text) {
  let s = String(text ?? "");
  if (!/[A-Za-z]{4,}/.test(s)) return s;
  for (const [re, ko] of KOR_MESSAGES) s = s.replace(re, ko);
  return s;
}

// 기본 수집 기간: 전일 기준 시각(기본 07:30) ~ 금일 기준 시각.
// 근무일 보고서 모드에서 오늘이 근무일이면 시작은 '직전 근무일' 기준 시각 (예: 월요일 → 금요일 07:30 ~ 월요일 07:30)
function cutoffHM(s, which = "end") {
  const v = which === "start" ? (s && (s.rangeStartTime || s.cutoffTime)) : s && s.cutoffTime;
  const m = String(v || "07:30").match(/^(\d{1,2}):(\d{2})/);
  return m ? [+m[1], +m[2]] : [7, 30];
}

function defaultRange(now = new Date(), s = null) {
  const [h, mi] = cutoffHM(s, "end");
  const [sh, sm] = cutoffHM(s, "start");
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi, 0);
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, sh, sm, 0);
  // 근무일 보고서 모드: 오늘이 근무일일 때만 직전 근무일부터 (월요일 → 금요일 07:30~). 주말·휴일은 그냥 전일부터
  if (s && s.workdayReport && typeof isWorkday === "function" && isWorkday(now, s)) {
    for (let i = 0; i < 7 && !isWorkday(start, s); i++) start = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, sh, sm, 0);
  }
  return { start, end };
}

// 화면/목록에 보이는 날짜 글자를 해석한다.
// → { date: Date, exact: 시각까지 알면 true } 또는 null
function parseKoreanDate(text, now = new Date()) {
  if (!text) return null;
  const s = String(text);
  let m = s.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[.일]?\s*(?:\([^)]*\))?\s*(?:(오전|오후)\s*)?(?:(\d{1,2}):(\d{2}))?/);
  if (m) {
    let h = m[5] !== undefined ? +m[5] : 0;
    if (m[4] === "오후" && h < 12) h += 12;
    if (m[4] === "오전" && h === 12) h = 0;
    const exact = m[5] !== undefined;
    return { date: new Date(+m[1], +m[2] - 1, +m[3], h, exact ? +m[6] : 0), exact };
  }
  m = s.match(/(?:^|[^\d])(\d{2})[./-](\d{2})[./-](\d{2})(?:\s+(\d{1,2}):(\d{2}))?/); // 26.10.10 / 26/10/10
  if (m) {
    const exact = m[4] !== undefined;
    return { date: new Date(2000 + +m[1], +m[2] - 1, +m[3], exact ? +m[4] : 0, exact ? +m[5] : 0), exact };
  }
  m = s.match(/(?:^|[^\d:])(\d{1,2}):(\d{2})(?::\d{2})?(?![\d])/); // 14:23 → 오늘
  if (m) {
    let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +m[1], +m[2]);
    if (d.getTime() > now.getTime() + 10 * 60000) d = new Date(d.getTime() - 86400000); // 자정 넘긴 경우
    return { date: d, exact: true };
  }
  m = s.match(/(\d+)\s*(분|시간)\s*전/);
  if (m) {
    const mins = m[2] === "분" ? +m[1] : +m[1] * 60;
    return { date: new Date(now.getTime() - mins * 60000), exact: true };
  }
  m = s.match(/(?:^|[^\d])(\d{1,2})[/.-](\d{1,2})(?![\d./-])/); // 10/10 → 올해
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]);
    if (d.getTime() > now.getTime() + 86400000) d = new Date(now.getFullYear() - 1, +m[1] - 1, +m[2]);
    return { date: d, exact: false };
  }
  return null;
}

// 날짜만 아는 글(시각 모름)이 기간에 걸칠 수 있는지
function mayBeInRange(parsed, range) {
  if (!parsed) return true;
  const t = parsed.date.getTime();
  if (parsed.exact) return t >= range.start.getTime() && t < range.end.getTime();
  const dayEnd = t + 86400000;
  return dayEnd > range.start.getTime() && t < range.end.getTime();
}

// 목록 한 페이지가 기간보다 오래된 글들로 넘어갔는지: 날짜를 아는 일반 글의 절반 이상이 기간 시작보다 오래되면 true
// (공지·옆쪽 인기글처럼 오래된 글이 섞여 있어도 일찍 멈추지 않도록 비율로 본다)
function pageIsPastRange(items, range) {
  let dated = 0;
  let older = 0;
  for (const it of items) {
    if (it.notice || it.ts === null || it.ts === undefined) continue;
    dated++;
    const t = it.ts;
    if (it.exact ? t < range.start.getTime() : t + 86400000 <= range.start.getTime()) older++;
  }
  return dated > 0 && older * 2 >= dated;
}

function inRange(date, range) {
  const t = date.getTime();
  return t >= range.start.getTime() && t < range.end.getTime();
}

// 부정 이슈 키워드 (설정 화면에서 고칠 수 있음). AI 없이 고를 때, AI 실패 시 대신 고를 때 쓰고 AI 에게도 참고로 알려준다.
let ISSUE_KEYWORDS = { 품질: [], 응대: [], 결품: [] };
let EXCLUDE_KEYWORDS = [];

function parseKeywordText(text) {
  const out = { 품질: [], 응대: [], 결품: [], 제외: [] };
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^\s*(품질|응대|결품|제외)\s*[:：]\s*(.*)$/);
    if (!m) continue;
    out[m[1]].push(...m[2].split(/[,，]/).map((w) => w.trim()).filter(Boolean));
  }
  return out;
}

function setIssueKeywords(text) {
  const k = parseKeywordText(text);
  ISSUE_KEYWORDS = { 품질: k.품질, 응대: k.응대, 결품: k.결품 };
  EXCLUDE_KEYWORDS = k.제외;
}
setIssueKeywords(typeof DEFAULT_KEYWORDS !== "undefined" ? DEFAULT_KEYWORDS : "");

// 자동차 커뮤니티의 단순 뉴스·해외 이슈 공유 글 (키워드 모드에서 뺀다. AI 모드는 AI 가 판단)
const COMMUNITY_NEWS_RE = /뉴스|기사|외신|속보|단독|보도|해외|미국|북미|유럽|독일|중국|일본|인도|호주|캐나다|NHTSA|IIHS/;

// 본인 이야기가 아니라 다른 곳의 글을 퍼온 글 ("[펌]", "(펌)", "퍼옴", "퍼왔습니다")
const REPOST_RE = /[\[(（【]\s*펌\s*[\])）】]|(^|[^가-힣])펌(글|$|[^가-힣])|퍼옴|퍼온|퍼왔|퍼 왔/;

function isRepost(text) {
  return REPOST_RE.test(String(text || ""));
}

function communityNewsLike(text) {
  return COMMUNITY_NEWS_RE.test(String(text || ""));
}

// 출석·출근·퇴근 도장(출석 체크) 글은 어떤 모드에서든 무조건 뺀다 (여기서 '도장'은 도색이 아님)
const ATTENDANCE_RE = /(출석|출근|퇴근|등교|하교|점심|아침|저녁)\s*도장|출석\s*체크|출첵|출석부/;

function isAttendancePost(text) {
  return ATTENDANCE_RE.test(String(text || ""));
}

// AI 없이 '보고 필요' 고르기: 신차 + 심각한 증상 점수, 단순 정보 공유·문의는 제외 → 행 번호 Set (최대 5개)
// 신차 이미지 유출 글 (액체 유출 '냉각수·오일 유출'과 구분: 이미지·사진·광고 촬영 등과 함께 쓰인 '유출')
const LEAK_RE = /(이미지|사진|실물|실내|외관|디자인|렌더링|카탈로그|광고)\s*(이|가|컷)?\s*유출|유출\s*(된|됐|되었|사진|이미지|샷|컷)|광고\s*촬영\s*(중|현장)/;
const SEVERE_RE = /시동\s?꺼짐|시동 불가|가속 불가|출력 제한|브레이크|제동|조향|화재|연기|과열|ICCU|고전압|배터리 (이상|불량)|연료\s?전지|누수|도어 열림|에어백|안전벨트|급발진|견인|결품|재발/;
// ---------------------------------------------------------------------------
// PPT 작성 이력 비교 (담당자 지정 2026-12-16: 보고 필요는 지금까지 PPT 로 안 쓴 새 이슈 위주)
// 같은 차종(기본 코드) + 요약 핵심 단어 2개 이상 겹치면 같은 이슈로 본다
// ---------------------------------------------------------------------------
const ISSUE_STOP = new Set("발생 불만 문의 관련 차량 증상 현상 문제 내용 경우 이후 이상 오류 불량 및 등 후 중 글 게재 공유 질문 호소 요청 확인 방법 원인 조치 지연 반복".split(" "));
const ISSUE_JOSA_RE = /(으로|에서|에게|까지|부터|이랑|하고|은|는|이|가|을|를|에|도|만|과|와|의|로)$/;
function issueTokens(s) {
  const out = new Set();
  for (let w of String(s || "").toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    if (w.length > 2) {
      const m = w.match(ISSUE_JOSA_RE);
      if (m && w.length - m[1].length >= 2) w = w.slice(0, -m[1].length);
    }
    if (w.length >= 2 && !ISSUE_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  }
  return [...out];
}
const carBase = (c) => String(c || "").trim().split(/\s+/)[0].toUpperCase();
// row(엑셀 행)와 같은 차종·같은 이슈로 PPT 에 쓴 횟수. hist: [{code, short, date}]
function pptIssueCount(row, hist) {
  if (!hist || !hist.length) return 0;
  const base = carBase(row.car);
  const q = issueTokens(`${row.summary || ""} ${row.title || ""}`);
  if (!q.length) return 0;
  let n = 0;
  for (const h of hist) {
    if (base && carBase(h.code) !== base) continue;
    const ht = h._t || (h._t = issueTokens(h.short));
    const hit = q.filter((a) => ht.some((b) => a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a))))).length;
    if (hit >= 2) n++;
  }
  return n;
}
// 이미 많이 다룬 이슈라도 꼭 고를 글: 불만 강도 높음·반응 큼·언론 제보·공론화 등 (담당자 지정 2026-12-16)
const PUBLICIZE_RE = /언론|기자|방송|뉴스\s*제보|제보\s*(했|하겠|할|예정|완료)|공론화|국민\s*청원|청원|소비자\s*(원|보호원)|리콜\s*센터|국토부|민원\s*(제기|넣|접수|넣었)|소송|변호사|집단\s*(행동|소송|민원)|불매|1인\s*시위|시위/;
function mustReportDespiteRepeat(r) {
  const text = `${r.summary || ""} ${r.title || ""} ${r.excerpt || ""}`;
  return !!(PUBLICIZE_RE.test(text) || r.harsh || r.views >= 1000 || r.ccount >= 20 || VERY_SEVERE_RE.test(text));
}

// 보고 필요 키워드 선정. opts: { max, hist } (1인용 4~7건, 전체 8~14건 — 담당자 지정 2026-12-16)
function keywordReportPick(rows, priorityCars, opts = {}) {
  const max = opts.max || 6;
  const hist = opts.hist || [];
  const pri = String(priorityCars || "").split(",").map((x) => x.trim()).filter(Boolean);
  const scored = rows
    .map((r, i) => {
      const text = `${r.summary} ${r.title || ""} ${r.excerpt || ""}`;
      if (/정보 공유|정보 문의|공유$|의견$/.test(r.summary)) return null;
      if (r.leak || LEAK_RE.test(text)) return null; // 신차 이미지 유출은 보고 필요 대상 아님 (담당자 지정 2026-11-03)
      if (/각종 경고등|운전자 보조|전방 (충돌|안전)|ADAS|경고등 일시|일시적 (점등|경고)/.test(r.summary)) return null;
      let score = (text.match(new RegExp(SEVERE_RE.source, "g")) || []).length * 2;
      if (r.harsh || /[시씨]발|ㅅㅂ|개같|좆|미친|빡치|열받|최악|쓰레기|사기/.test(text)) score += 2;
      if (r.views >= 1000 || r.ccount >= 20) score += 2;
      else if (r.views >= 300 || r.ccount >= 8) score += 1;
      if (pri.some((c) => r.car === c || r.car.startsWith(`${c} `))) score += 3;
      // 이미 PPT 로 여러 번 쓴 이슈는 뒤로 (단 강한 불만·큰 반응·언론 제보·공론화·매우 심각은 그대로)
      const rep = pptIssueCount(r, hist);
      if (rep && !mustReportDespiteRepeat(r)) score -= rep >= 2 ? 3 : 1;
      else if (!rep) score += 1; // 새 이슈 우선
      return score >= 4 ? { i, score } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  return new Set(scored.slice(0, max).map((x) => x.i));
}

// 코드표에서 코드별 출시(적용 시작) 연도: "LX2: … (1세대, 2018~2024)" → { LX2: 2018 }
function codeStartYears(text) {
  const out = {};
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^([^#:][^:]*):.*\((?:[^)]*?,\s*)?((?:19|20)\d{2})\s*~/);
    if (m) out[m[1].trim()] = +m[2];
  }
  return out;
}

// 2020년 이전 출시 세대에서도 보고에 넣을 매우 심각한 이슈
const VERY_SEVERE_RE = /화재|불이|불남|급발진|시동\s?꺼짐|시동이 꺼|사망|돌진|전소|폭발/;

// 게시판 이름 비교용: 이모지·기호·띄어쓰기를 뺀다 ("아이오닉5️⃣Q&A" → "아이오닉5q&a")
function boardNorm(t) {
  return String(t || "").replace(/[^가-힣A-Za-z0-9&]/g, "").toLowerCase();
}

// '게시판 지정' 글 → { ids: Set(번호), names: [이름], groups: [그룹 이름] }
function parseBoardSpec(text) {
  const spec = { ids: new Set(), names: [], groups: [] };
  for (const raw of String(text || "").split(/[,\n]/)) {
    const t = raw.trim();
    if (!t) continue;
    const url = t.match(/menus\/(\d+)|menuid=(\d+)/i);
    if (url) spec.ids.add(url[1] || url[2]);
    else if (/^\d+$/.test(t)) spec.ids.add(t);
    else if (/^그룹\s*[:：]/.test(t)) spec.groups.push(t.replace(/^그룹\s*[:：]\s*/, ""));
    else if (boardNorm(t)) spec.names.push(boardNorm(t));
  }
  return spec;
}

// 용어 통일 글 → 바꿀 단어 목록 [[원래, 바꿀]] (괄호로 조건을 붙인 줄은 AI 에게만 맡김), 긴 말부터
function parseTermReplacements(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^(.+?)\s*>\s*(.+)$/);
    if (!m || /[()]/.test(m[1])) continue;
    for (const from of m[1].split(/[,，]/).map((x) => x.trim()).filter(Boolean)) out.push([from, m[2].trim()]);
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

// 설정과 관계없이 항상 바로잡는 표기 (담당자 지적 2026-12-02: 수집 주요 내용에 '계기판'이 그대로 나옴)
function fixFixedTerms(s) {
  return String(s || "").replace(/계기판/g, "계기반");
}
function applyTerms(summary, pairs) {
  let s = String(summary || "");
  for (const [from, to] of pairs) {
    if (from.length < 2 || !s.includes(from) || to.includes(from)) continue; // 바꿀 말이 원래 말을 품으면 반복 확장 방지
    s = s.split(from).join(to);
  }
  return s;
}

// 글에서 연식 찾기 (키워드 모드용): "24년식", "2024년형", "23년형" → "24년식"
function findModelYear(text) {
  const m = String(text || "").match(/(?:^|[^\d])(20)?(\d{2})\s*년\s*(식|형)/);
  if (!m) return "";
  const yy = +m[2];
  return yy >= 0 && yy <= 40 ? `${String(yy).padStart(2, "0")}년식` : "";
}

// 같은 글인지 비교하기 위한 주소 열쇠 (카페 주소 형식이 달라도 같은 글이면 같은 열쇠)
function urlKey(url) {
  const u = String(url || "").trim();
  let m = u.match(/cafe\.naver\.com\/([A-Za-z0-9_\-]+)\/(\d+)/i);
  if (m) return `cafe:${m[1].toLowerCase()}/${m[2]}`;
  m = u.match(/bobaedream\.co\.kr\/view\?.*?code=([^&]+).*?No=(\d+)/i) || u.match(/bobaedream\.co\.kr\/view\?.*?No=(\d+).*?code=([^&]+)/i);
  if (m) return `bobae:${/^\d+$/.test(m[1]) ? `${m[2]}/${m[1]}` : `${m[1]}/${m[2]}`}`;
  m = u.match(/ppomppu\.co\.kr\/zboard\/view\.php\?.*?id=([^&]+).*?no=(\d+)/i);
  if (m) return `ppom:${m[1]}/${m[2]}`;
  m = u.match(/clien\.net\/service\/board\/([^/?#]+)\/(\d+)/i);
  if (m) return `clien:${m[1]}/${m[2]}`;
  return u.replace(/^https?:\/\/(www\.|m\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
}

function excluded(text) {
  const t = String(text || "");
  return EXCLUDE_KEYWORDS.some((w) => t.includes(w));
}

const BRAND_KEYWORDS = [
  "현대", "제네시스", "그랜저", "쏘나타", "소나타", "아반떼", "코나", "투싼", "싼타페", "산타페", "팰리세이드", "펠리세이드", "팰리",
  "스타리아", "쏠라티", "캐스퍼", "아이오닉", "넥쏘", "베뉴", "포터", "마이티", "G70", "G80", "G90", "GV60", "GV70", "GV80",
  "블루핸즈", "하이테크", "파란손", "멍든손", "현기", "흉기", "ST1", "그렌저", "싼페",
];

function keywordHits(text) {
  const t = String(text || "");
  const hits = [];
  for (const [cat, words] of Object.entries(ISSUE_KEYWORDS)) {
    for (const w of words) if (t.includes(w)) hits.push([cat, w]);
  }
  return hits;
}

function mentionsBrand(text) {
  const t = String(text || "");
  return BRAND_KEYWORDS.some((w) => t.includes(w));
}

// 키워드만으로 구분 정하기 (품질 > 결품 > 응대)
function keywordCategory(text) {
  const cats = new Set(keywordHits(text).map(([c]) => c));
  if (cats.has("품질")) return "품질";
  if (cats.has("결품")) return "결품";
  if (cats.has("응대")) return "응대";
  return "";
}

// 제목에 분명히 적힌 차종들 (서로 다른 기본 코드만, 가장 구체적인 이름 기준)
// 현대차·제네시스 외 브랜드·차명 (작성자 차종 확인용)
const OTHER_BRAND_RE = /기아|EV\s?[3-9]\b|니로|쏘렌토|스포티지|카니발|셀토스|모닝|K[3589]\b|테슬라|모델\s?[3YSX]\b|BYD|폴스타|벤츠|BMW|아우디|볼보|폭스바겐|토요타|렉서스|쉐보레|르노|KG|토레스/i;

// 글(제목·본문)에 현대차·제네시스 차명이나 타사 차명이 나오는지
function mentionsAnyCar(text, carCodes) {
  return titleCarCodes(text, carCodes).length > 0 || OTHER_BRAND_RE.test(String(text || ""));
}

// 카페에서 흔히 쓰는 줄임말을 정식 차명으로 ("아오5"·"아이오5"·"ioniq5" → 아이오닉5) (담당자 지적 2026-10-22)
function normalizeCarSlang(text) {
  return String(text || "")
    .replace(/(?<![가-힣])아(?:이)?오(?:닉)?\s?([569])(?!\d)/g, "아이오닉$1")
    .replace(/ioniq\s?([569])(?!\d)/gi, "아이오닉$1")
    // 자주 쓰는 줄임말 (담당자 재지적 2026-11-14: 작성자 글의 줄임말도 차명으로)
    .replace(/팰리(?!세이드)/g, "팰리세이드")
    .replace(/싼페|산타페/g, "싼타페");
}

function titleCarCodes(title, carCodes) {
  const raw = normalizeCarSlang(title);
  const t = raw.replace(/\s+/g, "");
  const found = new Map(); // 기본 코드 → 가장 긴 이름의 코드
  for (const { code, names } of carCodes) {
    // 단종 AE(1세대 아이오닉)는 그냥 '아이오닉'으로는 잡지 않음 (담당자 지적 2026-12-13 allfm01/2191308: 제목 "아이오닉 자동주차…" 때문에
    // 마지막 이중 확인에서 바르게 고친 CE PE 를 다시 AE 로 바꿈). '아이오닉 하이브리드'·'1세대 아이오닉' 등 분명할 때만
    if (isRetiredAe(code) && !aeAllowed(raw)) continue;
    // 고성능 N 코드(NE N, CN7 N 등)는 글에 "아이오닉5 N"·"아반떼N"처럼 차명 바로 뒤에 N 이 있을 때만 (담당자 재지적 2026-11-14: "아이오닉5" 글이 NE N 으로 잡힘)
    // 단 "아이오닉5 N라인 / N-line" 은 고성능 N 이 아니라 일반 모델(NE·NE PE) (담당자 지적 2026-11-26: cafeclip/1326653 N라인을 NE N 으로 씀)
    if (/ N$/.test(code) && !names.some((n) => {
      const nn = n.replace(/\s+/g, "").toUpperCase();
      const key = (/N$/.test(nn) ? nn : `${nn}N`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`${key}(?![-_]?(라인|LINE))`).test(t.toUpperCase());
    })) continue;
    for (const n of [code, ...names]) {
      const nn = n.replace(/\s+/g, "");
      if (nn.length < 3 && !/^[A-Z]{2,3}\d/.test(nn)) {
        // "아5"·"아6"·"아9" 같은 두 글자 줄임말: 앞뒤에 다른 글자가 붙지 않은 경우만 (예: "제 아5 차량")
        if (!/^[가-힣]\d$/.test(nn) || !new RegExp(`(?<![가-힣A-Za-z0-9])${nn}(?!\\d)`).test(raw)) continue;
      } else if (!t.toUpperCase().includes(nn.toUpperCase())) continue;
      const base = code.split(" ")[0];
      const prev = found.get(base);
      if (!prev || nn.length > prev.len) found.set(base, { code, len: nn.length, name: nn.toUpperCase() });
    }
  }
  // "스타리아EV" 처럼 더 긴 이름 안에 들어간 짧은 이름(스타리아)은 같은 기본 코드라 하나로 묶임
  // 다른 차의 더 긴 이름 안에 든 짧은 이름도 뺀다: "아이오닉6" 글에서 '아이오닉'(AE, 옛 아이오닉)이 함께 잡히지 않게
  // (담당자 지적 2026-11-12: cafeclip/1325184 — 작성자 글 제목에 '24년식 아이오닉6'가 있는데 AE 까지 잡혀 차종 "-")
  const vals = [...found.values()];
  return vals.filter((x) => !vals.some((y) => y !== x && y.name.length > x.name.length && y.name.includes(x.name))).map((x) => x.code);
}

// 코드표에서 별칭으로 차종 코드 찾기 (AI 없이 쓸 때)
function parseCarCodes(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const l = line.trim();
    if (!l || l.startsWith("#")) continue;
    const m = l.match(/^([^:]+):\s*(.*)$/);
    if (!m) continue;
    const names = m[2]
      .replace(/\([^)]*\)/g, "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    // 코드표 규칙: '계열', 'LWB 계열' 같은 말은 빼고 코드만 (예: RS4 LWB 계열 → RS4, QZ 계열 → QZ)
    out.push({ code: m[1].trim().replace(/\s*(LWB\s*)?계열$/, ""), names });
  }
  return out;
}

// 글에 나온 차종명 중 가장 긴(구체적인) 것을 고른다 (예: "아이오닉5" 가 "아이오닉" 보다 우선). 같은 이름이면 표에서 위(최신 세대)
// 단종된 1세대 아이오닉(AE·AE EV, 2016~2022)은 글에 분명히 그 차라고 나올 때만 (담당자 지적 2026-12-11: 아이오닉5 게시판·출고 3개월 글을 AE 로 씀, AE 이슈는 거의 안 다룸)
// (대소문자 구분: 영어 낱말 속 소문자 'ae' 를 AE 로 보지 않게 — 2026-12-12)
const AE_EXPLICIT_RE = /아이오닉\s*(하이브리드|플러그인|일렉트릭|HEV|PHEV|[Hh]ybrid)|구형\s*아이오닉|1세대\s*아이오닉|아이오닉\s*1세대|(^|[^A-Za-z])AE(\s*EV)?([^A-Za-z]|$)/;
function isRetiredAe(code) {
  return /^AE( EV)?$/.test(String(code || "").trim());
}
function aeAllowed(text) {
  return AE_EXPLICIT_RE.test(String(text || ""));
}
function guessCarCode(text, carCodes) {
  const raw = String(text || "");
  const t = raw.replace(/\s+/g, "");
  let best = "";
  let bestLen = 0;
  const variantOk = (code) => {
    if (isRetiredAe(code) && !aeAllowed(raw)) return false;
    if (/ (EV|FC|FCEV)$/.test(code)) return /EV|일렉트릭|전기|수소|FCEV/i.test(t);
    // 고성능 N 만 (N라인·N-line 은 일반 모델이라 N 아님, 담당자 지적 2026-11-26)
    if (/ N$/.test(code)) return /[^A-Za-z]N(?![A-Za-z])|고성능/.test(` ${t}`.replace(/N[-_]?(라인|line)/gi, ""));
    return true;
  };
  for (const { code, names } of carCodes) {
    if (!variantOk(code)) continue;
    if (/^[A-Z]{2,3}\d/.test(code) && t.includes(code.replace(/\s+/g, "")) && code.length + 100 > bestLen) {
      best = code;
      bestLen = code.length + 100; // 코드가 직접 적혀 있으면 가장 우선
    }
    for (const n of names) {
      const nn = n.replace(/\s+/g, "");
      if (nn.length > bestLen && t.includes(nn)) {
        best = code;
        bestLen = nn.length;
      }
    }
  }
  return best;
}

function htmlToText(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  return (doc.body.textContent || "").replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();
}


// ---------------------------------------------------------------------------
// 출고 전 신차 (담당자 요청 2027-01-02): 코드표에서 '출시·출고 전'·'출시 예정'으로 적힌 코드 → [{ code, names, prev }]
// prev: 같은 차의 이전 코드 (MX5 PE → MX5, RS4 PE → RS4). 출고가 시작되면 markDeliveryStart 로 코드표 줄을 고친다
// ---------------------------------------------------------------------------
function pendingNewCars(carCodes) {
  const out = [];
  const codes = new Set(parseCarCodes(carCodes).map((c) => c.code));
  for (const line of String(carCodes || "").split("\n")) {
    const m = line.trim().match(/^([^:#]+):\s*(.*)$/);
    if (!m || !/출시\s*[·/]?\s*출고\s*전|출고\s*전|출시\s*예정/.test(m[2]) || /출고\s*시작/.test(m[2])) continue;
    const code = m[1].trim();
    const base = code.replace(/\s+PE$/, "");
    out.push({ code, names: m[2].replace(/\([^)]*\)/g, "").split(",").map((x) => x.trim()).filter(Boolean), prev: base !== code && codes.has(base) ? base : "" });
  }
  return out;
}
function markDeliveryStart(carCodes, code, date) {
  const re = new RegExp(`^(${code.replace(/\s+/g, "\\s+")}:.*)$`, "m");
  return String(carCodes).replace(re, (line) => {
    const l = line.replace(/,?\s*(출시\s*[·/]?\s*출고\s*전|출고\s*전|출시\s*예정)/, `, ${date} 출고 시작, 집중 모니터링 신차`);
    return l === line ? line.replace(/\)\s*$/, `, ${date} 출고 시작, 집중 모니터링 신차)`) : l;
  });
}
