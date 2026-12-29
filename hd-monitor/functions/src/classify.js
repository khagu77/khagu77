// 게시물 분류: 키워드 매칭 → 이슈 여부 · 알림 여부 · 카테고리 · 기본 성향
import { norm, matchRules, compileGroups, ruleHit, nearHit, ruleWords, asciiTokens } from "./keywords.js";
import { compileLexicon, ruleSentiment, isDefectJackpot } from "./sentiment.js";

// '무사고'·'사고 없는'·'사고이력 없음'은 사고가 아님 → 지우고 비교 (중고차 매물 글이 '사고'로 걸리던 문제)
const NO_ACCIDENT = /무사고|사고(이력|기록|경력|내역)?(없|무)|단순교환|완전무사고/g;
const INSURER_FIRE = /(삼성|메리츠|흥국|한화|롯데|db|mg|엠지|농협|kb|현대해상)화재(해상)?(보험)?|현대해상|화재보험|화재해상|화재손해|화재보장|화재특약|문화재|무형문화재|문화재단|문화재청/g; // 보험사 이름·'문화재' 속 '화재'는 화재로 안 봄

// 현대차가 아닌 '현대': 낱말 한가운데(노무현대통령·근현대 — 앞에 한글이 붙음, '범현대'는 인정) · 현대사·현대인·현대미술·현대적…
// 띄어쓰기를 지우기 전 원문에서 지움 ('현대가'·'현대는'·'현대차'처럼 뒤에 조사·차가 붙는 건 그대로 현대차로 봄)
const NOT_HYUNDAI = /(?<=[가-힣])(?<![범아])현대|현대(?=사(?![장측옥원])|인(?!증)|미술|적(?!자|재)|식(?!구)|판(?!매)|화(?!재)|문학|음악|무용|극|어(?![가-힣]*차)|물리|물(?![류가건산])|철학|시대|사회|건축)/g;
// 소설·웹툰·드라마 이야기(무림 판타지 '현대물', '현대로 와서' 등)에서는 '현대차·현대자동차'처럼 차를 콕 집은 말만 현대차로 봄
const FICTION = /무림|무협|판타지|웹소설|웹툰|회귀|빙의|환생|이세계|소설|드라마|사극|타임슬립|과거로\s*(가|돌아|간)/;
const FICTION_HD = /현대(?!\s*(차|자동차|모비스|제네시스|기아|그룹|모터))/g;
// 차종 이름이 낱말 속에 든 말 ('[리포터]'·'서포터즈'→포터, '코나투스'→코나) — 차종 판단 전에 지움
const FAKE_MODEL = /리포터|레포터|서포터|임포터|익스포터|스포터|코나투스/g;
export const stripFakeModel = (s) => String(s || "").replace(FAKE_MODEL, " ");
// 현대차 제네시스가 아닌 '제네시스' (AI 기업 제네시스네스트·Genesis Nest, 제네시스코텍스에이아이, 미국 정부 AI '제네시스 미션', 스타키 '제네시스 AI' 보청기, 임상시험 'GENESIS-IPF-3')
const NOT_GENESIS = /제네시스\s*네스트|genesis\s*nest|제네시스\s*코텍스[가-힣a-z]*|genesis\s*cortex\w*|제네시스\s*미션|genesis\s*mission|(?:제네시스|genesis)\s*ai\s*\d+(?:\s*(?:cic|ric|bte|보청기))?|genesis-[a-z]+(?:-\d+)?/gi;
// 현대차그룹이 아닌 '현대' 회사(HD현대 계열·현대백화점 계열 등): '현대'만 보고 현대차 글로 잡지 않게 지움 (예: 효성 노조 글 속 'HD현대일렉트릭')
const OTHER_HD = /hd\s*현대[가-힣a-z]*|현대\s*(?:중공업|미포(?:조선)?|삼호(?:중공업)?|일렉트릭|건설기계|두산인프라코어|인프라코어|사이트솔루션|마린솔루션|오일뱅크|백화점|아울렛|엘리베이터|해상|리바트|홈쇼핑|그린푸드|l&c|hcn|아산|상선|이지웰)/gi;
export const stripFakeHyundai = (s) => { const t = stripFakeModel(s).replace(OTHER_HD, " ").replace(NOT_GENESIS, " ").replace(NOT_HYUNDAI, " "); return FICTION.test(t) ? t.replace(FICTION_HD, " ") : t; };

// 사고 말 (카톡 제외어가 사고 자체를 겨냥한 것인지 가릴 때)
const ACC_WORD = /화재|급발진|돌진|역주행|시동|전소|폭발/;
// 노래·주가·콘텐츠 '역주행'(예: 뽐뿌 '요즘 베스티 역주행 핫하네요' — 걸그룹 노래가 다시 뜸): 차·도로 이야기가 없으면 사고 아님
//  제외어 그룹은 뉴스·자동차 커뮤니티(보배·클리앙·뽐뿌)에 안 걸려서, 모든 이슈 그룹에서 '역주행'만으로 걸린 건 여기서 뺌
const REV_POP = /가수|노래|음원|차트|멜론|뮤비|뮤직비디오|신곡|앨범|음방|음악방송|아이돌|걸그룹|보이그룹|팬덤|팬들|베스티|조회수|뷰\s*돌파|직캠|무대|컴백|드라마|예능|웹툰|영화|주가|코스피|코스닥|주식|역주행\s*(?:신화|인기|곡|중인\s*노래|각)|역주행\s*(?:이|이\s*)?(?:핫|화제|대박|떡상)/;
const REV_CAR = /음주|사고|충돌|추돌|차량|차가|차를|자동차|승용차|운전|고속도로|도로|국도|차선|경찰|블랙박스|블박|트럭|버스|택시|오토바이|톨게이트|ic|jc|나들목/i;
export const popReverse = (title, desc = "") => { const t = `${title || ""} ${desc || ""}`; return /역주행/.test(t) && REV_POP.test(t) && !REV_CAR.test(t); };
const NEWCAR_NEWS = /더\s*뉴|신형|대변신|확\s*바(꾼|뀐|꿨)|변경점|가\s*왔다|돌아온|새\s*얼굴|\d{4}\s*년형|부분\s*변경|페이스\s*리프트|풀\s*체인지|공식\s*출시|공개된|\d[\d,]*\s*만\s*원\s*(인상|인하|올|내)|(사전\s*)?계약\s*(개시|시작|돌입|접수)|사전\s*(예약|계약)|예약\s*(개시|시작|돌입|접수|판매)|판매\s*(개시|시작|돌입)|(더\s*뉴|신형|부분\s*변경|페이스\s*리프트|풀\s*체인지)[^…]{0,20}출시|\d[\d,]*\s*(천\s*)?(만\s*)?원\s*부터|시작\s*가(격)?|가격\s*(공개|확정|책정|발표|인상|인하|동결|올랐|내렸)|디자인\s*(최초\s*)?공개|최초\s*공개|월드\s*프리미어|베일\s*(을\s*)?벗/;
// 다른 회사 차가 주인공인 기사 ('싼타페 압도하는 ○○', '싼타페 잡는 …')는 빼기
const NEWCAR_NOT = /압도|잡는|잡을|대항|맞불|위협|넘보|vs|대결/i;
export function buildContext(settings) {
  return {
    settings,
    compiled: compileGroups(settings),
    lex: compileLexicon(settings.lexicon),
    favCafes: new Map((settings.favCafes || []).map((c) => [String(c.id).toLowerCase(), c])),
    // 카페 주소 ID 를 모를 때(새 카페 주소 형식 등) 카페 이름으로도 관심 동호회 확인
    favCafeNames: new Map((settings.favCafes || []).map((c) => [norm(c.name), c])),
    favYoutube: new Map((settings.favYoutube || []).map((c) => [c.id, c])),
    watchYoutube: new Map((settings.watchYoutube || []).map((c) => [c.id, c])),
    // 관심 유튜브 채널 · 관심 동호회 이름: 제목·내용에 나오면 '현대차 관련' 글로 보고 수집 (3글자 이상만 — 너무 짧은 이름은 엉뚱한 글이 걸림)
    favNames: [...(settings.favYoutube || []), ...(settings.favCafes || [])]
      .map((c) => ({ raw: String(c.name || "").trim(), n: norm(c.name) }))
      // 영문만 있는 짧은 이름(BPD 등)은 다른 글자 속에 섞여 걸리기 쉬워 5글자 이상만
      .filter((x) => x.n.length >= 3 && (/[가-힣]/.test(x.n) || x.n.length >= 5)),
    categories: settings.categories || [],
  };
}

export function categoriesFor(p, categories) {
  const out = [];
  for (const c of categories) {
    const chOk = !c.channels || c.channels.includes("*") || c.channels.includes(p.channel);
    if (!chOk) continue;
    if (c.filter === "issue" && !(p.isIssue || p.must)) continue;
    if (c.filter === "garbage" && (p.isIssue || p.must)) continue;
    if (c.fav === "cafe" && !(p.channel === "cafe" && p.fav && !p.favOut)) continue;
    if (c.fav === "youtube" && !(p.channel === "youtube" && p.fav && !p.favOut)) continue;
    out.push(c.id);
  }
  return out;
}

// item: { channel, title, desc, url, source, sourceId, postedAt, requireMatch }
// 반환: 저장할 필드(분류 결과 포함) 또는 null(제외)
// 유튜브 설명란에서 목차 줄('00:38 …', '1:02:03 …')과 ▶·■ 안내 줄, 해시태그를 뺀 본문
export function ytDescCore(desc) {
  return String(desc || "").split(/\n/).filter((l) => !/^\s*[\[(]?\d{1,2}(:\d{2}){1,2}[\])]?\s/.test(l) && !/^\s*[▶►■□●•※✔✅📌]/.test(l)).join("\n").replace(/#[^\s#]+/g, " ");
}
// 커뮤니티 제목의 현대차 관련어: 낱말 첫머리에 있어야 (띄어쓰기를 지우고 보면 '전상현 기아'→'현기', '서포터'→'포터'로 잘못 걸리던 문제)
function commTitleHit(title, rules, tk) {
  const raw = stripFakeHyundai(String(title || "")).toLowerCase();
  const nt = norm(raw);
  return rules.filter((r) => ruleHit(nt, r, tk)).some((r) => r.all.some((w) => {
    const ww = String(w).toLowerCase();
    let i = raw.indexOf(ww);
    while (i >= 0) { if (i === 0 || !/[가-힣a-z0-9]/.test(raw[i - 1])) return true; i = raw.indexOf(ww, i + 1); }
    return false;
  }));
}
// 관심 동호회 글: 이슈어가 없어도 정비 장소(블루핸즈·하이테크·정비사 …) + 고객 걱정을 흘려 넘긴 말이 같이 있으면 응대 이슈
//  예: '정비사님 정상이라니까~ 하며 부동액 조금 보충' · '셀전압 이상 없으니 그냥 타라니깐' (응대 0건으로 빠지던 문제)
const FAV_SVC_PLACE = /블루\s*핸즈|하이\s*테크|직영\s*(서비스|센터|정비|점)|서비스\s*센터|오토\s*큐|정비\s*(사|소|기사|센터|직원)|서비스\s*기사|카\s*마스터|영업\s*(사원|직원)|딜러|voc/i;
const FAV_SVC_BRUSH = /그냥\s*타\s*(라|래|랍|란|라니|라고|시라)|정상\s*이+\s*(라|래)\s*(니까|니깐|네|요|고\s*(만|하|함|해))|원래\s*(다\s*)?그렇(다|대|답|다고)|문제\s*없다고\s*(만|하|함)|이상\s*없(다|으니)\s*(고|그냥|타)|모르니\s*.{0,20}가\s*봐|가\s*보(라|래)는|알아서\s*하(라|래)|해\s*주시면\s*안\s*되나|안\s*해\s*주(더|네|고)/;
// 직원·센터 대응을 직접 탓하는 말 (issuetype.js SERVICE_BAD 중 짧은 것)
const FAV_SVC_BAD = /불친절|무성의|성의\s*(가\s*)?없|떠넘|핑계|책임\s*회피|모르쇠|과잉\s*정비|바가지|덤터기|헛걸음|오진|(수리|정비)\s*(를\s*)?(못|안)\s*해|고쳐\s*(주지|줄\s*생각)/;
export const favServiceComplaint = (t) => FAV_SVC_PLACE.test(t) && (FAV_SVC_BRUSH.test(t) || FAV_SVC_BAD.test(t));

export function classify(item, ctx) {
  // 보험사 이름 속 '화재'(삼성화재·메리츠화재·현대해상화재…)와 '화재보험'은 불이 난 이야기가 아니므로 지우고 비교
  const text = norm(`${item.title} ${item.desc || ""}`).replace(INSURER_FIRE, " ").replace(NO_ACCIDENT, " ");
  const titleText = norm(item.title).replace(INSURER_FIRE, " ").replace(NO_ACCIDENT, " ");
  const tk = asciiTokens(`${item.title} ${item.desc || ""}`);
  const excText = norm(`${item.title} ${item.desc || ""}`.replace(/#[^\s#]+/g, " ")).replace(INSURER_FIRE, " ").replace(NO_ACCIDENT, " ");
  const tkTitle = asciiTokens(item.title);
  const { compiled } = ctx;
  let fav = false;
  let chNoAlert = false; // 관심 유튜브 채널에서 '카톡 안 보냄'을 켠 채널
  let must = false;
  if (item.channel === "cafe") {
    const byId = ctx.favCafes.get(String(item.sourceId || "").toLowerCase());
    const byName = !byId && item.source ? ctx.favCafeNames?.get(norm(item.source)) : null;
    fav = !!(byId || byName);
    // 이름으로 찾았으면 통계(관심 동호회 TOP)가 모이도록 카페 주소 ID 로 맞춤
    if (byName && (!item.sourceId || String(item.sourceId).startsWith("#") || !ctx.favCafes.has(String(item.sourceId).toLowerCase()))) item.sourceId = byName.id;
  }
  if (item.channel === "youtube") {
    const y = ctx.favYoutube.get(item.sourceId);
    fav = !!y;
    must = !!(y && y.must);
    chNoAlert = !!(y && y.noAlert);
    // 수집 전용 채널(관심 아님)도 '카톡 안 보냄'을 켜면 알림만 끔
    if (!y && ctx.watchYoutube?.get(item.sourceId)?.noAlert) chNoAlert = true;
  }
  // 인스타 유출 감시 계정 글: 현대차·제네시스(영문 차명 포함) 얘기면 꼭 받을 글로 (스파이샷·광고 촬영 유출은 해외 계정이 먼저 올림)
  if (item.channel === "instagram" && item.leakWatch && HMG_ANY.test(stripFakeHyundai(`${item.title} ${item.desc || ""}`))) must = true;
  // 제외어: 카페·블로그 잡글 거르기용 — 뉴스 · 관심 유튜브 채널 · 관심 동호회 · 자동차 커뮤니티(보배·클리앙·뽐뿌) 글에는 적용하지 않음
  const exempt = fav || ["news", "bobae", "clien", "ppomppu"].includes(item.channel);
  // 유튜브 설명란의 목차(00:38 투싼 시승 …)·▶ 안내 줄(촬영·출연·협업제안)·해시태그는 제외어 비교에서 뺌 (영상 주제가 아닌 말이 걸려 빠지던 문제)
  const exSrc = item.channel === "youtube" ? `${item.title} ${ytDescCore(item.desc)}` : null;
  if (!exempt && (exSrc ? matchRules(norm(exSrc).replace(INSURER_FIRE, " ").replace(NO_ACCIDENT, " "), compiled.exclude, asciiTokens(exSrc)) : matchRules(text, compiled.exclude, tk)).length) return null;

  // 대상(현대차) 판단은 '노무현대통령' 같은 가짜 '현대'를 지운 글로
  const tText = norm(stripFakeHyundai(`${item.title} ${item.desc || ""}`)).replace(INSURER_FIRE, " ").replace(NO_ACCIDENT, " ");
  const targets = matchRules(tText, compiled.target, asciiTokens(stripFakeHyundai(`${item.title} ${item.desc || ""}`)));
  // 관심 채널·동호회 이름이 나오는 글 (예: '모트라인이랑 오토기어 영상들…')
  const favMentions = (ctx.favNames || []).filter((x) => text.includes(x.n)).map((x) => x.raw).slice(0, 5);
  // '현대차 단어 가까이' 판단용: 걸린 현대차 단어들(차종명 등)
  const tWords = [...new Set([
    ...compiled.target.filter((r) => ruleHit(text, r, tk)).flatMap((r) => [...r.all, ...(r.near || []).flat()]),
    ...(ctx.favNames || []).filter((x) => text.includes(x.n)).map((x) => x.n),
  ])];
  // '현대'·'JG'처럼 2글자 이하 단어는 뜻이 여러 개라(현대캐피탈·현대그룹…) 가까이 판단·카톡 판단에는 안 씀
  const tStrong = tWords.filter((w) => w.length >= 3);
  // '현기'는 2글자라 위에서 빠지지만 '현기차'·'흉기차'는 현대차를 가리키는 게 분명 → 카톡 판단에는 현대차 글로 봄 (예: 뽐뿌 '현기차 진짜 ㅈ된듯')
  const HMC_SLANG = /현기차|흉기차/;
  const nearTarget = (r, gap) => ruleWords(r).some((w) => tStrong.some((tw) => nearHit(text, [w, tw], gap)));
  const kw = [];
  const kwGroups = [];
  let isIssue = false;
  let alert = false;
  let alertAny = false;
  let unknownModel = false;
  const otherBrand = OTHER_BRAND_KO.some((w) => text.includes(w)) || OTHER_BRAND_EN.some((w) => tk.has?.(w) || (Array.isArray(tk) && tk.includes(w)));
  let groupSent = "";
  let titleTargets = null; // 그룹에 기본 성향을 정해 두면 (예: 커뮤니티 여론·비판 → 부정) 규칙 판단이 중립·긍정일 때 그 성향으로
  const revPop = popReverse(item.title, item.desc);
  for (const g of compiled.groups) {
    if (g.role !== "issue") continue;
    // 그룹에 적용 채널을 정해 두면 그 채널 글에만 (예: 유튜브만)
    if (Array.isArray(g.channels) && g.channels.length && !g.channels.includes(item.channel)) continue;
    if (g.requireTarget && !targets.length) continue;
    // 차종미상도 잡는 사고 그룹이라도, 현대차 단어 없이 타사 차가 나오면(예: 르노 아르카나 시동꺼짐) 이슈 아님
    if (!g.requireTarget && !targets.length && otherBrand && (g.unknownModel || /accident|^acc_/.test(g.id))) continue;
    // 제목에도 현대차 단어가 있어야 하는 채널 (예: 여론·비판 — 본문 어딘가에만 현대차가 스친 블로그 잡글 거르기)
    if (Array.isArray(g.targetInTitleCh) && g.targetInTitleCh.includes(item.channel) && !(titleTargets ??= matchRules(titleText, compiled.target, tkTitle)).length) continue;
    // 제목에서만 보는 채널 (예: 사고·화재 그룹은 블로그·카페 글이면 제목에 사고 이야기가 있어야 — 정보글 본문 속 '차량 화재' 언급 거르기)
    // 유튜브 검색으로 들어온 영상(관심 채널 아님): 제목에 현대차 관련어가 있고, 이슈어도 제목에 있어야 이슈 (설명란 긴 글 속 '위험·하자·부품' 등에 걸리지 않게)
    const ytStrict = item.channel === "youtube" && !fav && !must && !favMentions.length;
    if (ytStrict && g.requireTarget && !(titleTargets ??= matchRules(titleText, compiled.target, tkTitle)).length) continue;
    const tOnly = ytStrict || (Array.isArray(g.titleOnlyCh) && g.titleOnlyCh.includes(item.channel));
    let rules = g.parsed.filter((r) => ruleHit(tOnly ? titleText : text, r, tOnly ? tkTitle : tk));
    if (revPop) rules = rules.filter((r) => !ruleWords(r).every((w) => w === "역주행"));
    // 이슈어가 현대차 단어(차종명 등) 가까이(N글자 안)에 있을 때만 — 글 어딘가에 차종명이 스치듯 나오는 잡글 거르기
    const gap = Number(g.nearTarget) || 0;
    if (gap > 0) rules = rules.filter((r) => nearTarget(r, gap));
    // 제목에 핵심어가 있어야 하는 채널 (예: 사고 그룹의 언론 — 본문 요약에만 '화재 감지기' 같은 말이 스친 기사 거르기)
    if (Array.isArray(g.titleWordCh) && g.titleWordCh.includes(item.channel)) rules = rules.filter((r) => ruleWords(r).some((w) => titleText.includes(w)));
    const hits = rules.map((r) => r.label || r.raw);
    if (!hits.length) continue;
    // 예외 문맥어가 있으면 (예: 급발진 → 감정·멘탈) 이 그룹은 안 걸림
    // (예외어는 해시태그(#중고차 등)는 빼고 봄 — 인스타·유튜브 글 끝에 습관처럼 붙는 태그 때문에 진짜 이슈가 빠지지 않게)
    if (g.exc?.length && matchRules(excText, g.exc, tk).length && !(g.excUnless?.length && matchRules(text, g.excUnless, tk).length)) continue;
    // 필수 문맥어가 하나도 없으면 (예: 화재 → 차량·운전자·주차장) 이 그룹은 안 걸림
    //   (사고 그룹 = '차종미상' 켠 그룹은 현대차 차종이 나오면 차량 이야기로 보고 통과)
    //   (문맥어 거리를 정하면 걸린 단어와 그 글자 수 안에 있어야 함)
    if (g.ctx?.length && !(g.unknownModel && tStrong.length)) {
      const cr = g.ctx.filter((r) => ruleHit(text, r, tk));
      const cn = Number(g.contextNear) || 0;
      const ok = cn > 0 ? cr.some((c) => rules.some((r) => ruleWords(r).some((w) => ruleWords(c).some((cw) => nearHit(text, [w, cw], cn))))) : cr.length > 0;
      if (!ok) continue;
    }
    kwGroups.push(g.id);
    for (const h of hits) if (!kw.includes(h)) kw.push(h);
    if (g.issue) isIssue = true;
    if (g.alert) alert = true;
    // 차종미상도 카톡: true = 모든 채널 · ["news"] 처럼 채널 목록 = 그 채널만
    if (g.alert && (g.alertNoTarget === true || (Array.isArray(g.alertNoTarget) && g.alertNoTarget.includes(item.channel)))) alertAny = true;
    if (g.unknownModel) unknownModel = true;
    if (g.sentiment && !groupSent) groupSent = g.sentiment;
  }

  // 게시판 목록·관심 유튜브처럼 검색어 없이 가져온 글은 현대차 관련어·이슈어·관심 이름이 있어야 저장
  // 관심 유튜브 채널 영상은 현대차 차종·브랜드 이름(3글자 이상)이 제목·설명에 나오면 이슈어가 없어도 이슈로 (관심 유튜브에 모두 보이게)
  if (item.channel === "youtube" && fav && !isIssue && tStrong.length && ctx.settings?.collect?.favYtTargetIssue !== false) {
    isIssue = true;
    kwGroups.push("fav_target");
  }
  // 자동차 커뮤니티(보배·클리앙·뽐뿌): 제목에 현대차 관련어(현대·현기·제네시스·차종 등)가 있으면 이슈어가 없어도 이슈
  //  (차 게시판에서 '현대'는 거의 현대차 · '현대가 살아남기 위해선..' 같은 여론 글이 가비지로 빠져 담당자가 매번 옮기던 문제)
  //  카톡은 이 글도 AI가 '부정'·'단순비난'으로 본 것만 (알림 쪽 성향 거르기)
  let commTitle = false;
  if (!isIssue && ["bobae", "clien", "ppomppu"].includes(item.channel) && ctx.settings?.collect?.communityTitleIssue !== false
    && commTitleHit(item.title, compiled.target, tkTitle)) {
    isIssue = true;
    alert = true;
    commTitle = true;
    kwGroups.push("comm_title");
  }
  // 언론 신차 소식(계약 개시·판매 돌입·○○만원부터·가격 공개·디자인 공개): 제목에 현대차·제네시스 차종이 있으면 이슈어가 없어도 이슈
  //  (예: '현대차 더 뉴 싼타페 계약 개시…3856만원부터' — '사전계약·가격 공개' 말이 없어 가비지로 빠지던 문제)
  if (!isIssue && item.channel === "news" && NEWCAR_NEWS.test(item.title || "") && textModel(item.title) && !NEWCAR_NOT.test(item.title || "")) {
    isIssue = true;
    const w = (String(item.title).match(NEWCAR_NEWS) || [""])[0].trim();
    if (w && !kw.includes(w)) kw.push(w);
    kwGroups.push("newcar");
  }
  // 유튜브 분석 시스템이 수집한 영상(동기화): 그 시스템은 태그까지 보고 거르므로 제목·설명에 현대차 말이 없어도 저장하고 이슈로 봄
  //  (카톡은 원래 기준대로 — 이슈어·현대차 관련어가 있을 때만)
  const ytSys = item.channel === "youtube" && !!item.ytSys;
  if (ytSys) isIssue = true;
  if (item.requireMatch && !ytSys && !must && !targets.length && !kw.length && !favMentions.length) return null;
  // 블로그 가비지는 차종·브랜드명(3글자 이상 · 코나·포터·베뉴 포함)이 있을 때만 저장 (맛집·광택·부동산 글 등으로 쓰기·읽기 사용량이 커서)
  if (item.channel === "blog" && !isIssue && !must && !fav && !favMentions.length
    && !tStrong.length && !tWords.some((w) => ["코나", "포터", "베뉴"].includes(w))) return null;
  // '현대'로 검색돼 들어왔지만 현대차 글이 아닌 것 (압구정 현대아파트·현대건설·현대판 …): 현대차 관련어·이슈어·관심 표시가 하나도 없으면 저장 안 함
  if (!ytSys && !must && !fav && !targets.length && !kw.length && !favMentions.length && /현대/.test(text)) return null;
  // 유튜브 검색으로 들어왔지만 현대차 관련어·이슈어가 하나도 없는 영상 (성경 'Genesis'·게임·해외 'Hyundai' 굴착기 등): 저장 안 함 (관심 채널 영상은 그대로)
  if (!ytSys && item.channel === "youtube" && !must && !fav && !targets.length && !kw.length && !favMentions.length) return null;
  // 유튜브 검색으로 들어온 해외 영상 (제목·설명에 한글이 전혀 없음 · 예: NFL 선수 'Porter'): 저장 안 함 (관심 채널 영상은 그대로)
  if (!ytSys && item.channel === "youtube" && !must && !fav && !favMentions.length && !/[가-힣]/.test(`${item.title} ${item.desc || ""}`)) return null;

  // 증시·주식 단순 정보 글 (주가·관련주·특징주·시황·오늘의 시장 …)은 이슈로 보지 않음
  // 예외: 제목에 리콜·화재·결함 같은 품질 이슈어가 있거나, '현대차 주가 하락'처럼 현대차·제네시스 주가가 떨어졌다는 내용
  if (isIssue && !must && STOCK_RE.test(item.title || "") && !REAL_ISSUE_RE.test(item.title || "") && !HMC_DROP_RE.test(item.title || "")) isIssue = false;
  // 관심 동호회 글: 이슈어가 없어도 정비 장소 + 응대 불만(정상이라니까 · 그냥 타라 …)이 같이 있으면 응대 이슈 (issuetype.js)
  if (!isIssue && item.channel === "cafe" && fav && favServiceComplaint(`${item.title || ""} ${String(item.desc || "").slice(0, 1500)}`)) {
    isIssue = true;
    kwGroups.push("fav_service");
  }
  // 동호회 일상 글(가입인사·출석체크·등업 신청·인사만 있는 제목)은 이슈가 아님 — 제목에 사고·결함 같은 품질 이슈어가 있으면 그대로
  const routine = item.channel === "cafe" && !must && cafeRoutine(item.title) && !REAL_ISSUE_RE.test(item.title || "");
  if (routine) { isIssue = false; alert = false; }
  // 관심 동호회 게시판 목록에서 직접 읽은 글: 이슈 글만 저장 (일상 글까지 저장하면 쓰기가 크게 늘어남)
  if (item.favList && !isIssue && !must) return null;
  // 카톡 발송 제외어(제목·내용)에 걸리면 알림만 끔
  //  단, 언론 사고 기사(화재·돌진·역주행·급발진·시동꺼짐 그룹에 걸림)는 '도주'·'정부' 같은 일반 제외어로 빠지지 않게 —
  //  제외어 자체에 사고 말이 들어 있는 것(예: '화재*소화 장비' — 소화 장비 신제품 기사)만 적용 (대구 음주 역주행 '도주' 기사가 모두 빠지던 문제)
  let noAlert = matchRules(text, compiled.noalert || [], tk);
  if (noAlert.length && item.channel === "news" && kwGroups.some((id) => /^acc_|^accident$/.test(id))) noAlert = noAlert.filter((w) => ACC_WORD.test(w));
  const out = {
    targets: [...targets, ...favMentions.filter((m) => !targets.includes(m)).map((m) => `관심: ${m}`)].slice(0, 10),
    kw: kw.slice(0, 20),
    kwGroups,
    isIssue: isIssue || must, // 필수 수집 채널 글도 이슈 (통계·목록·서버 거르기가 같은 기준)
    // 현대차 관련어(또는 관심 채널·동호회 이름)가 없는 글은 카톡을 보내지 않음 (설정에서 끌 수 있음 · 필수 수집 채널은 예외)
    // 그룹에 '현대차 단어 없어도 카톡'을 켜 두면 차종미상 사고 글도 알림
    // 필수 수집 채널(예: 인싸케이)은 카톡 발송 제외어와 관계없이 무조건 알림 ('카톡 안 보냄'을 켠 경우만 빼고)
    alert: must ? !chNoAlert : (alert || must) && !chNoAlert && !noAlert.length && (must || alertAny || commTitle || ctx.settings?.alert?.requireTarget === false || tStrong.length > 0 || HMC_SLANG.test(text) || favMentions.length > 0),
    // 사고·화재 그룹에 걸렸는데 현대차 차종이 안 나오면 '차종미상'
    ...(unknownModel && !tStrong.length && !favMentions.length ? { unknownModel: true } : {}),
    fav,
    must,
    sentiment: (() => { const r = ruleSentiment(`${item.title} ${item.desc || ""}`, ctx.lex); if (isDefectJackpot(item) && r !== "abuse") return "neg"; return groupSent && (r === "neu" || r === "pos") ? groupSent : r; })(),
    sentimentBy: "rule",
    ...(noAlert.length ? { noAlert: noAlert.slice(0, 3) } : {}),
  };
  // 중고차·렌트·리스·화물차 채널(자동 추적)은 카톡이 갈 만큼 심각한 이슈 영상만 저장
  if (item.strict && !out.alert && !must) return null;
  out.cats = categoriesFor({ ...out, channel: item.channel }, ctx.categories);
  return out;
}

// 동호회 일상 글 제목: 가입인사·출석체크·등업 신청·자기소개, 또는 인사말만 있는 제목 ('안녕하세요~', '반갑습니다 신입입니다')
const CAFE_ROUTINE = /가입\s*인사|가입\s*(했|하였)(습니다|어요|네요)|가입\s*(신고|합니다|드려요|드립니다)|등업|(출석|출근|퇴근)\s*(체크|부|합니다|해요|완료|도장|인증)|출첵|퇴첵|첫\s*인사|인사\s*(드립니다|드려요|올립니다|올려요)|자기\s*소개|신입\s*(회원\s*)?(인사|입니다|이에요)/;
const GREET_ONLY = /^[\s!~.^ㅎㅋ♡❤,:)(\-]*((안녕하세요|안녕하십니까|안녕하셔요|반갑습니다|반가워요|처음\s*뵙겠습니다|잘\s*부탁\s*(드립니다|드려요|해요)|좋은\s*(아침|하루)\s*(입니다|되세요)?|하이)[\s!~.^ㅎㅋ♡❤,:)(\-]*)+$/;
export const cafeRoutine = (title) => { const t = String(title || "").trim(); return CAFE_ROUTINE.test(t) || GREET_ONLY.test(t); };
// 비유로 쓴 '폭발' (관심 폭발 · 인기 폭발 · 폭발적 · 폭발적인 성능 …) — 차량 폭발 사고가 아님
export const FIG_BOOM = /(관심|인기|반응|문의|주문|계약|수요|분노|댓글|조회\s*수?|판매|예약|화제|사랑|웃음|감성|매력|성능|출력|토크|가속|공감|호응|열기|기대|조회|접속|트래픽|구매욕|물욕|텐션|흥|인싸력|존재감|가성비)\s*(이|가|은|는|도|이\s*나|에)?\s*(대\s*)?폭발|폭발\s*적|폭발\s*력|폭발\s*(하는|한|할)\s*(인기|관심|반응|성능|가속|출력|매력|수요)/g;
export const noFigBoom = (t) => String(t || "").replace(FIG_BOOM, " ");
// 차량 안전 이슈 종류 (대시보드 '차량 안전 이슈 추이' 통계·목록 거르기에 같이 씀)
export function safeKinds(p) {
  // 걸린 키워드가 '폭발'뿐인데 글에서는 비유(관심 폭발 등)로만 쓰였으면 '폭발'은 빼고 봄
  const title = noFigBoom(p.title);
  const kw = (p.kw || []).filter((k) => !/폭발/.test(k) || /폭발/.test(noFigBoom(`${p.title || ""} ${p.desc || ""}`)));
  const t = `${kw.join(" ")} ${title}`;
  const out = [];
  if (/화재|불이\s?나|불길|불타|불났|전소|폭발/.test(t)) out.push("fire");
  if (/급발진|돌진/.test(t)) out.push("sudden");
  if (/시동\s?(이\s?)?꺼|시동꺼짐|시동\s?불량|시동\s?안\s?걸/.test(t)) out.push("stall");
  return out;
}

// 글의 대표 차종 (지역별 차종 통계용): 현대차 관련어 중 브랜드 이름이 아닌 첫 단어 (예: 팰리세이드 · G80) · 없으면 '차종 미상'
const BRAND_WORDS = new Set(["현대", "현대차", "현대자동차", "현대모터스", "현차", "현기", "현기차", "hyundai", "제네시스", "genesis", "현대차그룹", "현대자동차그룹"]);
// 타사(기아 포함) 브랜드·차종 — 현대차 단어 없이 이것만 나오면 차종미상 사고로 보지 않음 (흔한 낱말과 겹치는 레이·모닝·스파크 등은 뺌)
const OTHER_BRAND_KO = ["기아", "스포티지", "쏘렌토", "카니발", "셀토스", "르노", "아르카나", "콜레오스", "쉐보레", "트레일블레이저", "트랙스", "말리부", "케이지모빌리티", "kg모빌리티", "쌍용", "토레스", "티볼리", "렉스턴", "코란도", "테슬라", "벤츠", "아우디", "폭스바겐", "볼보", "토요타", "도요타", "렉서스", "혼다", "닛산", "포르쉐", "람보르기니", "페라리", "랜드로버", "재규어", "마세라티", "지프", "링컨", "캐딜락", "푸조", "비야디"];
const OTHER_BRAND_EN = ["kia", "k3", "k5", "k8", "k9", "ev3", "ev6", "ev9", "renault", "arkana", "qm6", "xm3", "sm6", "chevrolet", "tesla", "bmw", "benz", "audi", "volkswagen", "vw", "volvo", "toyota", "lexus", "honda", "nissan", "porsche", "byd", "ford", "jeep", "mini"];
// 같은 차종 다른 표기 → 하나로
const MODEL_ALIAS = {
  펠리세이드: "팰리세이드", 팰리: "팰리세이드", 펠리: "팰리세이드", 싼타패: "싼타페", 산타페: "싼타페", 그랜져: "그랜저", 쏘나다: "쏘나타", 소나타: "쏘나타",
  아반테: "아반떼", 투산: "투싼", 넥소: "넥쏘", 스타랙스: "스타렉스", 캐스퍼일렉트릭: "캐스퍼 EV", 코나일렉트릭: "코나 EV", 포터일렉트릭: "포터 EV", 스타리아일렉트릭: "스타리아 EV",
  // 코드명 → 차명 (지역별 차종에서 같은 차가 둘로 나뉘지 않게)
  // 표기 규칙: 코드명 뒤 EV = 일렉트릭·전기차·전동화 모델(별도 차종 ○○ EV) · PE = 페이스리프트(부분변경, 같은 차종) · 예: GN7 PE = 그랜저 부분변경, US4 EV = 스타리아 EV · 세대: 투싼 NX5 = 2026년 10월 신형(풀체인지), NX4 = 이전 · 부분변경 예정: 싼타페 MX5 PE = '더 뉴 싼타페'(2026-12-09 디자인 공개), G90 RS4 PE = '더 뉴 G90'(2026-12-10 디자인 공개) — 둘 다 아직 출시·출고 전 · XRT = 오프로드 트림(별도 모델): 투싼 NX5·팰리세이드 LX3에 있고 싼타페 MX5 PE에도 나올 예정 — 차종은 그대로(예: '팰리세이드 XRT' → 팰리세이드) 모델 (둘 다 차종은 투싼)
  DN8: "쏘나타", LF: "쏘나타", YF: "쏘나타", NF: "쏘나타", CN7: "아반떼", CN8: "아반떼", AD: "아반떼", MD: "아반떼",
  GN7: "그랜저", IG: "그랜저", HG: "그랜저", LX2: "팰리세이드", LX3: "팰리세이드", MX5: "싼타페", TM: "싼타페", DM: "싼타페",
  NX4: "투싼", NX5: "투싼", SX2: "코나", OS: "코나", NE: "아이오닉5", CE: "아이오닉6", ME: "아이오닉9", NE1: "아이오닉5", CE1: "아이오닉6",
  US4: "스타리아", AX1: "캐스퍼", HR: "포터", FE: "넥쏘", NH2: "넥쏘", QX: "베뉴",
  RG3: "G80", DH: "G80", RS4: "G90", HI: "G90", JX1: "GV80", JX2: "GV80", JK1: "GV70", JK2: "GV70", JW1: "GV60", IK: "G70",
  JG: "GV90", JX: "GV80", JK: "GV70", JW: "GV60", ME1: "아이오닉9", AX: "캐스퍼",
};
// 아이오닉 세부 구분: 5·6·9 · 5 N·6 N · AE는 확실할 때만 · 숫자를 못 찾으면 '아이오닉(모델 미상)' — 제목·설명에서 찾음
// 띄어쓰기는 살려서 봄: '아이오닉5 20일'을 붙이면 '아이오닉520일'이 돼 5를 놓침 · '아이오닉 5'처럼 띄운 것도 인정
// 'N'은 영문 N 또는 '엔'(엔진·엔카 등은 제외) · 'N라인(N Line)'은 일반 트림이라 N 아님
function ioniqOf(p, m) {
  const t = String(`${p.title || ""} ${p.desc || ""}`).toLowerCase().replace(/\s+/g, " ");
  for (const n of ["5", "6", "9"]) if (new RegExp(`(아이오닉|ioniq)\\s?${n}\\s?(n(?![a-z0-9]|\\s?(라인|line))|엔(?![진카트지]|\\s?라인))`).test(t)) return `아이오닉${n} N`;
  const d = /^(아이오닉|IONIQ)\s*(\d)/i.exec(m)?.[2] || /(아이오닉|ioniq)\s?([569])(?![0-9a-z])/.exec(t)?.[2];
  if (d && "569".includes(d)) return `아이오닉${d}`;
  // AE(2016~2022 구형)는 확실한 표시가 있을 때만: 아이오닉 일렉트릭·하이브리드·플러그인, 더 뉴 아이오닉, 더 뉴 일렉트릭, AE (일릭트릭 같은 오타 포함)
  const z = t.replace(/\s+/g, "");
  if (/(아이오닉|ioniq)(일렉트릭|일릭트릭|일렉|하이브리드|hev|phev|플러그인|electric|hybrid|plug)|(일렉트릭|일릭트릭|하이브리드)아이오닉|더뉴(아이오닉|일렉트릭|일릭트릭)|(?<![a-z0-9])ae(?![a-z0-9])/.test(z) || /(?<![a-z0-9])ae(?![a-z0-9])/.test(t)) return "아이오닉(AE)";
  return "아이오닉(모델 미상)";
}
// 증시·주식 단순 정보 글 판별 (제목)
// 현대차·제네시스 언급 (한글·영문 차명 · 해시태그 포함)
export const HMG_ANY = /현대|제네시스|hyundai|genesis|\bhmg\b|ioniq|아이오닉|palisade|팰리세이드|santa\s*-?\s*fe|싼타페|tucson|투싼|sonata|쏘나타|elantra|avante|아반떼|grandeur|그랜저|azera|kona|코나|casper|캐스퍼|staria|스타리아|nexo|넥쏘|venue|베뉴|creta|alcazar|\bi10\b|\bi20\b|\bi30\b|bayon|inster|insteroid|\bgv60\b|\bgv70\b|\bgv80\b|\bgv90\b|\bg70\b|\bg80\b|\bg90\b|magma|마그마|포터|porter|xcient|엑시언트|\bxrt\b|هيونداي|هونداي|هيونداى|جينيسيس|جنسيس|باليسيد|سانتافي|سانتا\s*في|توسان|سوناتا|النترا|إلنترا|أزيرا|ازيرا|كونا|ستاريا|كريتا|أيونيك|ايونيك/i;
const STOCK_RE = /주가|증시|코스피|코스닥|나스닥|관련주|수혜주|테마주|특징주|대장주|시황|목표가|종목|상한가|하한가|급등주|주식|증권|매수|매도|순매수|순매도|시가총액|투자의견|장마감|개장|모닝브리핑|경제\s*뉴스|주요\s*뉴스|뉴스\s*브리핑|적립식|오늘의\s*(증시|시장)|시장\s*(지표|동향|요약|브리핑|정리)|마감\s*시황|장\s*마감/;
const REAL_ISSUE_RE = /리콜|무상수리|결함|화재|불나|불이|급발진|돌진|누유|누수|고장|시동꺼짐|사망|부상|사고/;
const HMC_DROP_RE = /(현대차|현대자동차|제네시스|현대\s*모비스|현대오토에버).{0,40}(하락|급락|폭락|약세|추락|떨어|빠졌|빠진|곤두박질|하한가|반납|신저가|부진|악재)/;
// 실제 차종 이름 (차종 칸에는 이것만 · 하이테크센터·블루핸즈 같은 정비소·브랜드 이름은 건너뜀)
const MODEL_NAMES = ["그랜저", "쏘나타", "아반떼", "싼타페", "팰리세이드", "투싼", "코나", "베뉴", "캐스퍼", "캐스퍼 일렉트릭", "스타리아", "스타렉스", "포터", "마이티", "카운티", "쏠라티", "넥쏘", "엑센트", "벨로스터", "i30", "아이오닉",
  "ST1", "i40", "베라크루즈", "맥스크루즈", "에쿠스", "파비스", "엑시언트", "뉴파워트럭", "에어로타운", "에어로시티", "일렉시티", "유니버스",
  "G70", "G80", "G90", "GV60", "GV70", "GV80", "GV90", "EQ900"];
const MODEL_SET = new Set([...MODEL_NAMES, "캐스퍼 EV", "코나 EV", "포터 EV", "스타리아 EV"].map((x) => x.replace(/\s+/g, "").toUpperCase()));
// EV(전동화) 모델이 따로 있는 차종: 제목·설명에 'EV·일렉트릭·Electric·전기차·전동화'가 차 이름 바로 뒤에 붙으면 '○○ EV'
const EV_BASE = ["스타리아", "캐스퍼", "코나", "포터", "G80", "GV70", "카운티"];
// 상용차 파생 모델 (현대차 사이트 트럭·버스 분류 그대로): 수소전기트럭·수소전기버스·이층버스·타운·모바일 오피스
function cvOf(p, m) {
  const t = String(`${p.title || ""} ${p.desc || ""}`).replace(/\s+/g, "");
  if (m === "엑시언트" && /엑시언트(fcev|수소)|수소(전기)?트럭/i.test(t)) return "엑시언트 수소전기트럭";
  if (m === "일렉시티") {
    if (/일렉시티타운/.test(t)) return "일렉시티 타운";
    if (/일렉시티(이층|2층|더블데커)|이층버스|2층버스/.test(t)) return "일렉시티 이층버스";
    if (/일렉시티(fcev|수소)|수소(전기)?버스/i.test(t)) return "일렉시티 수소전기버스";
  }
  if (m === "유니버스") {
    if (/유니버스모바일오피스|모바일오피스/.test(t)) return "유니버스 모바일 오피스";
    if (/유니버스(fcev|수소)|수소(전기)?버스/i.test(t)) return "유니버스 수소전기버스";
  }
  return m;
}
function evOf(p, m) {
  m = cvOf(p, m);
  if (/ EV$/.test(m) || !EV_BASE.includes(m)) return m;
  const t = String(`${p.source || ""} ${p.title || ""} ${p.desc || ""}`).toLowerCase().replace(/\s+/g, "");
  const k = m.toLowerCase();
  return new RegExp(`${k}(2)?(ev|일렉트릭|electric|전기차|전동화|electrified)`).test(t) ? `${m} EV` : m;
}
export const asModel = (w) => {
  const name = (/^[a-z0-9 -]+$/i.test(w) ? w.toUpperCase() : w).replace(/[.~*/[\]]/g, " ").replace(/\s+/g, "");
  // 'GN7 PE'·'MX5PE'·'US4 EV' 같은 코드명 + 부분변경(PE·FL)/EV 표시는 코드명만 보고 차명으로
  const code = name.match(/^([A-Z]{1,3}\d{0,2})(PE|FL|EV|N)?$/);
  const m0 = MODEL_ALIAS[name] || (code && MODEL_ALIAS[code[1]]) || name;
  const m = code?.[2] === "EV" && EV_BASE.includes(m0) ? `${m0} EV` : m0;
  if (/^(아이오닉|IONIQ)/i.test(m)) return m;
  if (MODEL_SET.has(m.replace(/\s+/g, "").toUpperCase())) return m;
  return null;
};
// 타사(기아 포함) 차 이름이 제목·설명에 있는지 — 영문은 단어 경계로 (mini·vw 등이 다른 단어에 섞여 잡히지 않게)
const OTHER_MODEL_KO = [...OTHER_BRAND_KO, "니로", "모하비", "타스만", "봉고"];
const OTHER_MODEL_EN = [...OTHER_BRAND_EN, "ev2", "ev4", "ev5", "pv5"];
export function otherBrandIn(p) {
  const t = String(`${p.title || ""} ${p.desc || ""}`).toLowerCase();
  if (OTHER_MODEL_KO.some((w) => t.includes(w))) return true;
  return OTHER_MODEL_EN.some((w) => new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`).test(t));
}
// 대표 차종 · 타사 차 글이면 null (지역별 차종 통계에서 뺌)
// 동호회 닉네임에서 보유 차량 (예: '싼타페MX5_수원' → 싼타페, '대구팰리' → 팰리세이드, 'GN7하브' → 그랜저)
//  영문 코드명(IG·DM·GN7 …)은 앞뒤에 다른 영문자가 없을 때만 (TIGER 속 IG 같은 오인 방지) · 가장 긴 이름부터
// 줄임말: 아5·아6·아9 = 아이오닉5·6·9 — 붙여 쓴 것만 · 앞에 한글·영문·숫자가 붙지 않고 뒤에 숫자·단위가 오지 않을 때 (예: '아5분', '하아5' 오인 방지)
const IONIQ_SHORT = /(?:^|[^가-힣A-Za-z0-9])아([569])(?![0-9.,]|\s?(?:분|시|초|년|월|일|만|천|백|개|명|번|살|등|위|키로|km|%|퍼|배|대|층|호|회|권|장|주|시간))/i;
export const ioniqShort = (t) => { const m = String(t || "").match(IONIQ_SHORT); return m ? `아이오닉${m[1]}` : null; };
let NICK_KEYS = null;
export function nickModel(nick) {
  // '싼타 Fe'·'산타FE'·'Santa Fe' 처럼 띄어 쓰거나 영문을 섞은 싼타페
  const t = String(nick || "").toUpperCase().replace(/(싼|산)타\s*(FE|페)|SANTA\s*-?\s*FE/g, "싼타페").replace(/\s+/g, "");
  if (!t) return null;
  NICK_KEYS ||= [...new Set([...MODEL_NAMES, ...Object.keys(MODEL_ALIAS), "아이오닉5", "아이오닉6", "아이오닉9"])].map((k) => k.replace(/\s+/g, "").toUpperCase()).sort((a, b) => b.length - a.length);
  for (const k of NICK_KEYS) {
    const i = t.indexOf(k);
    if (i < 0) continue;
    if (/^[A-Z0-9]+$/.test(k) && (/[A-Z]/.test(t[i - 1] || "") || /[A-Z]/.test(t[i + k.length] || ""))) continue;
    // 숫자 없는 영문 두세 글자 코드명(FE·IG·DM·HR 등)은 닉네임에선 다른 뜻이 많아 안 씀 (예: '경기CS싼타 Fe'의 FE → 넥쏘 오인)
    if (/^[A-Z]+$/.test(k) && k.length <= 3) continue;
    const m = asModel(k);
    if (m) return m;
  }
  return ioniqShort(nick);
}
// 글(제목·본문)에 적힌 현대차 차종 이름 찾기 — 현대차 관련 기본어에 없는 차종(유니버스·마이티 등)도 (예: '유니버스2022년식 닐링스위치' → 유니버스)
//  영문(G90 등)은 앞뒤에 다른 영문자·숫자가 없을 때만 · 두 글자 한글 이름(포터·코나 등)은 앞에 한글이 붙지 않을 때만 (리포터·코나투스 오인 방지)
export function textModel(text) {
  const t = String(text || "");
  const up = t.toUpperCase();
  let best = null;
  for (const n of MODEL_NAMES) {
    const k = n.toUpperCase();
    let i = up.indexOf(k);
    while (i >= 0) {
      const prev = up[i - 1] || "", next = up[i + k.length] || "";
      const ok = /^[A-Z0-9 ]+$/.test(k) ? !/[A-Z0-9]/.test(prev) && !/[A-Z]/.test(next) : k.length >= 3 || !/[가-힣]/.test(prev);
      if (ok) { if (!best || i < best.i) best = { i, n }; break; }
      i = up.indexOf(k, i + 1);
    }
  }
  if (!best) return ioniqShort(t);
  const m = asModel(best.n);
  return m ? evOf({ title: t }, m) : null;
}
export function modelOf(p) {
  for (const t of p.targets || []) {
    const w = String(t).replace(/^관심:\s*/, "").trim();
    if (!w || /[*~!]/.test(w) || BRAND_WORDS.has(w.toLowerCase()) || /^관심/.test(String(t))) continue;
    const m = asModel(w);
    // 글에는 없는 차종(동호회 이름 등에서 붙은 것)인데 타사 차가 적혀 있으면 그 차종으로 보지 않음
    if (m && otherBrandIn(p) && !norm(`${p.title || ""} ${p.desc || ""}`).includes(norm(w))) continue;
    if (m) return (/^(아이오닉|IONIQ)/i.test(m) ? ioniqOf(p, m) : evOf(p, m)).slice(0, 30);
  }
  // 글에 현대차 차종이 없는데 타사(기아 포함) 차가 적혀 있으면 차종 통계에서 뺌 (동호회 이름으로 짐작하지 않음)
  if (otherBrandIn(p)) return null;
  // 글에 차종이 없으면 동호회·채널 이름에서 (예: '더뉴 그랜저 공식 동호회' → 그랜저) — 이름에 차종이 하나뿐일 때만 (단일 차종 동호회 · 화면의 B 배지와 같음)
  return sourceModel(p, true) || "차종 미상";
}

// 동호회·채널 이름에 든 차종 (예: '그랜저리더스클럽' → 그랜저) · one: 이름에 차종이 딱 하나일 때만
export function sourceModel(p, one = false) {
  const src = stripFakeModel(p.source).replace(/\s+/g, "").toUpperCase();
  if (!src) return null;
  // 이름에 나온 차종들 (긴 이름부터 · 겹친 자리는 한 번만 · 별칭은 원래 이름으로) → 처음 나온 차종이 대표
  const names = MODEL_NAMES.map((x) => x.replace(/\s+/g, "")).sort((a, b) => b.length - a.length);
  const keys = [...names.map((x) => [x.toUpperCase(), MODEL_ALIAS[x] || x]), ...Object.keys(MODEL_ALIAS).filter((k) => k.length >= 3).map((k) => [k.toUpperCase(), MODEL_ALIAS[k]])].sort((a, b) => b[0].length - a[0].length);
  const taken = new Array(src.length).fill(false), found = new Map();
  for (const [k, m] of keys) {
    for (let i = src.indexOf(k); i >= 0; i = src.indexOf(k, i + 1)) {
      if (taken.slice(i, i + k.length).some(Boolean)) continue;
      for (let j = i; j < i + k.length; j++) taken[j] = true;
      // '아이오닉5'·'아이오닉6'은 다른 차종으로 셈 (차종 목록엔 '아이오닉'만 있음)
      const mm = /^아이오닉$/.test(m) && /[0-9]/.test(src[i + k.length] || "") ? `${m}${src[i + k.length]}` : m;
      const f = found.get(mm) || { m, at: i, n: 0 };
      f.at = Math.min(f.at, i); f.n++; found.set(mm, f);
    }
  }
  if (!found.size) return null;
  const list = [...found.values()].sort((a, b) => a.at - b.at);
  let hit = list[0].m;
  // 대괄호 앞 본 이름에 차종이 둘 이상이면(예: '스타리아 EV & ST1 전기차 EV 동호회 [스타리아 전기차 카페]') 여러 차종 동호회 → 글 내용으로만
  const cut = src.search(/[\[【(]/);
  if (one && cut > 0 && list.filter((x) => x.at < cut).length > 1) return null;
  if (one && list.length > 1) {
    // 다른 차종 이름이 또 있으면(예: '아반떼·쏘나타 클럽') 짐작하지 않음
    //  단 한 차종이 이름에 여러 번 나오고 다른 차종보다 많으면 그 차종 동호회 (예: '★제네시스 GV80 공식동호회[GV80멤버스]페이스리프트 쿠페 GV70' → GV80)
    const top = [...list].sort((a, b) => b.n - a.n || a.at - b.at)[0];
    //  차종이 셋 이상 나오면(예: 'N Club _ 벨로스터N_코나N_아반떼N_아이오닉5N') 여러 차종 동호회로 봄
    if (list.length > 2 || top.n < 2 || list.some((x) => x !== top && x.n >= top.n)) return null;
    hit = top.m;
  }
  return /^아이오닉/.test(hit) ? ioniqOf({ ...p, title: `${p.source} ${p.title || ""}` }, hit) : evOf(p, hit);
}

// 글(제목·설명)에 이름이 직접 나온 현대차 차종들 (카톡 알림 '[ 차종 : … ]' · 동호회·채널 이름으로 짐작한 건 뺌 · 타사 차 글이면 없음)
export function modelsIn(p, max = 3) {
  const text = norm(stripFakeModel(`${p.title || ""} ${p.desc || ""}`));
  const out = [];
  for (const t of p.targets || []) {
    const w = String(t).replace(/^관심:\s*/, "").trim();
    if (!w || /[*~!]/.test(w) || BRAND_WORDS.has(w.toLowerCase()) || /^관심/.test(String(t))) continue;
    if (!text.includes(w.toLowerCase().replace(/\s+/g, ""))) continue;
    const m0 = asModel(w);
    if (!m0) continue;
    const m = (/^(아이오닉|IONIQ)/i.test(m0) ? ioniqOf(p, m0) : evOf(p, m0)).slice(0, 30);
    if (!out.includes(m)) out.push(m);
    // (모두 모은 뒤 글에 먼저 나온 순서로 자름)
  }
  // 아5·아6·아9 (현대차 관련 기본어에는 없어도 글에 이렇게 쓰는 사람이 많음)
  if (out.length < max) { const io = ioniqShort(`${p.title || ""} ${p.desc || ""}`); if (io && !out.some((m) => m.startsWith("아이오닉"))) out.push(io); }
  // 제네시스 차명(G70~GV90·EQ900)은 대상 키워드에 없어도 글에 그대로 나오면 차종으로 (예: GV90 — 대상 키워드엔 GV80까지만)
  const raw = `${p.title || ""} ${p.desc || ""}`;
  for (const g of GEN_CODES) if (!out.includes(g) && new RegExp(`(^|[^a-z0-9])${g}(?![0-9])`, "i").test(raw)) out.push(g);
  // 글에 먼저 나온 차종부터 (제목 '제네시스 GV90 … GV80·EX90 비교' → GV90)
  const pos = (m) => { const i = raw.toLowerCase().replace(/\s+/g, "").indexOf(String(m).replace(/\s*(EV|\(.*\))$/i, "").toLowerCase().replace(/\s+/g, "")); return i < 0 ? 1e9 : i; };
  return out.map((m, i) => [m, pos(m), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]).slice(0, max);
}
const GEN_CODES = ["GV90", "GV80", "GV70", "GV60", "G90", "G80", "G70", "EQ900"];
