// 신차 유출 표현 (커뮤니티·동호회·인스타그램 공용)
//  '유출·스파이샷·위장막·테스트카'는 그대로 · '공개·포착·실물·사진' 같은 말은 '신형·풀체인지·페이스리프트' 같은 신차 말과 함께일 때만
export const LEAK_STRONG = /유출|기밀|대외\s*비|내부\s*(문건|문서|자료)|사내\s*(문건|문서|자료)|스파이\s*샷|위장\s*막|위장\s*테스트|테스트\s*(카|차량)|광고\s*촬영|촬영\s*(장|현장)|미공개|몰래\s*찍|\bleak(ed|s)?\b|\bspy\s*(shot|shots|photo|photos|pic|pics)?\b|\bspied\b|\bspotted\b|camouflag|\bcamo\b|prototype|undisguised|\bmule\b|(commercial|ad|tvc|film(ing)?|photo)\s*shoot|erlk[öo]nig|erwischt|getarnt|prototyp|foto\s*spia|muletto|camuffat|photos?\s*espion|camoufl[ée]|fotos?\s*esp[íi]a|camuflad|tarnung|تسريب|مسرب|تسربت|صور\s*تجسس|تجسسية|تمويه|مموه|نموذج\s*(اختبار|تجريبي)|قبل\s*(الكشف|الإطلاق|التدشين)/i;
export const LEAK_NEW = /신형|차세대|풀\s*체인지|페이스\s*리프트|부분\s*변경|페리|신차|\bF\/?L\b|\b[A-Z]{1,3}\d{1,2}\s*PE\b|더\s*뉴\s*(싼타페|산타페|G90)|الجديدة|الجديد|الجيل\s*الجديد|neue|nuova|nouvelle|nuevo/i;
export const LEAK_SHOW = /공개|포착|실물|사진|이미지|떴|등장|모습|찍|لأول\s*مرة|صور|يظهر|تظهر|رصد|ظهور/;
// '신형 + 실물·사진' 조합은 이미 나온 차의 시공·용품 홍보·출고 후기에도 흔해서, 그런 말이 있으면 유출로 안 봄 (예: '신형 투싼 NX5 외장 컬러 실물 비교! 썬팅 시공 후기')
export const LEAK_NOT = /후기|시공|썬팅|선팅|틴팅|\bppf\b|코팅|패키지|계약|출고|인수|시승|구매|견적|할인|프로모션|이벤트|딜러|대리점|용품|블랙박스|광택|랩핑|래핑|장착|튜닝|비교|컬러|색상|옵션|트림|가격/i;
// 출시 전 가격표·브로셔·카탈로그·제원표: 신차 말과 함께일 때만 · 공식 발표·출시 뒤 글(계약·출고·견적 등)은 빼기
//  (가격·옵션·트림은 이런 문서에 원래 들어 있는 말이라 LEAK_NOT 대신 따로 거름)
export const LEAK_DOC = /가격\s*표|브로(셔|슈어)|카탈로그|제원\s*표|사양\s*표|트림\s*표|옵션\s*표|\bbrochure\b|price\s*list/i;
export const LEAK_DOC_NOT = /공식|출시\s*(됐|되었|했|한|기념)|발표|시판|후기|계약|출고|인수|견적|할인|프로모션|이벤트|딜러|대리점|시승/;
// 이미 출시된 차의 공식 홍보 글: '신형·차세대 + 사진·실물'이 있어도 유출로 안 봄 (예: "'더 뉴 그랜저' 출시. 사진만 넘겨보셔도…")
//  '출시 앞둔·출시 예정'은 유출 글에도 흔해서 그대로 둠
export const LEAK_LAUNCHED = /(정식|공식)\s*출시|출시\s*(됐|되었|했|합니다|기념|소식)|출시\s*[.!]|판매\s*(개시|시작)|시판/;
// ── 이미 공식 공개된 차 (디자인·가격 발표·사전계약·출시 뒤) ──
//  글에 나온 현대차·제네시스 차종이 모두 공개된 차면 유출로 안 봄 (예: 디자인 공개 뒤 '싼타페 페이스리프트 주행 모습')
//  · 기밀·대외비·내부 문건은 그래도 유출 · 부분변경만 공개된 차의 '풀체인지·차세대' 글은 다음 세대라 그대로 유출로 봄
const MODELS = { 그랜저: /그랜저|grandeur/i, 쏘나타: /쏘나타|sonata/i, 아반떼: /아반떼(?!\s*n(?![a-z]|\s*라인))|avante(?!\s*n\b)|elantra(?!\s*n\b)/i, 아반떼N: /아반떼\s*n(?![a-z]|\s*라인)|cn8\s*n\b|(?:avante|elantra)\s*n\b(?!\s*line)/i, 싼타페: /싼타페|산타페|santa\s*-?\s*fe/i, 투싼: /투싼|tucson/i, 팰리세이드: /팰리세이드|palisade/i, 코나: /코나|kona/i, 캐스퍼: /캐스퍼|casper/i, 스타리아: /스타리아|staria/i, 넥쏘: /넥쏘|nexo/i, 베뉴: /베뉴|venue/i, 아이오닉5: /아이오닉\s*5|ioniq\s*5/i, 아이오닉6: /아이오닉\s*6|ioniq\s*6/i, 아이오닉9: /아이오닉\s*9|ioniq\s*9/i, G70: /(?<![a-z0-9])g70(?![0-9])/i, G80: /(?<![a-z0-9])g80(?![0-9])/i, G90: /(?<![a-z0-9])g90(?![0-9])/i, GV60: /gv60/i, GV70: /gv70/i, GV80: /gv80/i, GV90: /gv90/i };
export const revealedModels = (t) => Object.keys(MODELS).filter((m) => MODELS[m].test(t));
// 직접 적어 둔 공개 차 · 기사로 자동 기록되는 것은 status/revealed (디자인·가격 공개·사전계약 기사)
const REVEALED_SEED = { 싼타페: { at: "2026-12-01", kind: "pe" }, 그랜저: { at: "2026-12-01", kind: "pe" }, G90: { at: "2026-12-01", kind: "pe" }, 아반떼: { at: "2026-12-16", kind: "full", keep: true } };
// keep: 기간 없이 계속 공개 차로 봄 (아반떼: 기본 CN8은 이미 출시 · 담당자 확인) · 아반떼N(CN8 N)은 2027년 출시 전이라 따로 유출 감시
// 디자인·가격 공개 뒤에는 기간 제한 없이 유출로 안 봄 · 다음 단계 차(다음 부분변경·다음 세대) 글만 다시 유출로
const live = (r, now) => !!r && now >= Date.parse(r.at);
const PE_WORD = /페이스\s*리프트|부분\s*변경|페리|\bF\/?L\b|\bPE\b/i;
// '차세대 하이브리드·엔진·플랫폼 …'은 부품·기술 얘기라 다음 세대 차가 아님 (예: '더 뉴 싼타페 공개 … 차세대 하이브리드로 242마력')
const NEXT_PART = /(?:차세대|다음\s*세대)\s*(?:하이브리드|hev|phev|파워\s*트레인|엔진|모터|변속기|배터리|플랫폼|디스플레이|인포테인먼트|운영\s*체제|소프트웨어|os|커넥트|시스템|기술|램프|라이팅|조명|헤드\s*램프|브레이크|서스펜션|타이어|e-?gmp|에어백)/gi;
const noPart = (t) => String(t).replace(NEXT_PART, " ");
const nextStage = (r, t, now) => (r.kind === "pe" && NEXT_GEN.test(noPart(t))) || (r.kind !== "pe" && now - Date.parse(r.at) > 365 * 864e5 && PE_WORD.test(t));
let REVEALED = { ...REVEALED_SEED };
export const revealedNow = (now = Date.now()) => Object.keys(REVEALED).filter((m) => { return live(REVEALED[m], now); });
export const setRevealed = (m, seed = true) => { REVEALED = { ...(seed ? REVEALED_SEED : {}), ...(m || {}), ...(seed ? Object.fromEntries(Object.entries(REVEALED_SEED).filter(([, r]) => r.keep)) : {}) }; };
const LEAK_ALWAYS = /기밀|대외\s*비|내부\s*(문건|문서|자료)|사내\s*(문건|문서|자료)/;
const NEXT_GEN = /풀\s*체인지|완전\s*변경|차세대|다음\s*세대/;
export const revealedText = (t, now = Date.now()) => {
  if (LEAK_ALWAYS.test(t)) return false;
  const ms = revealedModels(t);
  if (!ms.length) return false;
  return ms.every((m) => { const r = REVEALED[m]; return live(r, now) && !nextStage(r, t, now); });
};
// 해시태그(#신차 #신형 #자동차상식 …)는 아무 글에나 붙는 꼬리표라 '신차 말 + 사진·실물' 조합 판단에서는 뺌 (예: 'GV90 실물 보면 문부터 놀람 … #신차')
const noTags = (t) => String(t).replace(/#[^\s#]+/g, " ");
// 출시 전 차의 시험차·위장 차량 목격담: '차세대·풀체인지 + 시험차·포착·목격'이면 '구매·가격·비교' 같은 말이 섞여도 유출로 봄
//  (예: '차세대 아반떼 N … 빨간 브렘보 브레이크 포착 … 현행 아반떼 N을 구매하시겠어요?') · 시승·출고 후기 같은 출시 뒤 글은 아님
export const LEAK_SPOT = /시험\s*차|테스트\s*차|위장\s*랩|포착|목격|카\s*스파팅|카\s*스팟팅/;
const NEXT_NEW = /풀\s*체인지|완전\s*변경|차세대|다음\s*세대|신형|\b[A-Z]{1,3}\d{1,2}\s*N\b/i;
const SPOT_NOT = /후기|시공|썬팅|선팅|틴팅|\bppf\b|코팅|계약|출고|인수|시승|견적|할인|프로모션|이벤트|딜러|대리점|용품|광택|랩핑|래핑|장착/i;
const leakRaw = (t) => { const u = noPart(noTags(t)); return LEAK_STRONG.test(t) || (NEXT_NEW.test(u) && LEAK_SPOT.test(u) && !SPOT_NOT.test(u.replace(/위장\s*랩핑|위장\s*래핑/g, " ")) && !LEAK_LAUNCHED.test(t)) || (LEAK_NEW.test(u) && LEAK_SHOW.test(u) && !LEAK_NOT.test(t) && !LEAK_LAUNCHED.test(t)) || (LEAK_NEW.test(u) && LEAK_DOC.test(u) && !LEAK_DOC_NOT.test(t)); };
export const leakText = (t) => leakRaw(t) && !revealedText(t);
