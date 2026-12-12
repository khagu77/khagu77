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
export const leakText = (t) => LEAK_STRONG.test(t) || (LEAK_NEW.test(t) && LEAK_SHOW.test(t) && !LEAK_NOT.test(t) && !LEAK_LAUNCHED.test(t)) || (LEAK_NEW.test(t) && LEAK_DOC.test(t) && !LEAK_DOC_NOT.test(t));
