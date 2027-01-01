// 알림: 알림 그룹 키워드가 걸린 새 글 → 제목 유사도 80% 이상이면 대표 1건만 → 알림 켠 담당자 모두에게 카카오톡
import { db, getState, setState } from "./db.js";
import { CHANNELS, DEFAULT_SETTINGS } from "./defaults.js";
import { parseRules, matchRules, norm } from "./keywords.js";
import { kakaoSend, kakaoSendCard } from "./kakao.js";
import { findSimilar } from "./similarity.js";
import { kstParts } from "./util.js";
import { modelsIn, sourceModel, HMG_ANY, textModel } from "./classify.js";
import { leakText } from "./leak.js";
import { revealNews, REVEAL_LABEL } from "./revealed.js";
import { PLACE_NAMES, SIDO } from "./region.js";

// 사이트 주소는 여기 하나로 고정(관리자가 어느 주소로 접속해 저장했는지와 상관없이)
export const SITE_URL = "https://im.linesquare.kr";
// 카톡 '게시물 보기': 우리 사이트 /go?id=글ID → 서버가 저장된 원문 주소로 바로 이동 (아무 주소로나 넘기지 않음)
export const goLink = (site, url, id) => (id ? `${site}/go?id=${encodeURIComponent(id)}` : `${site}/go.html?u=${encodeURIComponent(url)}`);

// 작성 일시 '2026/11/29 13:19' (한국 시각) — 작성 시각을 모르면 수집 시각
export function alertWhen(p) {
  const toD = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
  const d = toD(p.postedAt) || toD(p.time) || toD(p.collectedAt);
  if (!d || isNaN(d)) return "";
  const k = new Date(d.getTime() + 9 * 3600e3).toISOString();
  return `${k.slice(0, 10).replace(/-/g, "/")} ${k.slice(11, 16)}`;
}

// 사고 종류 아이콘 (제목 앞): 급발진 🚙💨💨 · 돌진 💥🚘 · 역주행 ⛔🚗 · 화재 🔥
export function issueEmoji(p) {
  // 알림 AI가 '사고 아님'으로 본 꼭 받을 글(관심 채널 영상 등) · 최종 검수에서 카드 종류가 틀렸다고 본 글: 사고 카드 대신 일반 카드로
  if (p._notAcc || p._plain) return "";
  const g = p.kwGroups || [];
  const t = `${p.title || ""} ${(p.kw || []).join(" ")}`;
  if (g.includes("acc_sudden") || /급발진/.test(t)) return "🚙💨💨";
  // 역주행은 따로 (돌진 카드와 섞이면 헷갈림) — 제목에 역주행이 있거나, 걸린 말이 역주행이고 제목에 돌진이 없을 때
  if ((g.includes("acc_crash") || /돌진|역주행/.test(t)) && (/역주행/.test(p.title || "") || (/역주행/.test(t) && !/돌진/.test(p.title || "")))) return "⛔🚗";
  if (g.includes("acc_crash") || /돌진/.test(t)) return "💥🚘";
  if (g.includes("acc_stall")) return "🛑🚗";
  if (g.includes("accident") || ((g.includes("yt_accident") || g.includes("quality")) && /화재|불이|불길|불타|불났|전소/.test(t))) return "🔥";
  return "";
}

// 카드 맨 위 작은 채널 아이콘 (사이트에서 쓰는 아이콘과 같게: 보배·클리앙·뽐뿌는 사이트 파비콘)
const FAVICON = (d) => `https://www.google.com/s2/favicons?domain=${d}&sz=128`;
export function channelIcon(ch, site = SITE_URL) {
  // 뽐뿌는 구글 아이콘 서비스 그림을 카카오가 못 불러와 우리 사이트에 같은 모양 그림을 둠
  const own = { youtube: "ch-youtube", cafe: "ch-cafe", news: "ch-news", blog: "ch-blog", instagram: "ch-instagram", ppomppu: "ch-ppomppu" };
  if (own[ch]) return `${site}/img/${own[ch]}.png`;
  return FAVICON({ bobae: "bobaedream.co.kr", clien: "clien.net", ppomppu: "ppomppu.co.kr" }[ch] || "im.linesquare.kr");
}

// 페달 오인 조작: '가속페달을 브레이크로 착각' · '페달 오조작' · 요약이 잘려 '가속페달을 브레이크로…'에서 끝난 경우 · 제목의 "가속페달 밟아"(운전자 진술)
const PEDAL_MISOP = /(가속\s*페달|엑셀|액셀|악셀|브레이크|페달)[^.。\n]{0,15}(착각|오인|혼동|헷갈|잘못\s*밟)|페달\s*(오조작|오인|조작\s*실수|실수)|(착각|혼동)[^.。\n]{0,6}(가속\s*페달|엑셀|액셀|브레이크)|(가속\s*페달|엑셀|액셀|악셀)[을를]\s*브레이크로|브레이크[를을]?\s*(가속\s*페달|엑셀|액셀)로|["“'‘]\s*(가속\s*페달|엑셀|액셀)\s*밟/;
const crashText = (p) => `${p.title || ""} ${p.desc || ""} ${p._body || ""} ${(p.kw || []).join(" ")}`;
// 원인 규칙(예비)용 글: 기사 본문을 읽었으면 제목 + 본문 중 차·사고 문장만 (검색 요약(desc)·본문 옆 다른 기사 문장이 섞여 '라이터 폭발'처럼 없는 원인이 붙던 문제)
const VEH_SENT = /차|버스|트럭|택시|SUV|운전|주행|운행|충돌|추돌|바퀴|타이어|엔진|보닛|배터리|적재함/;
const causeText = (p) => p._body ? `${p.title || ""}. ${String(p._body).split(/(?<=다\.)\s+|\n+/).filter((x) => VEH_SENT.test(x)).join(" ")}` : crashText(p);
// 같은 사고 기사 묶기: 제목에서 흔한 말을 뺀 두 글자 이상 낱말이 2개 이상 겹치면 같은 사고로 봄 (예: 광명 · 대기실)
const CRASH_COMMON = new Set(["돌진", "사고", "차량", "경상", "부상", "중상", "사망", "운전자", "몰던", "운전", "들이받", "발생", "경찰", "70대", "60대", "80대", "50대", "4명", "3명", "2명", "1명", "5명", "급발진", "주장", "식당", "음식점", "SUV", "승용차", "택시", "트럭",
  // 사고 종류·차 종류·도로 종류처럼 흔한 말 — '화물차'·'화재'만 겹쳐도 다른 사고를 같은 사고로 묶어 사망·원인을 잘못 빌려 오던 문제
  "화재", "불나", "불이", "불길", "전소", "반소", "화물차", "버스", "전기차", "승합차", "고속도로", "도로", "국도", "숨져", "숨진", "숨지", "사상자", "인명피해", "진화", "소방", "소방당국", "주행", "운행", "대형", "차량화재", "추돌", "충돌", "역주행", "시동꺼짐", "부상자", "현장", "오전", "오후", "새벽",
  // 지역 큰 단위·피해 없음·검거 같은 기사 상투어 — '경기 ○○서 … 다친 사람 없어'끼리 다른 화재를 같은 사고로 묶어 알림이 빠지던 문제
  "서울", "경기", "경북", "경남", "전북", "전남", "충북", "충남", "강원", "제주", "다친", "다쳐", "사람", "없어", "없다", "없었", "없음", "인명", "피해",
  "주차장", "지하주차장", "아파트", "휴게소", "달리던", "만에", "입건", "검거", "체포", "붙잡혀", "혐의", "음주", "만취", "음주운전", "도주", "달아나", "달아난",
  "속보", "단독", "종합", "도심", "한복판", "인도", "보행자", "들이받고", "들이받아", "들이받은", "앵커리포트", "초기", "불길", "피해없어"]);
const crashWords = (t) => new Set((String(t).match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((w) => w.replace(/(에서|으로|로|에|서|의|가|이|을|를|은|는)$/, "")).filter((w) => w.length >= 2 && !CRASH_COMMON.has(w) && !/^\d+(톤|대|명|시|분|일|km|m)?$/.test(w)));
// '대기실'과 '외부대기실'처럼 한쪽이 다른 쪽을 품어도 같은 낱말로 셈
const sameCrash = (a, b) => { let n = 0; for (const w of a) if ([...b].some((x) => x.includes(w) || w.includes(x)) && ++n >= 2) return true; return false; };
// 사건사고 모음 제목('[오늘(12일)의 사건·사고] 부천서 대형트럭에 치여 80대 사망.. 공주 국도 역주행 차량…')에서 알림 종류 사건 부분만
const KIND_RE = { fire: /화재|불(?:길|이|타|났)|전소|폭발/, wrong: /역주행/, crash: /돌진|충돌|추돌|들이받|덮쳐/, sudden: /급발진/, stall: /시동\s*꺼|동력\s*상실/ };
export const kindSeg = (title, kind) => {
  const t = String(title || "").replace(/^\s*\[[^\]]*\]\s*/, "");
  const segs = t.split(/\s*(?:\.{2,}|…|·{2,}|\s\/\s|;|\s\|\s)\s*/).map((s) => s.trim()).filter((s) => s.length >= 6);
  if (segs.length < 2 || !KIND_RE[kind]) return String(title || "");
  return segs.find((s) => KIND_RE[kind].test(s)) || String(title || "");
};
// 같은 사고 판정 ②: 제목의 지역·사고 장소가 80% 이상 겹치면 같은 이슈 (사용자 요청 — 대표 기사 1건만 카톡)
//  예: '화성서 주행 중이던 승용차에 불' · '화성동탄 도로서 차량에 불' · '동탄 도로 달리던 승용차서 불' → 모두 같은 화재
//  지역: 시·군·구·동네 이름(region.js) + '○○읍·○○면·○○동·○○구·○○군' · 장소: 고속도로·IC·터널·사거리·아파트·주차장·휴게소 등
//  겹침 = 짧은 쪽 장소 중 긴 쪽에도 있는 비율 · '서울'·'경기' 같은 시·도만 겹치는 건 같은 사고로 보지 않음
const PLACE_SKIP = new Set(["예산", "의성", "원주", "동작", "구미", "진주", "양주", "여주", "사하", "정선", "대덕", "신안", "영동"]);
const PLACE_NOUN = /(고속도로|국도|IC|JC|나들목|분기점|터널|교차로|사거리|삼거리|대교|휴게소|톨게이트|요금소|아파트|주차장|주유소|충전소|캠핑장|초등학교|중학교|고등학교|학교|병원|시장|역|터미널)$/;
const ADMIN_SFX = /^[가-힣]{2,6}(읍|면|군|구|동|시)$/;
const NOT_ADMIN = /(작동|출동|이동|행동|활동|운동|소동|파동|난동|폭동|진동|연동|변동|발동|가동|구동|시동|자동|노동|감동|공동|충동|당시|즉시|동시|표시|무시|지시|감시|게시|개시|연구|요구|출구|입구|도구|가구|친구|추구|방면|전면|측면|정면|후면|일면|내면|이면|화면|국면|장면)$/;
const SIDO_SET = new Set(Object.keys(SIDO));
const isSido = (w) => SIDO_SET.has(w.replace(/(특별시|광역시|특별자치시|특별자치도|시|도)$/, "")) || /^(충청|전라|경상)(남|북)도$/.test(w);
export function crashPlaces(title) {
  const out = new Set();
  const t = String(title || "").replace(/^\s*\[[^\]]*\]\s*/, "");
  for (let w of t.match(/[가-힣A-Za-z0-9]{2,}/g) || []) {
    w = w.replace(/(에서|으로|로|에|서|의|가|이|을|를|은|는|선|쪽)$/, "");
    if (w.length < 2) continue;
    // 낱말 안 지역 이름은 앞에서부터 겹치지 않게 ('화성동탄' → 화성·동탄 · 가운데 '성동'은 아님)
    const hits = [];
    for (const n of PLACE_NAMES) { if (PLACE_SKIP.has(n)) continue; let i = w.indexOf(n); while (i >= 0) { hits.push([i, n]); i = w.indexOf(n, i + 1); } }
    hits.sort((a, b) => a[0] - b[0] || b[1].length - a[1].length);
    let end = 0;
    for (const [i, n] of hits) if (i >= end) { out.add(n); end = i + n.length; }
    // '○○면'은 '불나면·늘리려면' 같은 말끝과 헷갈려 앞 글자로 거름
    if (w.length >= 3 && ADMIN_SFX.test(w) && !NOT_ADMIN.test(w) && !/[나려으하되보이라다가오지기거서니우르]면$/.test(w)) out.add(w);
    // 장소 낱말은 이름이 붙은 것만 ('중앙고속도로'·'나루고교사거리' O · 그냥 '고속도로'·'아파트' X — 너무 흔해 다른 사고까지 묶임)
    const pn = w.replace(/^(지하|인근)/, "");
    const m = pn.match(PLACE_NOUN);
    if (m && pn.length >= m[1].length + 2) out.add(pn);
  }
  return out;
}
const inSet = (w, set) => [...set].some((x) => x.includes(w) || w.includes(x));
// true: 같은 곳 · false: 다른 곳이거나 판단 못 함
export function samePlace(a, b) {
  const fine = (s) => { const f = [...s].filter((w) => !isSido(w)); return f.length ? f : null; };
  const A = fine(a), B = fine(b);
  if (!A || !B) return false;
  const [small, big] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)];
  const hit = small.filter((w) => inSet(w, big)).length;
  return hit >= 1 && hit / small.length >= 0.8;
}
// extra: 대표 기사로 묶인 다른 기사들의 장소 (화성 → 화성동탄 → 동탄 처럼 이어지는 기사도 같은 이슈로)
const sameIssue = (t1, t2, extra) => sameCrash(crashWords(t1), crashWords(t2)) || samePlace(crashPlaces(t1), new Set([...crashPlaces(t2), ...(extra || [])]));
// 묶인 기사의 장소를 대표 기사 기록에 보탬 (최대 12개)
const addPl = (rep, t) => { rep.pl = [...new Set([...(rep.pl || []), ...crashPlaces(t)])].slice(0, 12); };
export const _crashTest = (t1, t2) => sameIssue(t1, t2);
// 테스트용: 기사들을 차례로 넣어 대표 기사만 남김 (알림과 같은 방식)
export const _crashPick = (titles) => { const reps = []; for (const t of titles) { const r = reps.find((x) => sameIssue(t, x.t, x.pl)); if (r) addPl(r, t); else reps.push({ t }); } return reps.map((x) => x.t); };
// 겹치는 낱말 수 — 차종을 빌릴 때는 더 깐깐하게 봄
const crashOverlap = (a, b) => { let n = 0; for (const w of a) if ([...b].some((x) => x.includes(w) || w.includes(x))) n++; return n; };
// 같은 사고 기사들에서 차종 빌리기: 두 곳 이상이 같은 차종을 적었거나, 한 곳이라도 낱말 3개 이상 겹칠 때만.
// 기사들끼리 차종이 갈리거나, 같은 사고 기사가 많은데 차종을 적은 곳이 소수면 빌리지 않음(억지 추정 금지)
export const _borrowModel = (mine, list) => {
  const hit = list.filter((x) => sameCrash(mine, new Set(x.w)));
  const withM = hit.filter((x) => x.m);
  const ms = [...new Set(withM.map((x) => x.m))];
  if (ms.length !== 1) return null;
  if (hit.length >= 5 && withM.length * 3 < hit.length) return null;
  if (withM.length >= 2 || withM.some((x) => crashOverlap(mine, new Set(x.w)) >= 3)) return ms[0];
  return null;
};
// 사고 원인 요약 (카톡 알림 차종 줄 옆) — 글 제목·요약에서 원인이 드러날 때만 · 부정('음주는 아닌', '음주 감지 안 돼')은 뺌
// 부정 판단 (AI를 못 쓸 때 예비): 같은 문장 안 50자까지 '아니·않·음성·확인되지' 등 · '없·여부'는 흔해서('다친 사람은 없었다') 10자 안만
const NEG = (w) => new RegExp(`${w}[^.。\n]{0,10}(없|여부)|${w}[^.。\n]{0,50}(아니|아냐|아님|아닌|않(?!고)|안\\s*돼|무관|음성|감지되지|확인되지|없었던\\s*것으로)`);
const DRUNK = /음주|만취|술에\s*취|혈중\s*알코올|면허\s*(취소|정지)\s*수치|숙취\s*운전/;
const DRUG = /마약|약물|투약|필로폰|대마|졸피뎀|프로포폴|환각/;
const has = (t, re, neg) => re.test(t) && !NEG(neg).test(t);
// 한 문장(줄)에 '·'·'…'·'..' 나눔표가 3개 이상이면 사건사고 모음으로 보고 조각으로 나눔 · 아니면 그대로
export function roundupSegs(t) {
  return String(t || "").split(/\n+|(?<=다)\.\s+/).flatMap((x) => ((x.match(/[·…]|\.{2,}/g) || []).length >= 3 ? x.split(/[·…]|\.{2,}/) : [x]));
}
export function causeTags(t, kind) {
  const out = [];
  const wrong = /역주행/.test(t);
  const drunk = has(t, DRUNK, "(음주|만취)"), drug = has(t, DRUG, "(마약|약물)");
  const fire = kind === "fire";
  if (fire) {
    // 사건사고 모음 제목('…심정지·화성 107가구 단수·고양 차량 전복…성남 교통사고·수원 차량화재 출동')은 '·'·'…'마다 다른 사건
    //  → 한 문장에 나눔표가 3개 넘으면 조각마다 따로 봄 (다른 사건의 '전복'과 '차량화재'가 이어져 '충돌 후 화재'로 나가던 문제)
    const CR = /(충돌|추돌|들이받|전복|부딪|사고)[^.。\n]{0,20}(화재|불이|불길|불타|불나|전소|폭발)|(화재|불)[^.。\n]{0,6}(충돌|추돌)\s*후/;
    const crash = roundupSegs(t).some((x) => CR.test(x));
    if (/(셀프|스스로|자신의|자기|본인)[^.。\n]{0,12}(방화|불\s*(을|질)|불을\s*질)|차에\s*불을\s*지른|(방화|불을\s*지른)[^.。\n]{0,10}(차주|운전자|본인)/.test(t) || (/방화/.test(t) && /차주|자신의|본인/.test(t))) out.push("셀프 방화");
    else if (/방화|불을\s*지른|불\s*질러/.test(t)) out.push("방화");
    if (drunk && crash) out.push("음주 사고 후 화재");
    else if (crash) out.push("충돌 후 화재");
    if (/적재함|짐칸|화물칸/.test(t)) out.push("적재함 화재");
    if (/엔진\s*룸|엔진룸|보닛|본넷|엔진\s*(쪽|부분|부위)에서/.test(t)) out.push("엔진룸 화재");
    // 차 안 물건 폭발·발화 (부탄가스 · 라이터 · 보조배터리) — 보조배터리는 차 배터리 화재와 구분
    if (/부탄\s*가스|휴대용\s*가스|가스\s*(통|캔)/.test(t)) out.push("부탄가스 폭발");
    if (/라이터[^.。\n]{0,15}(폭발|터지|터져|불|발화)/.test(t)) out.push("라이터 폭발");
    const powerBank = /보조\s*배터리/.test(t);
    if (powerBank) out.push("보조배터리 발화");
    if (/(?<!보조\s*)배터리|열\s*폭주|전기차\s*화재/.test(t)) out.push("배터리 화재");
    if (/충전\s*(중|하던|하다)|충전기|충전소/.test(t)) out.push("충전 중 화재");
    if (/브레이크[^.。\n]{0,8}(과열|열)|라이닝|드럼\s*과열/.test(t)) out.push("브레이크 과열");
    // "트럭 타이어에 불이 난 것으로 파악" · "타이어에서 불이 시작" · "타이어 화재"
    if (/타이어\s*(에서|에|쪽|부근|부분|부위)?[^.。\n]{0,4}(불이|불길|불꽃|불\s*(나|붙)|화재|발화|연기)/.test(t)) out.push("타이어 발화 시작");
    // "왼쪽 앞바퀴에서 연기와 불꽃이 발생" → 앞바퀴 연기·불꽃 (조사 중이어도 불이 시작된 곳이 적혀 있으면)
    const wheel = t.match(/((?:왼쪽|오른쪽|좌측|우측)?\s*(?:앞|뒷|뒤)?\s*바퀴)\s*(?:에서|쪽에서|부근에서|부분에서)?[^.。\n]{0,6}(연기|불꽃|불길|불이|화재|발화)/);
    if (wheel && !/타이어/.test(t)) out.push(`${wheel[1].replace(/\s+/g, " ").replace(/(왼쪽|오른쪽|좌측|우측) /, "$1 ").trim()} ${/불꽃/.test(wheel[0]) && /연기/.test(t) ? "연기·불꽃" : wheel[2] === "연기" ? "연기" : "발화"}`);
    if (/타이어[^.。\n]{0,8}(과열|마찰|펑크)/.test(t)) out.push("타이어 과열");
    // "차량 운행 중 과열로 불이 난 것으로 추정" — 타이어·브레이크 과열은 위에서 따로
    else if (!/브레이크[^.。\n]{0,8}(과열|열)/.test(t) && /과열[^.。\n]{0,12}(불|화재|발화)|(불|화재)[^.。\n]{0,15}과열/.test(t)) out.push(/(운행|주행)\s*(중|하던|하다)/.test(t) ? "운행 중 과열" : "과열");
  } else {
    if (PEDAL_MISOP.test(t)) out.push("페달 오인 조작");
    if (drunk) out.push(wrong ? "음주 역주행" : "음주 사고");
    if (drug) out.push(wrong ? "약물 역주행" : "약물 사고");
    if (/졸음\s*운전|졸다가|깜빡\s*졸/.test(t)) out.push("졸음운전");
    if (/무면허/.test(t)) out.push("무면허 운전");
    if (/뺑소니|도주/.test(t)) out.push("뺑소니");
    if (/보복\s*운전/.test(t)) out.push("보복운전");
    if (/치매|운전\s*미숙|조작\s*미숙/.test(t)) out.push("운전 미숙");
    if (/(심정지|의식\s*(을\s*)?잃|지병|발작|쓰러)/.test(t)) out.push("운전자 건강 이상");
    if (wrong && !drunk && !drug && /고령|치매|70대|80대|90대/.test(t)) out.push("고령 운전자 역주행");
  }
  return [...new Set(out)];
}
const KIND = { "🚙💨💨": "sudden", "💥🚘": "crash", "⛔🚗": "wrong", "🔥": "fire", "🛑🚗": "stall" };
const KIND_LABEL = { sudden: "급발진 주장 사고", crash: "돌진 사고", wrong: "역주행 사고", fire: "차량 화재", stall: "주행 중 시동꺼짐" };
// 신차 유출 의심 글 (자동차 커뮤니티·동호회): 성향·'사고만' 거르기와 관계없이 바로 카톡
//  '유출·스파이샷·위장막·테스트카'는 그대로 · '공개·포착·실물·사진' 같은 말은 '신형·풀체인지·페이스리프트' 같은 신차 말과 함께일 때만
//  인스타그램은 글 제목이 따로 없어 본문(캡션)까지 보고 · 현대차·제네시스 언급이 있을 때만 · 유출 감시 계정 글은 꼭 받을 글로 따로 처리
// 공장·작업장 안전사고(산재) 글: '산재 사고 발생' 띠 (예: 울산공장 협착 사고)
export const isWorkSafety = (p) => !p._plain && (p.kwGroups || []).includes("work_safety");
// 노사 갈등 글(노조·파업·쟁의): '노사 갈등' 띠
export const isLabor = (p) => !p._plain && (p.kwGroups || []).includes("labor");
// 리콜·무상수리·시정조치 글: 제목에 그 말이 있고 현대차·제네시스 이야기일 때 (타사 리콜은 아님) — 카드 그림만 '리콜·무상수리'로
const RECALL = /리콜|무상\s*수리|시정\s*조치/;
export const isRecall = (p) => !p._plain && RECALL.test(p.title || "") && (HMG_ANY.test(p.title || "") || ((p.targets || []).length > 0 && !OTHER_CAR.test(p.title || "")));
// 다른 브랜드·차종 (현대차·제네시스 외) — i30 같은 현대 두 자리 i 모델은 안 걸리게 i3~i9 한 자리만
const OTHER_CAR = /bmw|비엠|벤츠|benz|메르세데스|마이바흐|아우디|audi|테슬라|tesla|볼보|volvo|포르쉐|porsche|폭스바겐|렉서스|lexus|토요타|도요타|toyota|혼다|honda|기아|kia|쉐보레|chevrolet|르노|renault|kgm|쌍용|랜드로버|레인지로버|재규어|링컨|캐딜락|포드|지프|미니\s*쿠퍼|byd|폴스타|(?<![a-z0-9])(i[3-9]|ix[1-3]?|x[1-7]|m[2-8]|q[3-8]|e-?tron|eqs|eqe|ev[3-9]|k[3589])(?![0-9])|[1-8]\s*시리즈|[escg]\s*클래스|모델\s*[3syx](?![a-z0-9])|쏘렌토|스포티지|카니발|셀토스|니로|(?<![가-힣])리오|스팅어|모하비|봉고|(?<![가-힣])모닝(?![가-힣])|(?<![가-힣])레이(?![가-힣])|(?<![a-z0-9])pv[1-9](?![0-9])|타스만|토레스|트랙스|그랑\s*콜레오스|아르카나/i;
// 언론 신차 첫 공개 기사 (디자인·가격 공개) — 차종·종류마다 첫 기사 1건만 카톡
export const revealOf = (p) => (p.channel === "news" && !p._plain && !p.manualGarbage ? revealNews(p.title) : null);
export const isLeak = (p) => {
  if (p._plain) return false;
  const t = p.channel === "instagram" ? `${p.title || ""} ${p.desc || ""}` : String(p.title || "");
  if (!["bobae", "clien", "ppomppu", "cafe", "instagram"].includes(p.channel)) return false;
  if (p.channel === "instagram" && !HMG_ANY.test(t)) return false;
  // 다른 브랜드 차 이야기(예: 'I7 페리 실물영접' = BMW i7)는 현대차·제네시스 말이 없으면 유출 아님
  //  해시태그(#현대자동차 등)는 아무 글에나 붙어서 현대차 말로 안 셈 (예: 'K3(리오) 페이스리프트 양산형 실물 포착 #현대자동차' = 기아)
  const body = t.replace(/#[^\s#]+/g, " ");
  if (OTHER_CAR.test(body) && !HMG_ANY.test(body)) return false;
  return leakText(t);
};
// 날짜 아래 덧붙이는 줄: [차종 : 쏘나타] · [원인 : 음주 사고] — 돌진·급발진은 급발진 주장 여부도, 화재는 원인이 보일 때만
const GENERIC_CAR = /^(차량|차|자동차|승용차|화물차|트럭|버스|SUV|승합차|전기차|택시|\d+\s*대)$/;
function aiCarText(p) {
  const c = String(p._aiCar || "").replace(/(?:19|20)(\d{2})\s*년\s*식/, "$1년식").replace(/\s+/g, " ").trim();
  if (!c || GENERIC_CAR.test(c)) return "";
  // 기사 글자에 실제 나오는 말인지 (연식 표기 뺀 낱말 중 하나라도)
  const t = crashText(p).replace(/\s+/g, "");
  const ws = c.replace(/\d{2}년식/, "").split(/\s+/).filter((w) => w.length >= 2 && !GENERIC_CAR.test(w));
  return ws.length && ws.some((w) => t.includes(w)) ? c.slice(0, 26) : "";
}
const SENT_KO = { neg: "부정", abuse: "단순비난", neu: "중립", pos: "긍정" };
const SENT_EM = { neg: "😡", abuse: "🤬", neu: "😐", pos: "😊" };
// 동호회·자동차 커뮤니티 카톡(사고 글 아닐 때): 차종 옆 원인 자리에 성향 → [🛞 : 차종] · [😡 : 부정]
const SENT_CH = ["cafe", "bobae", "clien", "ppomppu"];
// 현대차 전반·회사·브랜드를 가리키는 말 (제목에서 먼저 나온 것 · 없으면 요약)
const BRAND_RE = /흉기차|현기차|현대자동차그룹|현대차그룹|현대자동차|현대차|현대모비스|현대글로비스|제네시스|정의선|블루핸즈|현기|현차|hyundai|genesis/gi;
export function brandWord(p) {
  for (const t of [p.title || "", p.desc || ""]) {
    const m = String(t).match(BRAND_RE);
    if (m) return m[0].replace(/^hyundai$/i, "Hyundai").replace(/^genesis$/i, "Genesis");
  }
  return "";
}
// 차종을 모를 때 차 종류만이라도: 제목 → 본문(차 문장) → AI가 읽은 차량 표기 → 사진으로 본 차체 순
//  '마을버스'·'시내버스'처럼 구체적인 말은 그대로 · 버스·SUV·트럭 등은 '미상(버스)' · 아무것도 없으면 '미상'
const VEH_TYPES = [
  [/(마을|시내|광역|고속|관광|통학|전세|시외|어린이\s*통학|셔틀)\s*버스/, (m) => m[0].replace(/\s+/g, "")],
  [/버스/, () => "미상(버스)"],
  [/SUV/i, () => "미상(SUV)"],
  [/캠핑카/, () => "캠핑카"],
  // 톤수 + 차 종류는 기사에 적힌 말 그대로: '25t 화물차' · '1톤 트럭' · '4.5톤 탑차'
  [/(?<![\d.])(\d{1,3}(?:\.\d+)?\s*(?:톤|t))\s*(화물차|트럭|탑차|덤프\s*트럭|덤프|트레일러|탱크로리)/i, (m) => `미상(${m[1].replace(/\s+/g, "")} ${m[2].replace(/\s+/g, "")})`],
  [/화물차|트럭|탑차|덤프|트레일러|탱크로리|레미콘/, () => "미상(트럭)"],
  [/택시/, () => "미상(택시)"],
  [/승합차|봉고|스타렉스|미니밴/, () => "미상(승합차)"],
  [/전기\s*차/, () => "미상(전기차)"],
  [/승용차|세단/, () => "미상(승용차)"],
];
const BODY_KO = { "세단": "승용차", "SUV": "SUV", "해치백": "승용차", "MPV": "승합차", "트럭": "트럭", "버스": "버스" };
export function vehType(p) {
  const body = p._body ? String(p._body).split(/(?<=다\.)\s+|\n+/).filter((x) => VEH_SENT.test(x)).join(" ") : "";
  const texts = [p.title || "", body || p.desc || "", p._aiCar || ""];
  // '마을버스'·'22.5톤 화물차'처럼 구체적인 말은 어디에 있든 먼저 (제목엔 '화물차'만, 본문에 '22.5톤 화물차')
  for (const k of [0, VEH_TYPES.findIndex(([re]) => /톤/.test(re.source))]) for (const t of texts) { const m = String(t).match(VEH_TYPES[k][0]); if (m) return VEH_TYPES[k][1](m); }
  for (const t of texts) for (const [re, f] of VEH_TYPES.slice(1)) { const m = String(t).match(re); if (m) return f(m); }
  if (BODY_KO[p._aiBody]) return `미상(${BODY_KO[p._aiBody]})`;
  return "미상";
}
// AI 원인 말이 기사에 없는 구체적 물건·행위(라이터·부탄가스·음주 등)를 지어내면 그 부분은 버림
const CAUSE_FACTS = [/라이터/, /부탄/, /보조\s*배터리/, /방화/, /음주/, /약물|마약/, /졸음/, /충전/, /무면허/, /뺑소니/, /타이어/, /바퀴/, /브레이크/, /엔진/];
export function aiCauseOk(cause, text) {
  const c = String(cause || "");
  const t = String(text || "");
  return !CAUSE_FACTS.some((re) => re.test(c) && !re.test(t));
}
export function infoLines(p, maxModels = 3) {
  // 사건사고 모음 기사: 제목·요약·본문의 차종은 다른 사건 것일 수 있어 AI가 읽은 그 사건 차량 · 같은 사고 다른 기사 차종 · 사진 추정만
  const multi = !!p._multi;
  let ms = multi ? [] : modelsIn(p, maxModels);
  // 글에 차종이 없어도 차종이 분명한 동호회(카페 이름에 차종 하나)면 그 차종 (예: 그랜저리더스클럽 → 그랜저)
  if (!multi && !ms.length && p.channel === "cafe") { const m = sourceModel(p, true); if (m) ms = [m]; }
  // 글·동호회 이름으로 못 찾으면 알림 AI가 기사 사진(휠·전조등·후미등·실루엣)으로 본 차종
  // 본문에 현대차·제네시스 차종 이름이 나오면 (제목·요약엔 없어도)
  if (!multi && !ms.length && p._body && /현대|제네시스|hyundai|genesis/i.test(p._body)) { const m = sourceModel({ source: p._body, title: "" }, true); if (m) ms = [m]; } // 차종이 하나만 나올 때만
  // 자동차 커뮤니티·동호회 글: 제목·본문에 현대차 차종 이름이 그대로 적혀 있으면 (기본어에 없는 유니버스·마이티 같은 상용차도)
  if (!multi && !ms.length && ["bobae", "clien", "ppomppu", "cafe"].includes(p.channel)) { const m = textModel(`${p.title || ""} ${p.desc || ""} ${p._body || ""}`); if (m) ms = [m]; }
  // AI가 이 기사에서 읽은 차량 표기 (기사 글자에 실제로 있는 말일 때만 · '차량'·'승용차'처럼 뭉뚱그린 말이면 사진 추정이 낫음)
  const aiCar = aiCarText(p);
  if (!ms.length && aiCar) ms = [aiCar];
  if (!ms.length && p._crashModel) ms = [p._crashModel];
  if (!ms.length && p._photoModel) ms = [`${p._photoModel}(사진 추정)`];
  // 차종 이름이 없으면 '2022년식 전기차'처럼 연식+차 종류가 나올 때 → '22년식 전기차'
  // '2001년식 현대 카고 4.5톤 화물차'처럼 사이에 제조사·이름·톤수가 끼어도 → '01년식 현대 카고 4.5톤 화물차'
  const yr = ms.length || multi ? null : crashText(p).match(/(?:19|20)?(\d{2})\s*년\s*식\s*((?:[가-힣A-Za-z0-9.]{1,8}\s*){0,3}?)(전기\s*차|전기\s*SUV|하이브리드\s*차?|SUV|승용차|화물차|트럭|버스|승합차|차량|차)/);
  const yrTxt = yr ? `${yr[1]}년식 ${`${yr[2] || ""}${yr[3]}`.replace(/\s+/g, " ").trim()}`.slice(0, 26) : "";
  let head = `🛞 : ${ms.length ? ms.join(", ") : yrTxt || vehType(p)}`;
  const kind = KIND[issueEmoji(p)];
  // 차종이 없는 일반 글(사고 아님)이 현대차 전반·회사·브랜드를 말하면 차종 칸 대신 대상 핵심어 → [🔍 : 흉기차]
  if (!kind && !ms.length && !yrTxt) { const b = brandWord(p); if (b) head = `🔍 : ${b}`; }
  if (!kind) return SENT_CH.includes(p.channel) && SENT_KO[p.sentiment] ? [`[${head}]`, `[${SENT_EM[p.sentiment]} : ${SENT_KO[p.sentiment]}]`] : [`[${head}]`];
  const t = causeText(p);
  // 원인: AI가 기사 전문(본문)을 읽고 판정한 원인만 씀 — 단어 몇 글자 거리로 보는 규칙은 AI를 못 썼을 때만 (예비)
  //  규칙 예비: 이 기사(본문 포함)에 원인이 있으면 그것만 · 없을 때만 같은 사고 다른 기사에서 빌려 옴
  let tags;
  if (p._aiRead) {
    tags = p._aiCause ? String(p._aiCause).split(/\s*[·,]\s*/).filter((c) => c && aiCauseOk(c, causeText(p))).slice(0, 2) : [];
    // 화재인데 AI가 불난 원인을 못 짚으면: 글에 '충돌·추돌 뒤 불'처럼 구조가 분명한 원인만 규칙에서 (음주·약물은 AI 판정만)
    //  AI 원인이 '중앙선 침범'처럼 불난 원인이 아니면 규칙의 화재 원인을 앞에
    if (kind === "fire" && !/화재|불|발화|열\s*폭주|과열|방화|폭발/.test(p._aiCause || "")) tags = [...causeTags(t, kind).filter((x) => !/음주|약물/.test(x)), ...tags];
  }
  else { const own = causeTags(t, kind); tags = own.length ? own : [...new Set(p._tags || [])]; }
  // '화재 발생'·'차량 화재'·'불'처럼 사고 자체를 말하는 건 원인이 아님 → 뺌 (전달용 글에 '화재 발생'이 두 번 들어가던 문제)
  tags = tags.filter((x) => !/^(?:차량\s*|자동차\s*)?(?:화재|불|불이\s*남|사고)(?:\s*(?:발생|사고))?$/.test(String(x).trim()));
  tags = tags.slice(0, 2);
  // [🛞 : 차종] · [⚠️ : 원인] — 돌진·급발진은 ⚠️ 칸 맨 앞에 급발진 주장(또는 여부 미상)
  // 동호회·커뮤니티 사고 글: 원인 다음에 성향도 → [🛞 : 차종] · [⚠️ : 원인] · [😡 : 부정]
  const sx = SENT_CH.includes(p.channel) && SENT_KO[p.sentiment] ? [`[${SENT_EM[p.sentiment]} : ${SENT_KO[p.sentiment]}]`] : [];
  if (kind === "fire") return [`[${head}]`, `[⚠️ : ${tags.length ? tags.join(" · ") : "⁉️원인 불상"}]`, ...sx];
  if (kind === "stall") return [`[${head}]`, `[⚠️ : 🛑 주행 중 시동꺼짐${tags.length ? ` · ${tags.join(" · ")}` : ""}]`, ...sx];
  // 역주행: 원인(음주·고령·졸음 등) · 급발진 주장이 있으면 맨 앞에
  if (kind === "wrong") { const cl = p._aiRead && typeof p._aiClaim === "boolean" ? p._aiClaim : /급발진/.test(t) || !!p._claim; const w = [...(cl ? ["🫵🏻 급발진 주장💥"] : []), ...tags]; return [`[${head}]`, `[⚠️ : ${w.length ? w.join(" · ") : "⁉️원인 불상"}]`, ...sx]; }
  // 급발진 주장: AI가 전문을 읽고 판정했으면 그 판정 · 못 했으면 규칙
  const claim = claimOf(p);
  const parts = [...(claim ? ["🫵🏻 급발진 주장💥"] : tags.length ? [] : ["🤷🏽 급발진 주장 여부 미상"]), ...tags];
  return [`[${head}]`, `[⚠️ : ${parts.join(" · ")}]`, ...sx];
}

// 카톡 카드: [아이콘 채널 · 매체] / (유튜브 썸네일) / 제목 / [날짜 : …] / 게시물 보기
// 급발진 주장인가: AI가 전문을 읽고 판정했으면 그 판정 · 못 했으면 규칙(제목·요약의 '급발진' 또는 같은 사고 기사의 단서)
const claimOf = (p) => p._aiRead && typeof p._aiClaim === "boolean" ? p._aiClaim : /급발진/.test(causeText(p)) || !!p._claim;
// 유튜브 카톡 카드 그림: 고화질 hq720(1280×720)이 있으면 그것으로 (카톡은 그림을 직접 가져가 대체가 안 돼서 보내기 전에 있는지 확인)
const ytVid = (p) => p.channel === "youtube" ? (String(p.url || "").match(/[?&]v=([\w-]{6,})/) || String(p.url || "").match(/shorts\/([\w-]{6,})/) || [])[1] : null;
const ytHdSeen = new Map();
export async function ytHdThumb(posts) {
  await Promise.all((posts || []).map(async (p) => {
    const vid = ytVid(p);
    if (!vid) return;
    if (!ytHdSeen.has(vid)) {
      let ok = false;
      try { const r = await fetch(`https://i.ytimg.com/vi/${vid}/hq720.jpg`, { method: "HEAD", signal: AbortSignal.timeout(4000) }); ok = r.ok; } catch {}
      ytHdSeen.set(vid, ok);
    }
    if (ytHdSeen.get(vid)) p._ytHd = true;
  }));
}
// ── 전달용 글 (카톡 카드 '전달용 복사하기') ──
//  "21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 1톤 트럭(포터)이 돌진한 기사 공유합니다.(급발진 주장 여부 미확인)" + 빈 줄 + 기사 링크
//  날짜·시각·장소·사건은 AI가 기사 본문에서 읽은 한 문장(brief) · 차량은 시스템이 확인한 차종 · AI가 못 읽었으면 날짜+차량+사고 종류만
const SHARE_EV = { crash: "돌진 사고", sudden: "급발진 주장 사고", wrong: "역주행 사고", fire: "화재", stall: "주행 중 시동꺼짐 사고" };
const hasBat = (w) => {
  const c = String(w || "").replace(/\s*\([^)]*\)\s*$/, "").trim().slice(-1);
  if (/[가-힣]/.test(c)) return (c.charCodeAt(0) - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(c)) return "013678".includes(c);
  return /[LMNR]/i.test(c);
};
export const josa = (w, j) => ({ 이: ["이", "가"], 가: ["이", "가"], 은: ["은", "는"], 는: ["은", "는"], 을: ["을", "를"], 를: ["을", "를"] }[j] || [j, j])[hasBat(w) ? 0 : 1];
export function shareVehicle(p) {
  const head = String(infoLines(p, 1)[0] || "").replace(/^\[🛞 : |\]$/g, "").trim();
  if (!head || head === "미상") return "차량(차종 미상)";
  const m = head.match(/^미상\((.+)\)$/);
  if (m) return `${m[1]}(차종 미상)`;
  // 차종을 알면 차 종류(1톤 트럭 등)를 앞에: '1톤 트럭(포터)'
  // 현대차 차종 이름이 없는 차 표기(예: AI가 읽은 '25t 화물차')는 그대로 쓰고 뒤에 (차종 미상)
  if (!sourceModel({ source: head.replace(/\([^)]*\)/g, "") })) return `${head}(차종 미상)`;
  const vt = vehType(p).match(/^미상\((.+)\)$/);
  return vt && !head.includes(vt[1]) && !/년식|\(/.test(head) ? `${vt[1]}(${head})` : head;
}
// 화재 원인 (카드 [⚠️ : …] 칸과 같은 것 · 원인 불상이면 없음) → '(브레이크 파열 의심)'
function shareCause(p) {
  const c = String(infoLines(p, 1)[1] || "").replace(/^\[⚠️ : |\]$/g, "").replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s+/g, " ").trim();
  return c && !/원인\s*불상/.test(c) ? `(${c})` : "";
}
// AI 문장이 없을 때(관리자 직접 공유 · AI 한도 등) 기사 문장에서 날짜·시각·장소를 규칙으로
//  '21일 오전 11시 15분쯤 제주 서귀포시 … 한 음식점에' · '어제(20) 오후 9시 반쯤 경남 김해시 진영읍의 한 자동차 매매단지에서'
//  날짜: '21일'·'어제(20)'·'오늘(21일)'·'이날'·'어제' (어제·그제는 기사 날짜에서 빼서) · 글에 날짜가 없으면 짐작하지 않고 뺌
const BRIEF_DAY = /(?:(어제|오늘|그제|그저께|지난|이날|전날)\s*\(\s*(\d{1,2})\s*일?\s*\)|(\d{1,2})일|(어제|오늘|그제|그저께|이날|전날))/;
const BRIEF_AMPM = /(오전|오후|새벽|밤|낮|저녁|아침)/;
// '24시간'·'YTN 24'처럼 시간 길이·이름은 시각이 아님 (0~23시만 · '시간'·'시청'·'시내' 등 제외)
const BRIEF_HM = /(?<!\d)([01]?\d|2[0-3])\s*시(?![간청내장민의작대])\s*(?:(\d{1,2})\s*분|(반))?\s*(쯤|께|경)?/;
const BRIEF_VEH = /\s*(?:\d+(?:\.\d+)?\s*[톤t]\s*)?(?:승용차|SUV|트럭|화물차|버스|차량|택시|승합차|전기차|탑차|포터|봉고)/i;
function dayWord(m, postDay, postDate) {
  if (!m) return "";
  if (m[2]) return `${Number(m[2])}일`;
  if (m[3]) return `${Number(m[3])}일`;
  const w = m[1] || m[4];
  const back = { 어제: 1, 전날: 1, 그제: 2, 그저께: 2 }[w];
  if (back && postDate) return `${new Date(postDate.getTime() + 9 * 3600e3 - back * 86400e3).getUTCDate()}일`;
  if (/오늘|이날/.test(w)) return postDay;
  return "";
}
export function ruleBrief(p) {
  const w = alertWhen(p);
  const postDay = w ? `${Number(w.slice(8, 10))}일` : "";
  const toD = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
  const postDate = toD(p.postedAt) || toD(p.time) || toD(p.collectedAt);
  let best = null, bestScore = -1;
  for (const t of [p._body, p.desc, p.title].filter(Boolean).map(String)) {
    for (const sent of t.split(/(?<=다\.)\s+|\n+/)) {
      const hm = sent.match(BRIEF_HM);
      const dm = sent.match(BRIEF_DAY);
      if (!hm && !dm) continue;
      // 시각 앞쪽 25자 안의 날짜·오전/오후만 (사진 설명·다른 문장 날짜 섞임 방지)
      const at = hm ? hm.index : dm.index;
      const pre = sent.slice(Math.max(0, at - 25), at + (hm ? 0 : dm[0].length + 8));
      const dm2 = pre.match(BRIEF_DAY) || (hm ? null : dm);
      const ap = (hm ? pre : sent.slice(dm.index, dm.index + dm[0].length + 8)).match(BRIEF_AMPM);
      const day = dayWord(dm2, postDay, postDate) || (hm && /이날/.test(pre) ? postDay : "");
      const time = hm ? `${hm[1]}시${hm[2] ? ` ${Number(hm[2])}분` : hm[3] ? " 반" : ""}쯤` : "";
      const when = [day, ap?.[1], time].filter(Boolean).join(" ");
      const endAt = hm ? hm.index + hm[0].length : dm.index + dm[0].length + (ap ? sent.slice(dm.index + dm[0].length).indexOf(ap[1]) + ap[1].length : 0);
      // 시각 뒤에 바로 붙은 따옴표('“제2경인고속도로 …에서 불이 났다”는 신고')는 떼고 장소를 읽음
      const rest = sent.slice(endAt).replace(/&[a-z]{2,8};|&#\d+;/gi, " ").replace(/^[\s,“"'‘]+/, "");
      // 장소: 시각 바로 뒤 '…에'·'…에서'까지 (차 이름이 나오면 그 앞까지)
      const pm = rest.match(/^(.{2,50}?(?:에서|에))(?=\s|불|화재)/);
      let place = pm ? pm[1] : "";
      // '고천동에 있는 1층짜리 자동차 전시장에서'처럼 지역 뒤 건물·시설 설명까지
      const ext = pm && /에$/.test(place) && rest.slice(place.length).match(/^\s*(?:있는|위치한|자리한|소재한)\s+.{1,40}?(?:에서|에)(?=\s|불|화재)/);
      if (ext) place += ext[0];
      const vm = place.match(BRIEF_VEH);
      if (vm) place = place.slice(0, vm.index).trim();
      // 따옴표 말·출처 문구는 장소가 아님 · '사거리(신제주입구교차로)'처럼 괄호 속 다른 이름은 장소에 그대로
      if (/[“"'‘’]|따르면|신고|당국|경찰|소방/.test(place) || /\([^)]*$/.test(place)) place = "";
      const score = (time ? 2 : 0) + (day ? 1 : 0) + (place ? 3 : 0);
      if (score > bestScore) { best = { when, place }; bestScore = score; }
      if (score >= 6) return best;
    }
  }
  return best && (best.when || best.place) ? best : null;
}
const BRIEF_VERB = { crash: "돌진한", sudden: "돌진한", wrong: "역주행한", stall: "주행 중 시동이 꺼진" };
// '자동차 9대가 불에 타' → 9대
const carCount = (p) => { const m = `${p.title || ""} ${p._body || p.desc || ""}`.match(/(?:차량|자동차|차)\s*(\d{1,3})\s*대/); return m && Number(m[1]) >= 2 ? Number(m[1]) : 0; };

// 구글 뉴스 글의 원문 기사 주소: 주소를 바로 풀거나, 네이버 뉴스 검색에서 제목이 같은 기사를 찾아 원문을 열고 작성일까지 (못 찾으면 null)
//  제목 끝 ' - 언론사'는 빼고 비교 · 한쪽 제목이 잘려 있으면(15자 이상) 앞부분이 같으면 같은 기사
// 구글 뉴스 기사 주소 → 원문 주소: 구글 뉴스 기사 페이지에 든 서명·시각으로 구글에 원문 주소를 물음 (구글 뉴스 화면이 원문으로 넘길 때 쓰는 방법)
//  응답: ")]}'\n\n[[\"wrb.fr\",\"Fbv4je\",\"[\\\"garturlres\\\",\\\"https://…\\\",1]\", …]]"
export function gnewsDecodeRes(text) {
  try {
    const rows = JSON.parse(String(text).replace(/^\)\]\}'\s*/, "").split("\n\n")[0]);
    for (const r of rows) if (r[0] === "wrb.fr" && r[1] === "Fbv4je" && r[2]) { const u = JSON.parse(r[2])[1]; if (/^https?:\/\//.test(u) && !/news\.google\./.test(u)) return u; }
  } catch {}
  return "";
}
// 구글이 가끔 한 번씩 응답을 안 주거나 늦게 줌 → 실패하면 잠깐 쉬고 다시 (최대 3번) — 한 번 실패로 구글 뉴스 주소가 전달용 글에 그대로 나가던 문제
export async function gnewsDecode(url, tries = 3, wait = 800) {
  for (let i = 0; i < tries; i++) {
    const u = await gnewsDecodeOnce(url);
    if (u || !/news\.google\.[^/]+\/(?:rss\/)?articles\//.test(String(url))) return u;
    if (i < tries - 1) await new Promise((r) => setTimeout(r, wait * (i + 1)));
  }
  return "";
}
async function gnewsDecodeOnce(url) {
  try {
    const id = (String(url).match(/news\.google\.[^/]+\/(?:rss\/)?articles\/([\w-]+)/) || [])[1];
    if (!id) return "";
    const r = await fetch(`https://news.google.com/rss/articles/${id}?hl=ko&gl=KR&ceid=KR:ko`, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return "";
    const h = await r.text();
    const sg = (h.match(/data-n-a-sg="([^"]+)"/) || [])[1], ts = (h.match(/data-n-a-ts="(\d+)"/) || [])[1];
    if (!sg || !ts) return "";
    const req = [[["Fbv4je", `["garturlreq",[["X","X",["X","X"],null,null,1,1,"KR:ko",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`, null, "generic"]]];
    const r2 = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" }, body: "f.req=" + encodeURIComponent(JSON.stringify(req)), signal: AbortSignal.timeout(7000) });
    return r2.ok ? gnewsDecodeRes(await r2.text()) : "";
  } catch { return ""; }
}
export async function newsOrig(p, dateOnly = false) {
  // 1) 구글 뉴스 주소를 바로 원문 주소로 (같은 기사라 확실) · 2) 못 풀면 네이버 뉴스 검색에서 같은 제목 기사
  const dec = /news\.google\./.test(p.url || "") ? await gnewsDecode(p.url) : "";
  if (dec) {
    let at = 0;
    try { const { previewUrl } = await import("./preview.js"); const pv = await previewUrl(dec); at = pv.ok && pv.postedAt ? Date.parse(pv.postedAt) : 0; } catch {}
    // 원문 사이트가 서버 접속을 막아(다나와 403 등) 작성일을 못 읽으면: 네이버 뉴스 검색에서 제목이 똑같은 기사의 날짜로
    if (!at) { const s = await newsOrig({ ...p, url: "" }, true).catch(() => null); if (s?.exact && s.at) at = s.at; }
    return { orig: dec, at, exact: true };
  }
  try {
    const [{ parseSearchPage }, { previewUrl }, { UA }] = await Promise.all([import("./collectors/naverweb.js"), import("./preview.js"), import("./util.js")]);
    const tkey = (t) => norm(String(t || "").replace(/(\.{2,}|…)\s*$/, "")).replace(/[^0-9a-z가-힣]/g, "");
    const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").slice(0, 100);
    const k = tkey(title);
    const r = await fetch(`https://search.naver.com/search.naver?${new URLSearchParams({ where: "news", query: title, sort: "0" })}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const rows = parseSearchPage(await r.text(), "news");
    const same = rows.find((x) => tkey(x.title) === k);
    const row = same || rows.find((x) => { const t = tkey(x.title); return Math.min(t.length, k.length) >= 15 && (t.startsWith(k) || k.startsWith(t)); });
    const orig = row && (row.extUrl || row.url);
    if (!orig) return null;
    const rd = row.date ? new Date(row.date).getTime() : 0;
    if (dateOnly) return { orig, at: rd || 0, exact: !!same };
    const pv = await previewUrl(orig);
    return { orig, at: (pv.ok && pv.postedAt ? Date.parse(pv.postedAt) : 0) || rd, exact: !!same };
  } catch { return null; }
}
// 전달 글의 기사 주소: 구글 뉴스 주소면 찾아 둔 원문 기사 주소로
export const shareUrl = (p) => (/news\.google\./.test(p.url || "") && (p._orig || p.origUrl)) || p.url || "";
// AI가 차량 자리 표시를 '***차량***'·'**차량**'·'[차량]'·'{{차량}}'처럼 흔들어 써도 {차량}으로 (AI 문장이 버려지고 규칙 문장으로 떨어지던 문제)
// AI 문장 끝이 '돌진한'·'불이 난'·'꺼진'처럼 받침 ㄴ으로 끝나는 꾸밈말인가 ('불이 난'이 '~한'이 아니라고 버려지던 문제)
const endsN = (t) => { const c = String(t).trim().slice(-1).charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 && c % 28 === 4; };
const carSlot = (b) => String(b || "").trim().replace(/(?:\*+|\{+|\[|［|【|<)\s*차량\s*(?:\*+|\}+|\]|］|】|>)/g, "{차량}");
// 화재는 '{차량}이 불이 난'·'{차량}에 불이 난' → '{차량} 화재 발생' (조사 없이)
const fireEnd = (b) => b.replace(/\{차량\}\s*(이|가|에서|에)?\s*(?:불이\s*난|불이\s*붙은|화재가\s*(?:발생|난)한?)$/, (_, j) => j === "에서" ? "{차량}에서 화재 발생" : "{차량} 화재 발생");
export function shareText(p) {
  const kind = KIND[issueEmoji(p)];
  if (!kind) return "";
  const veh = shareVehicle(p);
  let s = carSlot(p._aiBrief || p.aiBrief);
  if (!/\{차량\}/.test(s) || !endsN(s)) s = "";
  // 한 기사에 별개 사건이 여러 건(예: 서로 다른 곳 차량 화재 2건): 사건마다 한 줄씩 묶어 한 글로
  const many = (p._aiBriefs || p.aiBriefs || []).map(carSlot).filter((b) => b.length >= 8 && endsN(b));
  if (many.length >= 2) {
    const one = (b) => {
      // 건마다 차가 달라 AI가 그 사건에 적힌 차 표기를 직접 씀 (혹시 {차량}이 남으면 '차량')
      let t = b.replace(/\{차량\}/g, "차량");
      if (kind === "fire") t = t.replace(/\s*(이|가|에서|에)?\s*(?:불이\s*난|불이\s*붙은|화재가\s*(?:발생|난)한?)$/, (_, j) => (j === "에서" ? "에서 화재 발생" : " 화재 발생"));
      return t;
    };
    const name = { fire: "차량 화재", crash: "돌진 사고", sudden: "급발진 주장 사고", wrong: "역주행 사고", stall: "주행 중 시동꺼짐 사고" }[kind] || "사고";
    return `${name} ${many.length}건 기사 공유합니다.\n${many.map((b, i) => `${"①②③④⑤"[i]} ${one(b)}`).join("\n")}\n\n${shareUrl(p)}`.trim();
  }
  // AI 문장에 장소가 빠졌는데 기사 문장에서 장소가 찾아지면 규칙 문장으로 (예: '22일 오전 11시 46분쯤 {차량}에 불이 난')
  if (s) { const rb0 = ruleBrief(p); const k = rb0?.place && rb0.place.replace(/^(?:[가-힣]+(?:도|특별시|광역시)\s+)/, "").split(/\s+/)[0]; if (k && k.length >= 2 && !s.includes(k)) s = ""; }
  if (s) {
    if (kind === "fire") s = fireEnd(s);
    s = s.replace(/\{차량\}\s*(이|가|은|는|을|를)(?=\s|$)/, (_, j) => `${veh}${josa(veh, j)}`).replace(/\{차량\}/g, veh);
    // 화재는 '…에서 화재 발생'으로 끝맺음 ('불이 난'·'화재가 발생한' → '화재 발생')
    if (kind === "fire") s = s.replace(/(?:불이\s*난|불이\s*붙은|화재가\s*(?:발생|난)한?)$/, "화재 발생");
  } else {
    const rb = ruleBrief(p);
    const n = carCount(p);
    const v = n && /^차량\(/.test(veh) ? `차량 ${n}대(차종 미상)` : veh;
    if (rb) {
      let place = rb.place || "";
      let verb;
      if (kind === "fire") {
        // 장소가 '달리던'처럼 끝나면 '달리던 25t 화물차(차종 미상)에서 화재 발생' · '…에서/에'로 끝나면 '…에서 차량(…) 화재 발생'
        if (place && !/(에서|에)$/.test(place)) verb = `${v}에서 화재 발생`;
        else { place = place.replace(/에$/, "에서"); verb = `${v} 화재 발생`; }
      } else verb = `${v}${josa(v, "이")} ${BRIEF_VERB[kind] || "사고가 난"}`;
      s = [rb.when, place, verb].filter(Boolean).join(" ");
    } else s = `${v} ${kind === "fire" ? "화재 발생" : SHARE_EV[kind] || "사고"}`;
  }
  const claim = ["crash", "sudden", "wrong"].includes(kind) ? `(${claimOf(p) ? "급발진 주장" : "급발진 주장 여부 미확인"})` : kind === "fire" ? shareCause(p) : "";
  return `${s} 기사 공유합니다.${claim}\n\n${shareUrl(p)}`.trim();
}
export const shareLink = (site, text) => `${site}/share.html?t=${encodeURIComponent(text)}`;

export function alertCard(p, link, site = SITE_URL, note = "") {
  const ch = CHANNELS[p.channel] || { name: p.channel };
  const vid = ytVid(p);
  // 맨 위 그림: 유튜브 = 영상 썸네일 · 사고 글(차량) 먼저 · 산재·임직원 사건사고 = 산재 띠 · 노사 갈등 = 노사 띠 · 사고 글 = 사고 종류 색 띠(화재·돌진·급발진) · 보안·유출 의심 글 = 보안·유출 띠 · 그 밖 = 채널 색 띠
  // 돌진 사고인데 급발진 주장이면 맨 위 그림·제목 그림도 '급발진 주장'으로 (아래 ⚠️ 칸과 같게)
  const kind0 = KIND[issueEmoji(p)];
  const kind = kind0 === "crash" && claimOf(p) ? "sudden" : kind0;
  const BANDS = new Set(["news", "cafe", "blog", "instagram", "bobae", "clien", "ppomppu"]);
  const img = p.channel === "youtube" ? (vid ? `https://i.ytimg.com/vi/${vid}/${p._ytHd ? "hq720" : "mqdefault"}.jpg` : p.thumb || `${site}/img/kakao/youtube.jpg?v=11`)
    : kind ? `${site}/img/kakao/${{ crash: "crash2" }[kind] || kind}.jpg?v=${kind === "wrong" || kind === "crash" ? 12 : 11}`
    : isWorkSafety(p) ? `${site}/img/kakao/worksafe.jpg?v=1`
    : isLabor(p) ? `${site}/img/kakao/labor.jpg?v=1` : isRecall(p) ? `${site}/img/kakao/recall.jpg?v=2` : isLeak(p) ? `${site}/img/kakao/leak.jpg?v=2` : BANDS.has(p.channel) ? `${site}/img/kakao/${p.channel}.jpg?v=11` : null;
  const imgSize = p.channel === "youtube" ? { image_width: 640, image_height: 360 } : { image_width: 800, image_height: 400 };
  const when = alertWhen(p);
  // 카톡 카드 설명은 제목 아래 2줄 정도만 보임 → 차종·사고 원인 줄을 맨 앞에(반드시 보이게), 날짜는 그다음(연도 빼고 짧게), 매체 이름 줄은 맨 끝
  const line2 = when ? `[날짜 : ${when.slice(5)}]` : "";
  // 카톡 카드 맨 위 이름 칸은 16자까지만 보임
  const src = String(p.source || "").trim();
  const full = `${ch.name}${src ? ` · ${src}` : ""}`;
  // 채널은 카드 그림(색 띠·아이콘)으로 구분되므로: '채널 · 이름'이 길면 이름만, 이름만으로도 길면 위엔 채널 · 날짜 위 줄에 [이름]
  const top = full.length <= 16 ? full : src && src.length <= 16 ? src : ch.name;
  const srcLine = src && !top.includes(src) ? `[${src}]` : "";
  // 카톡 카드 설명은 제목 아래 2줄 정도만 보여서, 차종·급발진 주장은 한 줄로 합침 (셋째 줄이 '…'로 잘리던 문제)
  const info = infoLines(p, 2).join(" · ");
  const desc = [note, p._reveal ? `[🆕 첫 기사 : ${p._reveal}]` : "", info, line2, srcLine].filter(Boolean).join("\n");
  const l = { web_url: link, mobile_web_url: link };
  return {
    object_type: "feed",
    content: { title: `${kind !== kind0 ? headEm(p).replace("💥🚘", "🚙💨💨") : headEm(p)}${p.title || ""}`.slice(0, 120), description: desc.slice(0, 200), link: l, ...(img ? { image_url: img, ...imgSize } : {}) },
    item_content: { profile_text: top.slice(0, 16), profile_image_url: channelIcon(p.channel, site) },
    buttons: [{ title: "게시물 보기", link: l }, ...(kind0 && p.url ? (() => { const sl = shareLink(site, shareText(p)); return [{ title: "전달용 복사하기", link: { web_url: sl, mobile_web_url: sl } }]; })() : [])],
  };
}

// 카톡 메시지: 채널 / 제목 / 링크를 한 줄씩 띄워서 (카카오 '나에게 보내기' 글자 수 200자 제한)
export function formatAlert(p) {
  const ch = CHANNELS[p.channel] || { name: p.channel, icon: "🔔" };
  const head = `${ch.icon} [${ch.name}]${p.source ? ` ${p.source}` : ""}`.slice(0, 50);
  const w = alertWhen(p);
  const when = [w ? `[날짜 : ${w}]` : "", ...infoLines(p)].filter(Boolean).map((x) => `\n${x}`).join("");
  const tail = `${when}\n\n${p.url}`;
  const room = Math.max(20, 200 - head.length - tail.length - 2);
  const raw = `${headEm(p)}${p.title}`;
  const title = raw.length > room ? `${raw.slice(0, room - 1)}…` : raw;
  return `${head}\n\n${title}${tail}`.slice(0, 200);
}

// 사망 사고 (가장 중요) — 제목에 사망·숨짐 등 · '사망자는 없어'처럼 부정은 뺌
const DEATH = /\d\s*명\s*사상(?!자)|사망|숨져|숨진|숨졌|숨지|목숨|참변|사상자|희생자|즉사|별세/;
const NO_DEATH = /(사망자|사상자|인명\s*피해)(는|가)?\s*(없|발생하지\s*않)/;
// 본문에 '인명 피해는 없었다'면 같은 사고 다른 기사에서 빌려 온 '사망'도 무시
const NO_HARM = /(인명\s*피해|사상자|사망자|다친\s*사람|부상자)(는|은|가)?\s*(없|발생하지)/;
// AI가 본문을 읽고 '부상'·'없음'이라 하면 같은 사고에서 빌려 온 사망은 버림 · '사망'이면 사망 (제목에 사망 말이 있으면 제목 우선)
// 같은 사고 중복 거르기에 쓸 사고 종류 — 꼭 받을 글은 null (거르지 않음)
export const crashKindFor = (p, kind) => (p.must ? null : kind || null);
export const isDeath = (p) => p._multi ? p._aiHarm === "사망" : (!!KIND[issueEmoji(p)] || /시동\s*꺼/.test(p.title || "")) && !(p._body && NO_HARM.test(p._body) && !DEATH.test(p.title || "")) && !((p._aiHarm === "부상" || p._aiHarm === "없음") && !DEATH.test(p.title || "")) && (p._death || p._aiHarm === "사망" || (DEATH.test(p.title || "") && !NO_DEATH.test(p.title || "")));
// 카톡 제목 앞 표시: 🚨사망 + 사고 종류 아이콘
const headEm = (p) => `${p._reveal ? "🆕 " : ""}${isDeath(p) ? "🚨사망 " : ""}${issueEmoji(p) ? `${issueEmoji(p)} ` : ""}`;
// 한 번에 여러 건이면 중요한 것부터: 사망 → 전기차 화재 → 급발진 → 주행 중 시동꺼짐 → 돌진 → 화재 → 그 밖 (한 번에 보내는 수가 넘쳐도 중요한 건 먼저)
const rank = (p) => { const k = KIND[issueEmoji(p)]; if (isDeath(p)) return 0; if (k === "fire" && /전기차|EV|배터리|열\s*폭주|아이오닉|일렉트릭/i.test(`${p.title} ${p.desc || ""}`)) return 1; return { sudden: 2, stall: 3, crash: 4, wrong: 4, fire: 5 }[k] ?? (/시동\s*꺼/.test(p.title || "") ? 3 : 6); };

// 제목의 해외 지명 (중국 中 · 일본 日 · 미국 美 · 대만 · 베트남 · 유럽 등 · '인도'는 보도(인도로 돌진)와 헷갈려 '인도 뉴델리'처럼 분명할 때만 · '8日' 같은 날짜는 뺌) — 해외 사고 알림 거르기
export const FOREIGN = /(?<![0-9])(中|日|美|英|佛|獨)(?=[\s·,…]|國)|중국|일본|미국|대만|홍콩|베트남|태국|필리핀|인도네시아|말레이시아|러시아|우크라이나|영국|프랑스|독일|이탈리아|스페인|튀르키예|터키|브라질|멕시코|캐나다|호주|뉴질랜드|사우디|이스라엘|이집트|남아공|싱가포르|몽골|푸젠|광둥|베이징|상하이|도쿄|오사카|뉴욕|캘리포니아|텍사스|플로리다|런던|베를린|모스크바|외신|글로벌|인도\s?(뉴델리|뭄바이|북부|남부|서부|동부|정부|경찰)/;
export const WEATHER = /낙뢰|벼락|천둥|번개|폭우|호우|집중\s*호우|강풍|태풍|폭설|한파|폭염|대설|침수|홍수|겨울비|장맛비|장마|물\s*폭탄|산불|지진|정전|기상\s*악화|악천후/;
const CAR_IN_TITLE = /차량|자동차|승용차|전기차|화물차|트럭|버스|택시|SUV|승합차|차에서|차가|차\s*안|운전|주행|급발진|돌진|현대|제네시스|hyundai|genesis/i;
// 글 시각(밀리초) — 시각이 없는 글이 하나 섞여도 알림 전체가 멈추지 않게
const tms = (p) => (p.time?.toMillis ? p.time.toMillis() : p.time instanceof Date ? p.time.getTime() : Date.now());
// opts.resend: 자가 점검이 '놓친 언론 사고 기사'를 다시 보낼 때 — 시간·제외 규칙 거르기는 건너뛰고(이미 골라 둔 글),
//  같은 사고 중복·해외·AI '사고 아님' 거르기는 그대로 · 보낸 글 id 목록을 돌려줌
// 유튜브 숏츠 · 채널 · 내용(차종 + 제목 낱말) — 본 영상을 쪼갠 숏츠 거르기용
export const isYtShort = (p) => p.channel === "youtube" && (p.short === true || /\/shorts\//.test(p.url || "")) ? 1 : 0;
const ytCh = (p) => String(p.sourceId || p.source || "");
const YT_STOP = new Set(["신형", "현대", "현대차", "제네시스", "공개", "최초", "리뷰", "실물", "영상", "하이라이트", "shorts", "short", "이거", "진짜", "정말", "과연", "드디어", "출시", "신차", "페이스리프트", "페리", "부분변경", "풀체인지"]);
export function ytTopic(p) {
  // 차종은 제목에서 먼저 (설명란에 다른 차 이야기가 섞여 엉뚱한 차종으로 묶이지 않게) · 제목에 차종이 없는 숏츠('오 이제 멈춘다?!')는 설명란·해시태그에서
  let m = [...new Set(modelsIn({ ...p, desc: "" }, 3).map((x) => String(x).split(" ")[0]))];
  if (!m.length && isYtShort(p)) m = [...new Set(modelsIn(p, 3).map((x) => String(x).split(" ")[0]))];
  const w = [...new Set((String(p.title || "").replace(/#[^\s#]+/g, " ").toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || []).filter((x) => !YT_STOP.has(x)))].slice(0, 20);
  return { m, w };
}
// 같은 차종이 나오면 같은 내용 · 차종이 안 나오면 제목 낱말이 2개 이상 겹칠 때
export function sameYtTopic(a, b) {
  if (a.m.length && (b.m || []).length) return a.m.some((x) => b.m.includes(x));
  return a.w.filter((x) => (b.w || []).includes(x)).length >= 2;
}

export async function sendAlerts(created, ctx, secrets, log, opts = {}) {
  // 동호회·유튜브는 관심 목록(관심 동호회 51곳 · 관심 유튜브)에서 나온 글만 알림 (설정에서 끌 수 있음)
  const favOnly = { cafe: true, youtube: true, ...(ctx.settings.alert?.favOnly || {}) };
  const skipRules = parseRules(ctx.settings.alert?.excludeTitle ?? DEFAULT_SETTINGS.alert.excludeTitle);
  const maxAgeMs = (Number(ctx.settings.alert?.maxAgeHours) || 3) * 3600e3;
  // 꼭 받을 글은 RSS·검색에 늦게 잡혀도 12시간 안이면 보냄
  //  언론 사고 기사(화재·돌진·역주행·급발진·시동꺼짐)도 늦게 잡히는 일이 있어 12시간 안이면 보냄 (오산 휴게소 차량 화재: 8시간 늦게 잡혀 빠졌던 문제)
  const accNews = (p) => p.channel === "news" && !!KIND[issueEmoji(p)];
  const fresh = (p) => Date.now() - tms(p) <= (p.must || accNews(p) ? Math.max(maxAgeMs, 12 * 3600e3) : maxAgeMs);
  // 자가 점검용: 언론 사고 기사가 카톡에서 빠지면 이유를 남김 ('같은 사고'·'중복'은 정상 · 그 밖은 자가 점검에 경고)
  const accMiss = [];
  const missAcc = (p, why) => { if (!opts.resend && accNews(p) && p.isIssue) accMiss.push({ id: p.id, t: String(p.title).slice(0, 34), why: String(why).slice(0, 60), at: Date.now() }); };
  const saveAccMiss = async () => { if (!accMiss.length) return; try { const s0 = await getState("acc_missed"); await setState("acc_missed", { items: [...(s0.items || []), ...accMiss].slice(-60) }); accMiss.length = 0; } catch {} };
  // 동호회는 사고 이슈(화재·급발진·돌진·역주행·시동꺼짐·사망)만 알림 — 정비·품질 불만 글은 목록·통계에만 (설정에서 끌 수 있음)
  const accOnly = { cafe: true, ...(ctx.settings.alert?.accidentOnly || {}) };
  // 품질 때문에 실제로 사건·사고가 난 글도 사고로 봄 (시트 끼임·부상·충돌·브레이크 고장·연기·폭발 등) — 단순 불만(누유·소음·불친절)은 빠짐
  //  '사고'는 '차 사고 싶다·사고 왔어요(샀다)'와 헷갈려 제목에서만, 뒤에 싶·팔·왔 등이 붙으면 뺌
  const INCIDENT = /시동\s*꺼|화재|불났|불이\s*나|불길|전소|급발진|돌진|역주행|끼임|끼었|끼여|끼이|부상|다쳤|다침|다친|골절|화상|감전|응급실|병원\s*(이송|행|갔|실려)|구급차|충돌|추돌|전복|폭발|터졌|연기\s*(가|나|가\s*나|발생|피어)|갇혔|갇힘|브레이크\s*(고장|밀림|안\s*(들|먹|잡))|제동\s*(불량|안\s*됨|안\s*돼|이\s*안)|핸들\s*(잠김|잠겼|먹통)|조향\s*(불능|안\s*됨)|에어백\s*(미전개|안\s*터)|날\s*뻔|죽을\s*뻔/;
  const isAcc = (p) => !!KIND[issueEmoji(p)] || (p.kwGroups || []).includes("lx3") || isWorkSafety(p) || isDeath(p)
    || INCIDENT.test(`${p.title || ""} ${p.desc || ""}`) || /사고(?!\s*(싶|파|팔|왔|와서|와요|옴|샀))/.test(p.title || "");
  // 날씨·재해 종합 기사 (낙뢰·폭우·강풍 '피해 속출'): 요약에 차 한 대 탔다·차 사고 한 줄이 섞여도 현대차 이슈가 아님
  //  → 제목에 차량·현대차 말이 없으면 알림 안 함 (제목에 '차량 화재'·'아반떼' 등이 있으면 그대로)
  const notWeather = (p) => !(WEATHER.test(p.title || "") && !CAR_IN_TITLE.test(p.title || "") && !(p.targets || []).some((t) => String(t).length >= 2 && String(p.title || "").includes(String(t).replace(/^관심:\s*/, ""))));
  const cand = opts.resend ? created.filter((p) => !p.alerted && !p.manualGarbage && !p.dupOf) : created.filter((p) => (p.alert || revealOf(p) || (isLeak(p) && !p.noAlert?.length)) && (p.must || notWeather(p)) && (p.isIssue || p.must || isLeak(p) || revealOf(p)) && !p.manualGarbage && !p.dupOf && fresh(p) && !(favOnly[p.channel] && !p.fav) && (p.must || !accOnly[p.channel] || isAcc(p) || isLeak(p)) && (p.must || !matchRules(norm(p.title), skipRules).length)).sort((a, b) => tms(a) - tms(b));
  // 꼭 받을 글(관심 유튜브 등)이 빠지면 이유를 남김 — 나중에 '왜 안 왔지?'를 바로 확인
  const mustWhy = (p) => !p.alert ? "알림 대상 아님" : p.manualGarbage ? "가비지" : p.dupOf ? "중복 글" : !fresh(p) ? `올린 지 ${Math.round((Date.now() - tms(p)) / 3600e3)}시간 지남` : favOnly[p.channel] && !p.fav ? "관심 목록 아님" : "";
  const mustOut = created.filter((p) => p.must && !cand.includes(p)).map((p) => `${String(p.title).slice(0, 20)}: ${mustWhy(p) || "?"}`);
  if (mustOut.length) log.push(`알림: 꼭 받을 글 ${mustOut.length}건 안 보냄 (${mustOut.slice(0, 3).join(" / ")})`.slice(0, 300));
  // 자가 점검용: 꼭 받을 글인데 안 보낸 글과 이유를 남김 (대시보드 '자가 점검'에 표시)
  const mustMiss = created.filter((p) => p.must && !cand.includes(p));
  if (mustMiss.length) {
    try {
      const mm = await getState("must_missed");
      await setState("must_missed", { items: [...(mm.items || []), ...mustMiss.map((p) => ({ id: p.id, t: String(p.title).slice(0, 30), why: mustWhy(p) || "?", at: Date.now() }))].slice(-40) });
    } catch {}
  }
  for (const p of created) if (!p.alert && p.noAlert?.length && !p.dupOf && !p.manualGarbage) missAcc(p, `카톡 제외어: ${p.noAlert.join(", ")}`);
  for (const p of created) if (!cand.includes(p) && p.alert && !p.dupOf && !p.manualGarbage) missAcc(p, !fresh(p) ? `올린 지 ${Math.round((Date.now() - tms(p)) / 3600e3)}시간 지남` : !notWeather(p) ? "날씨 종합 기사" : "알림 제외 규칙");
  if (!cand.length) { await saveAccMiss(); return; }
  if (!secrets.kakaoRestKey) { log.push("알림: 카카오 키 없음"); await saveAccMiss(); return; }
  // 동호회·자동차 커뮤니티: AI가 글을 읽고 '부정'·'단순비난'으로 본 것만 (화재·급발진·돌진·시동꺼짐 사고와 꼭 받을 글은 그대로)
  const sentOnly = { ...(DEFAULT_SETTINGS.alert.sentOnly || {}), ...(ctx.settings.alert?.sentOnly || {}) };
  // 사고 글도 카드에 성향을 같이 넣으려고 AI로 읽음 (보낼지 말지는 성향과 관계없이)
  const sentAll = cand.filter((p) => sentOnly[p.channel]);
  const sentChk = sentAll.filter((p) => !p.must && !KIND[issueEmoji(p)] && !isLeak(p)); // 유출 의심 글은 성향과 관계없이 보냄
  if (sentAll.length) {
    const need = sentAll.filter((p) => p.sentimentBy !== "manual" && p.sentimentBy !== "gemini" && p.sentimentBy !== "claude");
    if (need.length) {
      const { alertSentiment } = await import("./ai.js");
      const res = await alertSentiment(need, ctx.settings, secrets, log);
      if (res?.length) {
        const { applySentiment } = await import("./sentimentApply.js");
        await applySentiment(res, new Map(need.map((p) => [p.id, p]))).catch((e) => log.push(`알림 성향 저장 오류: ${e.message}`.slice(0, 100)));
      }
    }
    const out = sentChk.filter((p) => p.sentiment !== "neg" && p.sentiment !== "abuse");
    if (out.length) {
      for (const p of out) cand.splice(cand.indexOf(p), 1);
      log.push(`알림: 동호회·커뮤니티 부정·단순비난 아님 ${out.length}건 뺌 (${out.slice(0, 3).map((p) => `${String(p.title).slice(0, 16)}: ${SENT_KO[p.sentiment] || p.sentiment}`).join(" / ")})`.slice(0, 300));
    }
    if (!cand.length) { await saveAccMiss(); return; }
  }
  const cfg = ctx.settings.alert || {};
  const th = Number(cfg.dupThreshold) || 0.8;
  const now = Date.now();
  const st = await getState("alert_recent");
  // 신차 공개 첫 기사: 차종·종류(디자인/가격)마다 60일에 한 번
  const rvSent = ((await getState("reveal_alerted")).items || []).filter((x) => x.at > now - 60 * 86400e3);
  let rvNew = false;
  const recent = (st.items || []).filter((x) => x.at > now - (Number(cfg.dupHours) || 24) * 3600e3);
  const picked = [];
  // 같은 사고 기사가 한 번에 여러 개 들어오면 차종이 확인되는 기사를 대표로 (글에 차종 → 그다음 먼저 나온 순)
  const hasModel = (p) => !!(modelsIn(p, 1).length || (p.channel === "cafe" && sourceModel(p, true)));
  // 유튜브 숏츠는 맨 뒤로 (같은 묶음에 본 영상이 있으면 본 영상을 먼저 보고 숏츠를 거름)
  cand.sort((a, b) => (isYtShort(a) - isYtShort(b)) || (hasModel(b) - hasModel(a)) || (tms(a) - tms(b)));
  // 관심 유튜버가 본 영상을 카톡으로 보낸 뒤 7일 안에 올린, 같은 내용을 쪼갠 숏츠는 보내지 않음
  //  본 영상 없이 숏츠만 연달아 올리면 같은 채널·같은 내용 숏츠는 하루(24시간) 1건만 (s: 숏츠 기록)
  const ytMain = (st.ytMain || []).filter((x) => x.at > now - (x.s ? 24 * 3600e3 : 7 * 86400e3));
  for (const p of cand) {
    if (isYtShort(p) && p.fav) {
      const me = ytTopic(p);
      const main = ytMain.find((x) => x.ch === ytCh(p) && sameYtTopic(me, x));
      if (main) { log.push(`알림: ${main.s ? "같은 내용 숏츠 오늘 이미 보냄" : "본 영상 보낸 숏츠"} 뺌 · ${String(p.title).slice(0, 24)} ← ${String(main.t).slice(0, 24)}`.slice(0, 200)); continue; }
    }
    const rv = revealOf(p);
    if (rv) {
      const fresh2 = rv.types.filter((t) => !rvSent.some((x) => x.k === `${rv.model}|${t}`));
      // 신차 공개 규칙으로만 들어온 기사는 첫 기사가 아니면 뺌 (원래 이슈·꼭 받을 글은 그대로 보냄)
      if (!fresh2.length && !p.alert && !p.must && !isLeak(p)) { log.push(`알림: 신차 공개 첫 기사 이미 보냄 · ${String(p.title).slice(0, 30)}`); continue; }
      if (fresh2.length) {
        for (const t of fresh2) rvSent.push({ k: `${rv.model}|${t}`, at: now, t: String(p.title).slice(0, 60) });
        rvNew = true;
        p._reveal = `${rv.model} ${fresh2.map((t) => REVEAL_LABEL[t]).join("·")}`;
      }
    }
    // 꼭 받을 글(관심 채널 등)은 다른 매체에 비슷한 제목이 이미 나갔어도 보냄 (같은 글만 한 번)
    const sim = findSimilar(p.title, recent, th);
    if (sim && (!p.must || sim.item.id === p.id)) { missAcc(p, `비슷한 제목 이미 보냄: ${String(sim.item.t || "").slice(0, 24)}`); continue; }
    // 제목이 달라도 같은 종류·같은 사고(장소·상황 단어가 겹침)면 이번 묶음에서 한 건만
    // 꼭 받을 글(인싸케이 등 필수 수집 채널)은 같은 사고 묶음·이미 보낸 같은 사고로 빼지 않음
    //  (설명란 '#급발진' 해시태그로 사고 글로 분류돼, 낮에 보낸 다른 '급발진' 글과 '같은 사고'로 묶여 알림이 빠지던 문제)
    const kind = crashKindFor(p, KIND[issueEmoji(p)]);
    const twin = kind && picked.find((q) => !q.must && KIND[issueEmoji(q)] === kind && sameIssue(p.title, q.title, q._pl));
    if (twin) { const r0 = recent.find((x) => x.id === twin.id); if (r0) { addPl(r0, p.title); twin._pl = r0.pl; } missAcc(p, `같은 사고 묶음: ${String(twin.title).slice(0, 24)}`); continue; }
    // 최근(24시간)에 이미 보낸 같은 사고면 다시 안 보냄 — 단 이번 기사에서 처음 '사망'이 확인되면 한 번 더
    const dead = kind ? isDeath(p) : false;
    const prev = kind && recent.find((x) => x.id !== p.id && x.k === kind && sameIssue(p.title, x.t, x.pl) && (x.d || !dead)); // 같은 글이 전에 보내다 실패한 기록은 빼고
    if (prev) { addPl(prev, p.title); log.push(`알림: 이미 보낸 같은 사고 · ${String(p.title).slice(0, 30)}`); missAcc(p, `같은 사고 이미 보냄: ${String(prev.t).slice(0, 24)}`); continue; }
    recent.push({ t: p.title, at: now, id: p.id, ...(kind ? { k: kind, ...(dead ? { d: 1 } : {}) } : {}) });
    if (p.channel === "youtube" && p.fav && ytCh(p)) ytMain.push({ ch: ytCh(p), t: String(p.title).slice(0, 80), at: now, id: p.id, ...ytTopic(p), ...(isYtShort(p) ? { s: 1 } : {}) });
    picked.push(p);
  }
  // ── 구글 뉴스 글 실제 작성일 확인 (모든 종류) ──
  //  구글 뉴스 최신(when:1d) 목록은 몇 년 전 기사도 오늘 날짜로 내보낼 때가 있음 (예: 2020년 JTBC '관악터널 화재'가 오늘 15:03으로)
  //  같은 제목을 따옴표로 정확히 검색하면 그 기사의 원래 날짜가 나옴 → 같은 제목이 모두 3일 넘은 기사면 보내지 않고, 글 날짜도 원래 날짜로 고침
  //  같은 제목 최근 날짜가 확인되면 _gDateOk (아래 '단독 사고 기사' 확인을 건너뜀) · 최대 12건 동시에
  {
    const chk = picked.filter((p) => p.via === "gnews" && !p.must).slice(0, 12);
    const tkey = (t) => norm(String(t).replace(/\s+-\s+[^-]+$/, "")).replace(/[^0-9a-z가-힣]/g, "");
    const res = await Promise.all(chk.map(async (p) => {
      try {
        const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").replace(/["“”]/g, " ").trim().slice(0, 100);
        const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${title}"`, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(6000) });
        if (!r.ok) return null;
        const k = tkey(title);
        const gid = (u) => (String(u || "").match(/\/articles\/([\w-]+)/) || [])[1] || "";
        const me = gid(p.url);
        const hits = ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20)
          .map((it) => ({ t: ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'"), at: Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || ""), id: gid((it.match(/<link>([^<]*)/) || [])[1]), src: ((it.match(/<source[^>]*>([^<]*)/) || [])[1] || "").trim() }))
          .filter((x) => x.at && k.length >= 8 && (tkey(x.t) === k || tkey(x.t).startsWith(k) || k.startsWith(tkey(x.t)) && tkey(x.t).length >= 12));
        if (!hits.length) return null;
        const ats = hits.map((x) => x.at);
        // 같은 기사(구글 뉴스 기사 주소가 같음)가 원래 날짜로 검색되면 그 날짜가 진짜 작성일 → 바로 판단 (같은 틀 제목의 다른 사고와 헷갈리지 않음)
        const same = hits.filter((x) => me && x.id === me).map((x) => x.at);
        if (same.length) return { p, at: Math.min(...same), first: Math.min(...same) };
        // 같은 언론사의 똑같은 제목 기사가 30일 넘게 전에 이미 있으면 새 주소로 다시 올린 옛 기사 (예: 2022년 FPN '양천구 차량 돌진 사고 현장서 2명 구조'가 오늘 새 주소로)
        //  단 '[리콜]'·'[속보]'처럼 대괄호로 시작하는 틀 제목은 매번 새 소식일 수 있어 제외
        const src = String(p.source || "").replace(/\s+/g, "");
        const oldSame = !/^\s*[\[【]/.test(title) && src && hits.filter((x) => x.src.replace(/\s+/g, "") === src && tkey(x.t).startsWith(k) && now - x.at > 30 * 86400e3).map((x) => x.at);
        if (oldSame && oldSame.length) return { p, at: Math.min(...oldSame), first: Math.min(...oldSame), repost: true };
        // 같은 틀 제목(예: '[속보] ○○고속도로 승용차 화재사고 처리중')은 날마다 새 사고일 수 있어, 같은 제목이 모두 옛 날짜일 때만 옛 기사로 봄
        return { p, at: Math.max(...ats), first: Math.min(...ats) };
      } catch { return null; }
    }));
    const fix = [];
    for (const x of res) {
      if (!x) continue;
      if (now - x.at > 3 * 86400e3) {
        const day = new Date(x.at + 9 * 3600e3).toISOString().slice(0, 10);
        picked.splice(picked.indexOf(x.p), 1);
        log.push(`알림: 옛 기사 재노출로 보고 뺌 (구글 뉴스 원래 날짜 ${day}) · ${String(x.p.title).slice(0, 30)}`);
        missAcc(x.p, `옛 기사 재노출: 원래 날짜 ${day}`);
        fix.push(x);
      } else if (now - x.first <= 3 * 86400e3) x.p._gDateOk = true; // 같은 제목이 모두 최근 → 날짜 확인됨
      // 옛 날짜·최근 날짜가 섞여 있으면(옛 기사 재노출 또는 같은 틀 제목) 판단 보류 → 사고 기사는 아래 '같은 사고 다른 보도' 확인으로
    }
    if (fix.length) { const b = db.batch(); for (const { p, at } of fix) b.update(db.doc(`posts/${p.id}`), { postedAt: new Date(at), time: new Date(at), oldRepost: true }); await b.commit().catch(() => {}); }
  }
  // 구글 뉴스가 몇 년 전 기사를 오늘 날짜로 다시 내보낼 때가 있음(예: 2013년 기사가 오늘 날짜로) → 같은 제목으로 구글 뉴스를 한 번 더 찾아
  // 최근 3일 안 같은 사고 기사는 없고 30일 넘은 같은 사고 기사만 2건 이상이면 '옛 기사 재노출'로 보고 보내지 않음 (최대 4건)
  {
    const chk = picked.filter((p) => p.via === "gnews" && KIND[issueEmoji(p)]).slice(0, 8);
    for (const p of chk) {
      try {
        const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").slice(0, 80);
        const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: title, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(6000) });
        if (!r.ok) continue;
        const mine = crashWords(title);
        let fresh = 0, old = 0, oldDay = "";
        for (const it of ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20)) {
          const t = ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/\s+-\s+[^-]+$/, "");
          const at = Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || "");
          if (!t || !at || !sameCrash(mine, crashWords(t))) continue;
          const age = now - at;
          if (age < 3 * 86400e3) { if (norm(t) !== norm(title)) fresh++; }
          else if (age > 30 * 86400e3) { old++; if (!oldDay || at < Date.parse(oldDay)) oldDay = new Date(at).toISOString().slice(0, 10); }
        }
        if (!fresh && old >= 2) {
          picked.splice(picked.indexOf(p), 1);
          log.push(`알림: 옛 기사 재노출로 보고 뺌 (같은 사건 ${oldDay} 기사 ${old}건) · ${String(p.title).slice(0, 30)}`);
          missAcc(p, `옛 기사 재노출: 같은 사건 ${oldDay} 보도`);
        }
        p._gFresh = fresh;
      } catch {}
    }
  }
  // 구글 뉴스 단독 사고 기사: 구글 뉴스는 원문 주소·작성일을 알려 주지 않아 몇 년 전 기사(예: 2020년 JTBC 관악터널 화재)가 오늘 날짜로 들어옴
  //  → 같은 사고를 다룬 다른 기사(네이버 등 다른 경로로 이번·최근 24시간에 들어온 글 · 구글 뉴스 최근 3일 다른 제목 기사)가 하나도 없으면 보내지 않음
  //     진짜 새 사고는 보통 다른 언론·경로로도 함께 들어오고, 그 글로 알림이 감
  {
    const prior = (st.crashes || []).filter((x) => x.at > now - 24 * 3600e3 && !/news\.google\./.test(x.u || ""));
    for (const p of picked.filter((q) => q.via === "gnews" && q.channel === "news" && KIND[issueEmoji(q)] && !q.must && !q._gDateOk)) {
      const mine = crashWords(p.title);
      const corro = p._gFresh > 0 || created.some((q) => q !== p && q.via !== "gnews" && sameCrash(mine, crashWords(q.title))) || prior.some((x) => sameCrash(mine, new Set(x.w)));
      if (corro) continue;
      picked.splice(picked.indexOf(p), 1);
      log.push(`알림: 구글 뉴스 단독 사고 기사(다른 보도 없음 · 옛 기사 재노출 의심)라 뺌 · ${String(p.title).slice(0, 30)}`);
      missAcc(p, "구글 뉴스 단독: 같은 사고 다른 보도 없음");
    }
  }
  // 구글 뉴스 글은 주소만으로 원문·작성일을 알 수 없고, 몇 년 전 기사를 오늘 날짜로 내보낼 때가 있음 (예: 2022년 FPN 양천 돌진 기사가 오늘 날짜로)
  // → 네이버 뉴스 검색에서 제목이 똑같은 기사를 찾아 원문을 열고 작성일 확인: 3일 넘은 기사면 '옛 기사 재노출'로 보고 보내지 않음
  //   찾은 원문 주소는 아래 본문·사진 읽기에 씀 · 못 찾으면 그대로 둠 (최대 12건 · 동시에)
  {
    const chk = picked.filter((p) => p.via === "gnews" && p.channel === "news").slice(0, 12); // 보낼 구글 뉴스 기사는 모두 (6건만 보던 때 뒤쪽 기사는 원문을 못 찾고 나감)
    if (chk.length) {
      const res = await Promise.all(chk.map(async (p) => { const o = await newsOrig(p); return o && { p, ...o }; }));
      for (const x of res) {
        if (!x) continue;
        if (x.exact && x.at && now - x.at > 3 * 86400e3) {
          const day = new Date(x.at + 9 * 3600e3).toISOString().slice(0, 10);
          picked.splice(picked.indexOf(x.p), 1);
          log.push(`알림: 옛 기사 재노출로 보고 뺌 (원문 작성일 ${day}) · ${String(x.p.title).slice(0, 30)}`);
          missAcc(x.p, `옛 기사 재노출: 원문 작성일 ${day}`);
          // 최근 이슈·통계에서도 빠지게 가비지로 (자가점검이 계속 다시 보내려다 막히던 문제도 같이)
          try { const { garbageOldReprint } = await import("./oldReprint.js"); if (x.p.id && await garbageOldReprint(x.p.id, x.at, ctx?.categories || [])) log.push(`알림: 옛 기사 가비지로 옮김 · ${String(x.p.title).slice(0, 30)}`); } catch (e) { log.push(`옛 기사 가비지 오류: ${String(e.message).slice(0, 60)}`); }
        } else x.p._orig = x.orig;
      }
    }
  }
  // 보낼 사고 기사는 원문을 한 번 읽어 둠: 본문(차종·연식·원인·인명 피해) + 대표 사진(AI 확인용) — 최대 8건
  {
    const need = picked.filter((p) => KIND[issueEmoji(p)] && p.channel === "news" && /^https?:/.test(p.url || "")).slice(0, 8);
    if (need.length) {
      const { fetchArticle } = await import("./alertAi.js");
      const got = await Promise.all(need.map((p) => fetchArticle(p._orig || p.url)));
      need.forEach((p, i) => { p._img = got[i].img; if (got[i].text) p._body = got[i].text; });
      log.push(`알림: 사고 기사 본문 읽음 ${got.filter((g) => g.text).length}/${need.length}건`);
    }
  }
  // 같은 사고 기사들의 단서(급발진 주장 · 원인 요약)를 모음: 이번에 들어온 글 + 최근 24시간 동안 본 사고 기사
  const crashes = (st.crashes || []).filter((x) => x.at > now - 24 * 3600e3);
  for (const p of created) {
    const kind = KIND[issueEmoji(p)];
    if (!kind) continue;
    const t = causeText(p);
    // u: 기사 주소(사진 대조용) · m: 글에 적힌 차종 — 같은 사고의 다른 기사에서 차종을 빌려 씀
    const m = modelsIn(p, 1)[0] || (p.channel === "cafe" && sourceModel(p, true)) || null;
    crashes.push({ w: [...crashWords(p.title)].slice(0, 12), k: kind, tg: causeTags(t, kind), cl: /급발진/.test(t), at: now, ...(p.channel === "news" && /^https?:/.test(p.url || "") ? { u: p.url } : {}), ...(m ? { m } : {}), ...(isDeath(p) ? { d: 1 } : {}) });
  }
  for (const p of picked) {
    const kind = KIND[issueEmoji(p)];
    if (!kind) continue;
    const mine = crashWords(kindSeg(p.title, kind));
    const same = crashes.filter((x) => (x.k || "crash") === kind || (x.k !== "fire" && kind !== "fire"));
    const bm = _borrowModel(mine, same);
    if (bm && !p._crashModel) p._crashModel = bm;
    for (const x of crashes) if ((x.k || "crash") === kind || (x.k !== "fire" && kind !== "fire")) if (sameCrash(mine, new Set(x.w))) {
      p._tags = [...new Set([...(p._tags || []), ...(x.tg || (x.pd ? ["페달 오인 조작"] : []))])];
      if (x.cl) p._claim = true;
      if (x.pm && !p._crashPhoto) p._crashPhoto = x.pm;
      if (x.d) p._death = true;
      if (x.u && x.u !== p.url) p._relUrls = [...new Set([...(p._relUrls || []), x.u])].slice(-4);
    }
  }
  await setState("alert_recent", { items: recent.slice(-500), crashes: crashes.slice(-300), ytMain: ytMain.slice(-300) });
  if (rvNew) await setState("reveal_alerted", { items: rvSent.slice(-200) }).catch(() => {});
  // 원문 본문을 못 읽은 사고 기사(구글 뉴스 등): 같은 사고를 다룬 다른 기사(네이버 뉴스 등) 본문으로 차종·원인을 읽음 (최대 4건)
  {
    const need = picked.filter((p) => KIND[issueEmoji(p)] && p.channel === "news" && !p._body && (p._relUrls || []).some((u) => !/news\.google\./.test(u))).slice(0, 4);
    if (need.length) {
      const { fetchArticle } = await import("./alertAi.js");
      await Promise.all(need.map(async (p) => {
        for (const u of (p._relUrls || []).filter((u) => !/news\.google\./.test(u)).slice(-2).reverse()) {
          const a = await fetchArticle(u);
          if (a.text) { p._body = a.text; p._bodyRel = u; if (!p._img && a.img) p._img = a.img; break; }
        }
      }));
      const n = need.filter((p) => p._bodyRel).length;
      if (n) log.push(`알림: 원문을 못 읽은 사고 기사 ${n}건은 같은 사고 다른 기사 본문으로 읽음`);
    }
  }
  // 해외 사고(제목에 해외 지명)는 현대차·제네시스가 분명할 때만 — AI가 안 될 때도 이 규칙은 지킴
  for (const p of [...picked]) {
    if (p.must || !KIND[issueEmoji(p)] || !FOREIGN.test(p.title || "")) continue;
    if (modelsIn(p, 1).length || /현대|제네시스|hyundai|genesis/i.test(`${p.title} ${p.desc || ""}`)) continue;
    picked.splice(picked.indexOf(p), 1);
    missAcc(p, "해외 사고(현대차 아님)");
    log.push(`알림: 해외 사고(현대차 아님) 뺌 · ${String(p.title).slice(0, 30)}`);
  }
  // 사고 알림은 보내기 전에 AI로 한 번 더: 진짜 차량 사고가 아니면 빼고 · 사진으로 차종 추정 (AI가 안 되면 규칙대로 다 보냄)
  const acc = picked.filter((p) => KIND[issueEmoji(p)]);
  if (acc.length) {
    const { alertCheck, photoVerify, photoCands, ogImage, fetchImg, imgFail } = await import("./alertAi.js");
    const res = await alertCheck(acc, (p) => KIND[issueEmoji(p)], ctx.settings, secrets, log);
    if (res) {
      const drop = [];
      let checks = 0;
      const learned = [];
      const pc = new Map(); // 사진 차종 판별 기록 (글에 photoCheck로 남김 · 미상 원인 확인용)
      for (const p of acc) {
        const r = res.get(p.id);
        if (!r) continue;
        pc.set(p.id, { photo: !!r.img, ...(r.img ? {} : { why: imgFail.get(p.url) || "" }), aiModel: r.model || "", conf: r.conf || 0, evidence: r.evidence || [], at: new Date() });
        // 꼭 받을 글(인싸케이 등 필수 수집 채널)은 AI가 사고가 아니라고 해도 빼지 않고 일반 카드로 보냄
        //  (설명·해시태그의 '#급발진' 때문에 사고 후보가 됐다가 '사고 아님'으로 빠져 알림이 안 가던 문제)
        if (!r.real && p.must) { p._notAcc = true; log.push(`알림: 꼭 받을 글은 사고 아님이어도 일반 알림으로 · ${String(p.title).slice(0, 24)}`); continue; }
        if (!r.real) { drop.push({ p, r }); continue; }
        // AI가 기사(본문)에서 읽은 차량·원인·인명 피해 → 카톡 카드에
        p._aiRead = true;
        if (r.car) p._aiCar = r.car;
        if (r.cause) p._aiCause = r.cause;
        if (r.body && r.body !== "불명") p._aiBody = r.body;
        if (r.harm) p._aiHarm = r.harm;
        if (r.brief) p._aiBrief = r.brief;
        if (r.briefs?.length >= 2) p._aiBriefs = r.briefs;
        // 사건사고 모음 기사(제목은 다른 사건 · 알림 종류 사건은 본문에): 차종·원인·인명 피해는 AI가 읽은 그 사건 기준 · 사진은 다른 사건일 수 있어 사진 차종 판별 안 함
        if (r.multi) {
          p._multi = true; if (!r.body || r.body === "불명") delete p._aiBody;
          // 제목 낱말로 붙인 '같은 사고' 정보(차종·원인·급발진·사진 차종·관련 기사)는 제목 사건 것이라 버리고, AI가 읽은 그 사건 요약(event)으로 같은 사고 기사를 다시 찾음
          for (const f of ["_crashModel", "_tags", "_claim", "_crashPhoto", "_death", "_relUrls"]) delete p[f];
          const ew = crashWords(r.event || "");
          if (ew.size >= 2) {
            const kind = KIND[issueEmoji(p)];
            const same = crashes.filter((x) => ((x.k || "crash") === kind || (x.k !== "fire" && kind !== "fire")) && x.u !== p.url);
            const bm = _borrowModel(ew, same);
            if (bm) p._crashModel = bm;
            for (const x of same) if (sameCrash(ew, new Set(x.w))) {
              p._tags = [...new Set([...(p._tags || []), ...(x.tg || [])])];
              if (x.cl) p._claim = true;
              if (x.pm && !p._crashPhoto) p._crashPhoto = x.pm;
              if (x.u) p._relUrls = [...new Set([...(p._relUrls || []), x.u])].slice(-4);
            }
            pc.get(p.id).event = r.event;
          }
        }
        if (typeof r.claim === "boolean") p._aiClaim = r.claim;
        // 글·카페에 차종이 없을 때만: 기사 사진을 후보 차종 공식 기준 사진(차체·휠)과 대조 (한 번에 최대 3건)
        // 사건사고 모음 기사: 제목·요약의 차종은 다른 사건 것일 수 있어 안 보고, 같은 사고 다른 기사에서 찾은 차종·사진만 씀
        if (p._multi ? (p._crashModel || aiCarText(p)) : (modelsIn(p, 1).length || sourceModel(p, true) || p._crashModel || aiCarText(p))) { pc.get(p.id).skip = "글에 차종 있음"; continue; }
        // 같은 사고를 앞서 사진으로 확인한 차종이 있으면 그대로
        if (p._crashPhoto) { p._photoModel = p._crashPhoto; pc.get(p.id).skip = `같은 사고 앞 기사 ${p._crashPhoto}`; continue; }
        if (checks >= 3) { pc.get(p.id).skip = "한 번에 3건 넘음"; continue; }
        // 이 기사 사진 + 같은 사고 다른 기사 사진(최대 2장)을 공식 기준 사진과 대조 — 영상 기사처럼 대표 사진에 차가 안 보일 때 보완
        const rel = (await Promise.all((p._relUrls || []).slice(-2).map((u) => ogImage(u)))).filter(Boolean);
        // 모음 기사의 대표 사진은 다른 사건 사진일 수 있어 같은 사고 다른 기사 사진만
        const imgs = [p._multi ? null : r.img, ...rel].filter(Boolean);
        // 기사 대표 사진을 못 받았으면 수집할 때 저장한 미리보기 사진으로라도
        if (!imgs.length && p.thumb && !p._multi) { const t = await fetchImg(p.thumb); if (t) { imgs.push(t); pc.get(p.id).thumb = true; } else pc.get(p.id).thumbWhy = imgFail.get("_last") || ""; }
        pc.get(p.id).imgs = imgs.length;
        if (!imgs.length) continue;
        checks++;
        const text = `${p.title || ""} ${p.desc || ""}`;
        const cands = r.cands?.length ? r.cands : await photoCands(imgs, text, ctx.settings, secrets, log);
        const v = cands?.length ? await photoVerify(imgs, cands, text, ctx.settings, secrets, log) : null;
        Object.assign(pc.get(p.id), { cands: cands || [], verify: v ? { model: v.model || "", raw: JSON.stringify(v.raw || {}).slice(0, 600) } : null });
        if (v?.model) { p._photoModel = v.model; learned.push({ w: [...crashWords(p._multi && pc.get(p.id).event ? pc.get(p.id).event : p.title)].slice(0, 12), k: KIND[issueEmoji(p)], pm: v.model, at: Date.now() }); }
      }
      if (pc.size) { const b = db.batch(); for (const [id, v] of pc) b.update(db.doc(`posts/${id}`), { photoCheck: v }); await b.commit().catch(() => {}); }
      const read = acc.filter((p) => p._aiCar || p._aiCause || p._aiHarm);
      if (read.length) log.push(`알림 AI 판독: ${read.slice(0, 4).map((p) => `${String(p.title).slice(0, 14)}→${[p._aiCar, p._aiCause, p._aiHarm].filter(Boolean).join("/")}`).join(" · ")}`.slice(0, 300));
      // 사진으로 찾은 차종은 같은 사고의 다음 기사에도 쓰게 기억
      if (learned.length) { const s2 = await getState("alert_recent"); await setState("alert_recent", { ...s2, crashes: [...(s2.crashes || []), ...learned].slice(-300) }); }
      if (drop.length) {
        for (const { p, r } of drop) { picked.splice(picked.indexOf(p), 1); missAcc(p, `AI 사고 아님: ${r.reason || ""}`); }
        const b = db.batch();
        for (const { p, r } of drop) b.update(db.doc(`posts/${p.id}`), { aiAlert: { ok: false, reason: r.reason, at: new Date() } });
        await b.commit().catch(() => {});
        log.push(`알림 AI: 사고 아님 ${drop.length}건 뺌 (${drop.map(({ p, r }) => `${String(p.title).slice(0, 20)}: ${r.reason}`).join(" / ")})`.slice(0, 300));
      }
    }
  }
  await saveAccMiss();
  if (!picked.length) return;
  // ── 보내기 직전 최종 검수: 카드 종류·차종/원인 줄·원문을 AI가 한 번 더 확인 (옛 기사 · 현대차 무관 · 카드 종류 틀림) ──
  //  drop은 안 보냄 · plain은 일반 카드로 (원래 일반 알림 대상이 아니면 안 보냄) · 꼭 받을 글은 빼지 않음 · AI를 못 쓰면 그대로
  {
    const label = (p) => { const k = KIND[issueEmoji(p)]; return k ? KIND_LABEL[k] : isWorkSafety(p) ? "산재 사고" : isLabor(p) ? "노사 갈등" : isRecall(p) ? "리콜·무상수리" : isLeak(p) ? "보안·유출" : "일반 이슈"; };
    const items = picked.slice(0, 20).map((p) => ({ id: p.id, card: label(p), channel: CHANNELS[p.channel]?.name || p.channel, source: String(p.source || "").slice(0, 30), posted: alertWhen(p), title: String(p.title || "").slice(0, 200), desc: String(p.desc || "").slice(0, 500), ...(p._body ? { body: String(p._body).slice(0, 3000) } : {}), line: infoLines(p).join(" · ").slice(0, 120) }));
    const { finalReview } = await import("./alertAi.js");
    const rv = await finalReview(items, ctx.settings, secrets, log);
    if (rv) {
      const drops = [], b = db.batch();
      for (const p of [...picked]) {
        const x = rv.get(p.id);
        if (!x) continue;
        b.update(db.doc(`posts/${p.id}`), { review: { v: x.v, reason: x.reason, ...(x.fix ? { fix: x.fix } : {}), card: label(p), at: new Date() } });
        let v = x.v;
        if (v === "drop" && p.must) v = "plain";
        if (v === "plain" && !(p.alert || p.must || p.isIssue)) v = "drop"; // 유출 의심 등 카드 종류 때문에만 고른 글
        if (v === "plain") { log.push(`최종 검수: 일반 카드로 · ${String(p.title).slice(0, 24)} (${x.reason})`); p._plain = true; }
        if (v === "drop") { picked.splice(picked.indexOf(p), 1); drops.push({ id: p.id, t: String(p.title).slice(0, 34), card: label(p), why: x.reason, at: now }); missAcc(p, `최종 검수: ${x.reason}`); }
      }
      await b.commit().catch(() => {});
      if (drops.length) {
        log.push(`최종 검수: ${drops.length}건 뺌 (${drops.map((d) => `${d.t.slice(0, 18)}: ${d.why}`).join(" / ")})`.slice(0, 300));
        const s0 = await getState("review_drops"); await setState("review_drops", { items: [...(s0.items || []), ...drops].slice(-80) });
      }
    }
  }
  await saveAccMiss();
  if (!picked.length) return;
  picked.sort((a, b) => rank(a) - rank(b));
  await ytHdThumb(picked);

  const site = SITE_URL;
  const users = await db.collection("users").where("status", "==", "active").where("alertOn", "==", true).get();
  let sent = 0;
  const perPost = new Map(); // 글 id → 받은 사람 이름
  let failed = 0, failNote = "";
  let notConnected = 0;
  let noChannel = 0;
  let cardFail = "";
  const pushBy = {}; // 웹 푸시(폰 잠금화면 알림): 사람별 보낼 글
  for (const u of users.docs) {
    const prof = u.data();
    const chs = prof.alertChannels && prof.alertChannels.length ? prof.alertChannels : Object.keys(CHANNELS);
    const mine = picked.filter((p) => chs.includes(p.channel) && (!prof.alertIssueOnly || p.isIssue));
    if (mine.length) pushBy[u.id] = mine.slice(0, 6).map((p) => { const ch = CHANNELS[p.channel] || { name: p.channel }; const em = headEm(p).trim(); return { title: `${em ? `${em} ` : "🔔 "}새 이슈 알림 · ${ch.name}${p.source ? ` · ${String(p.source).slice(0, 20)}` : ""}`, body: String(p.title || "").slice(0, 120), url: goLink(site, p.url, p.id), tag: p.id, icon: "/img/app-kakao-192.png?v=4" }; });
    if (!prof.kakaoConnected) { notConnected++; continue; }
    if (!mine.length) noChannel++;
    const max = Number(cfg.maxPerRun) || 15;
    try {
      for (const p of mine.slice(0, max)) { const link = goLink(site, p.url, p.id); const r = await kakaoSendCard(u.id, alertCard(p, link, site), formatAlert(p), link, secrets); if (r?.fallback && !cardFail) cardFail = r.fallback; sent++; perPost.set(p.id, [...(perPost.get(p.id) || []), prof.name || prof.email || u.id]); }
      if (mine.length > max) {
        await kakaoSend(u.id, `🔔 새 이슈 게시물 ${mine.length - max}건이 더 있습니다.\n모니터링 시스템에서 확인해 주세요.`, `${site}/#/posts`, secrets, "시스템 열기");
        sent++;
      }
    } catch (e) {
      failed++; failNote ||= e.message;
      log.push(`알림 실패 (${prof.name || prof.email}): ${e.message}`);
    }
  }
  // 아무에게도 못 보낸 사고 기사 → 놓친 사고로 기록해 자가 점검(30분마다)이 다시 보내게 함
  if (failed) for (const p of picked) if (!perPost.has(p.id)) missAcc(p, `카톡 전송 실패: ${String(failNote || "").slice(0, 30)}`);
  await saveAccMiss();
  // 카톡으로 나간 글에 표시 (목록에서 '카톡 발송' 뱃지)
  if (perPost.size) {
    const batch = db.batch();
    // AI가 읽은 사건 한 문장도 글에 남김 (나중에 관리자가 직접 공유할 때 '전달용 복사하기'에 씀)
    const briefOf = new Map(picked.filter((p) => p._aiBrief).map((p) => [p.id, p._aiBrief]));
    const origOf = new Map(picked.filter((p) => p._orig).map((p) => [p.id, p._orig]));
    const briefsOf = new Map(picked.filter((p) => p._aiBriefs?.length >= 2).map((p) => [p.id, p._aiBriefs]));
    for (const [id, names] of perPost) batch.update(db.doc(`posts/${id}`), { alerted: true, alertedAt: new Date(), alertedTo: names.slice(0, 20), ...(briefOf.has(id) ? { aiBrief: briefOf.get(id) } : {}), ...(briefsOf.has(id) ? { aiBriefs: briefsOf.get(id) } : {}), ...(origOf.has(id) ? { origUrl: origOf.get(id) } : {}) });
    await batch.commit().catch((e) => log.push(`발송 표시 실패: ${e.message}`));
  }
  // 웹 푸시 (등록한 기기 · 폰이 잠겨 있어도)
  try {
    const r = await (await import("./webpush.js")).sendToUsers(pushBy);
    if (r.devices) log.push(`폰 알림(웹 푸시): 기기 ${r.devices}대에 ${r.sent}건${r.removed ? ` · 끊긴 기기 ${r.removed}대 정리` : ""}`);
  } catch (e) { log.push(`폰 알림 실패: ${e.message}`.slice(0, 120)); }
  // 화면 상단 '카톡 알림 띠'용: 최근 발송 30건 · 오늘 발송 건수 (나에게 보내기는 휴대폰 알림이 없어 화면에서 바로 보이게)
  if (perPost.size) {
    try {
      const ref = db.doc("status/kakao");
      const prev = (await ref.get()).data() || {};
      const now = new Date();
      const day = kstParts(now).day;
      const fresh = picked.filter((p) => perPost.has(p.id)).map((p) => ({ id: p.id, title: String(p.title || "").slice(0, 140), url: p.url, channel: p.channel, source: String(p.source || "").slice(0, 60), emoji: issueEmoji(p) || "", at: now }));
      await ref.set({ items: [...fresh, ...(prev.items || []).filter((x) => !perPost.has(x.id))].slice(0, 30), day, today: (prev.day === day ? prev.today || 0 : 0) + fresh.length, at: now });
    } catch (e) { log.push(`카톡 알림 띠 기록 실패: ${e.message}`.slice(0, 120)); }
  }
  await db.collection("alerts").add({ at: new Date(), posts: picked.map((p) => ({ id: p.id, title: p.title, channel: p.channel, url: p.url })), sent, failed });
  if (cardFail) log.push(`카톡 카드 실패 → 글자 메시지로 보냄: ${cardFail}`.slice(0, 160));
  log.push(`알림${opts.resend ? "(놓친 사고 기사 다시 보냄)" : ""}: ${picked.length}건 (메시지 ${sent}통${failed ? `, 실패 ${failed}명` : ""})${sent ? "" : ` — 알림 켠 사용자 ${users.size}명${notConnected ? `, 카톡 미연결 ${notConnected}명` : ""}${noChannel ? `, 받을 채널 아님 ${noChannel}명` : ""}`}`);
  return [...perPost.keys()];
}
