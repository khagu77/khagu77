// 이슈 구분: 이슈 글을 품질 · 응대 · 결품 · 리콜 · 사건・사고 · 보안・유출 중 하나로 (글 목록 '이슈 구분' 열 · 이슈 구분별 메뉴 · 대시보드)
//  한 글에 여러 말이 섞이면 위험한 것부터: 보안・유출 → 리콜 → 사건・사고 → 결품 → 응대 → 품질
//  어디에도 맞지 않는 이슈 글(신차 소식·노사·정책 등)은 비워 둠 (억지로 넣지 않음) · 담당자가 고른 구분(itypeManual)이 있으면 그것
import { leakText } from "./leak.js";
import { HMG_ANY, safeKinds, noFigBoom } from "./classify.js";

export const ITYPES = ["quality", "service", "stock", "recall", "accident", "leak"];
export const ITYPE_NAME = { quality: "품질", service: "응대", stock: "결품", recall: "리콜", accident: "사건・사고", leak: "보안・유출" };

// 리콜·무상수리·시정조치 (제목)
const RECALL = /리콜|무상\s*수리|시정\s*조치|결함\s*시정|recall/i;
// 개인정보·기술 유출 · 해킹 (모든 채널 · 제목)
const SECURITY = /(개인\s*정보|고객\s*정보|정보|기술|기밀|자료|문건|데이터)\s*유출|해킹|랜섬\s*웨어|보안\s*(사고|취약|위협|구멍|문제)|산업\s*스파이|기술\s*탈취|data\s*breach|hack(ed|ing)?\b/i;
// 신차 유출 글로 보는 채널 (자동차 커뮤니티·동호회·인스타그램 — 카톡 '유출 의심'과 같은 범위)
const LEAK_CH = new Set(["bobae", "clien", "ppomppu", "cafe", "instagram"]);
// 결품: 부품이 없어 정비가 늦어짐
// '재고도 없고 · 재고가 없어서 · 전국 재고 부족' — 정비·교체 이야기 안에서만 결품 (신차 출고 재고 이야기는 뺌)
const STOCK_NO = /(전국\s*(적으로)?\s*)?재고\s*(도|가|는|를)?\s*(없|부족|바닥|품절)/;
const REPAIR_CTX = /교체|수리|정비|부품|블루\s*핸즈|하이\s*테크|서비스\s*센터|센터|입고|공임|AS|에이에스/i;
const STOCK = /결품|부품\s*(이|을|은)?\s*(수급|부족|품절|재고\s*(없|부족)|없어|없다|없음|없대|없어서|없다고|안\s*(와|들어|나와)|미입고|입고\s*(대기|지연|안\s*돼|안\s*됨|안\s*된)|기다리|대기)|부품\s*난|수급\s*(지연|문제|부족|난|불안)|백\s*오더|backorder|입고\s*대기|부품\s*때문에\s*(몇|한)\s*(달|주)/i;
// 응대: 블루핸즈·하이테크센터·직영 서비스·카마스터·영업점 등 정비·구매 응대 '불만'
//  장소 이름만 나오는 글(블루핸즈 가서 고쳤어요 · 대리점 출고 홍보)은 응대가 아님 → 불만 말이 같이 있어야 함
const SERVICE = /블루\s*핸즈|하이\s*테크\s*센터|하이테크|직영\s*(서비스|센터|정비|점)|서비스\s*센터|오토\s*큐|카\s*마스터|카마(?![로라가-힣a-z])|카마(님|분|들|한테|에게|랑|가|는|도)|영맨|딜러|영업\s*(사원|직원|맨|점|소|담당)|대리점|지점\s*(장|직원)|출고\s*센터|상담\s*(원|사)|고객\s*센터|콜\s*센터|정비\s*(소|기사|센터|직원)|서비스\s*기사|a\s*\/\s*s/i;
// 응대 불만: 직원·센터의 대응을 직접 탓하는 말 (강) · 감정 말(약)은 품질 증상이 없을 때만 응대로
const SERVICE_BAD = /불친절|응대|무시|거절|떠넘|핑계|책임\s*회피|모르쇠|무성의|성의\s*(가\s*)?없|(안|못)\s*해\s*(준|주)|해\s*줄\s*수\s*없|과잉\s*정비|바가지|덤터기|믿지\s*마|예약\s*(이\s*)?((너무|정말|진짜|넘)\s*)?(어렵|안\s*(돼|되|잡)|힘들|꽉|밀려)|대기\s*(가\s*)?(길|너무|한\s*달)|기다리라|연락\s*(이\s*)?(없|안\s*(와|옴|줌))|헛걸음|오진|(수리|정비)\s*(를\s*)?(못|안)\s*해|고쳐\s*(주지|줄\s*생각)|모른다고|없다고\s*(하|함|해)/;
const SERVICE_WEAK = /불만|최악|엉망|개판|짜증|답답|황당|어이\s*(가\s*)?없|화가|화나|열받|실망/;
// 품질: 키워드 그룹(품질·증상·LX3) 또는 글 속 품질 불만 말 (결함·고장·소음·누수·경고등 …)
const QUALITY_G = new Set(["quality", "lx3", "q_symptom", "yt_quality", "yt_q_symptom", "yt_lx3", "parts"]);
const QUALITY = /결함|고장|불량|소음|잡소리|이음|누수|누유|물\s*샘|떨림|진동|경고등|오류|에러|먹통|방전|부식|녹\s*(이\s*)?(슬|발생|생)|도장\s*(불량|까짐|벗겨)|단차|변속\s*(충격|불량|지연)|울컥|꿀렁|미션\s*(충격|문제|고장)|냉각수\s*(부족|샘|감소|터짐|경고)|엔진\s*(부조|떨림|경고|오일\s*감소)|오일\s*감소|iccu|충전\s*(불량|안\s*(돼|됨|되)|오류|중단)|시동\s*(불량|안\s*걸)|멈춤|리셋|재부팅|하자\s*(가|있|발생|투성|문제)|품질\s*(문제|불만|논란)/i;
// 사건・사고 관련 낱말 (배지 아래 작게) — 앞에서부터 차례로 최대 3개
const ACC_KW = [
  ["화재", /화재|불이\s*나|불났|불길|불타|전소/], ["급발진", /급발진/], ["돌진", /돌진/], ["역주행", /역주행/],
  ["시동꺼짐", /시동\s*(이\s*)?꺼|시동\s*꺼짐|시동\s*불량/], ["폭발", /폭발/], ["전복", /전복/], ["추돌", /추돌/], ["충돌", /충돌|들이받/],
  ["제동 불량", /브레이크\s*(고장|밀림|안\s*(들|먹|잡))|제동\s*(불량|안\s*됨|안\s*돼)/], ["조향 불능", /핸들\s*(잠김|잠겼|먹통)|조향\s*(불능|안\s*됨)/],
  ["에어백", /에어백\s*(미전개|안\s*터)/], ["끼임", /끼임|협착|끼었|끼여/], ["사망", /사망|숨져|숨진|목숨/], ["부상", /부상|다쳐|다친|중상|경상/],
];
// 사고 낱말 중 이것만 있으면 사고로 봄 (제목·걸린 키워드) — '충돌·부상'만으로는 사고로 안 봄 (보험·통계 글이 많음)
const ACC_CORE = /화재|불이\s*나|불났|불길|불타|전소|급발진|돌진|역주행|시동\s*(이\s*)?꺼|시동\s*꺼짐|폭발|전복|추돌|충돌\s*(사고|후)|들이받|브레이크\s*(고장|밀림)|제동\s*불량|에어백\s*미전개|끼임|협착|사망\s*사고|숨져|숨진/;

const txt = (p) => `${p.title || ""} ${p.channel === "instagram" ? p.desc || "" : ""}`;
const body = (p) => noFigBoom(`${p.title || ""} ${String(p.desc || "").slice(0, 400)}`);
// 걸린 키워드 중 '폭발'이 글에서 비유(관심 폭발 등)로만 쓰였으면 뺌
const realKw = (p) => (p.kw || []).filter((k) => !/폭발/.test(k) || /폭발/.test(body(p)));

// 신차 유출 의심 (카톡 '유출 의심'과 같은 기준 · 다른 브랜드 차 이야기는 현대차 말이 있을 때만)
function leakOf(p) {
  if (!LEAK_CH.has(p.channel)) return false;
  const t = txt(p);
  if (p.channel === "instagram" && !HMG_ANY.test(t)) return false;
  return leakText(t);
}

// 사고 관련 낱말 (배지 아래 작게)
export function accidentWords(p) {
  const t = `${realKw(p).join(" ")} ${body(p)}`;
  return ACC_KW.filter(([, re]) => re.test(t)).map(([w]) => w).filter((w, i, a) => !(w === "충돌" && a.includes("추돌"))).slice(0, 3);
}

// 자동 구분 (담당자 지정은 보지 않음) → "" 이면 구분 없음
export function autoIssueType(p) {
  if (!p || !(p.isIssue || p.must) || p.manualGarbage) return "";
  const g = p.kwGroups || [];
  const title = String(p.title || "");
  if (SECURITY.test(title) || leakOf(p)) return "leak";
  if (RECALL.test(title)) return "recall";
  const kwT = `${realKw(p).join(" ")} ${noFigBoom(title)}`;
  // 사고 키워드 그룹에 걸린 이유가 비유로 쓴 '폭발'뿐이면 사고로 보지 않음 (예: '이 SUV에 관심 폭발')
  const boomKw = (p.kw || []).filter((k) => /폭발/.test(k));
  const figOnly = boomKw.length > 0 && realKw(p).length < (p.kw || []).length && !realKw(p).some((k) => /화재|불|급발진|돌진|역주행|시동|전소|사고|충돌|추돌|사망|부상|전복|끼임|협착|추락|중상/.test(k));
  if (((g.includes("accident") || g.includes("work_safety")) && !figOnly) || safeKinds(p).length || ACC_CORE.test(kwT)) return "accident";
  const b = body(p);
  // 커뮤니티·동호회 글은 본문 전체로 봄 (정비 이야기 끝에 '재고도 없고'가 나오는 경우가 많음) · 그 밖은 앞부분만
  const full = ["clien", "bobae", "ppomppu", "cafe"].includes(p.channel) ? noFigBoom(`${title} ${String(p.descFull || p.desc || "").slice(0, 2000)}`) : b;
  if (STOCK.test(full) || (STOCK_NO.test(full) && REPAIR_CTX.test(full))) return "stock";
  const qual = g.some((x) => QUALITY_G.has(x)) || QUALITY.test(b);
  if (g.includes("fav_service")) return "service";
  if (SERVICE.test(b) && (SERVICE_BAD.test(b) || (!qual && SERVICE_WEAK.test(b)))) return "service";
  if (qual) return "quality";
  return "";
}

// 지금 구분 (담당자가 고른 구분 → 자동) · "none" = 담당자가 '구분 없음'으로 고름
export function issueTypeOf(p) {
  const m = p?.itypeManual;
  if (m === "none") return "";
  if (ITYPES.includes(m)) return m;
  // 일일동향 확장 프로그램이 본문을 보고 정한 구분 (품질·응대·결품)
  if (ITYPES.includes(p?.itypeExt) && (p.isIssue || p.must) && !p.manualGarbage) return p.itypeExt;
  return autoIssueType(p);
}

// 글에 저장할 값 (수집·다시 분류 때)
export function itypeFields(p) {
  const t = ITYPES.includes(p?.itypeExt) && (p.isIssue || p.must) && !p.manualGarbage ? p.itypeExt : autoIssueType(p);
  // itypeKw: 사고 낱말 (담당자가 사건・사고로 바꿨을 때도 보이게 이슈 글이면 늘 담아 둠)
  return { itype: t, itypeKw: p && (p.isIssue || p.must) ? accidentWords(p) : [] };
}

// 응대한 곳 (화면 ui.js svcOf 와 같은 규칙): 블루핸즈 · 하이테크센터 · 카마스터(카마·영맨·딜러·영업사원·대리점 …) 중 먼저 나온 곳 · 없으면 기타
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
