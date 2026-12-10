// 신차 유출 표현 (커뮤니티·동호회·인스타그램 공용)
//  '유출·스파이샷·위장막·테스트카'는 그대로 · '공개·포착·실물·사진' 같은 말은 '신형·풀체인지·페이스리프트' 같은 신차 말과 함께일 때만
export const LEAK_STRONG = /유출|스파이\s*샷|위장\s*막|위장\s*테스트|테스트\s*(카|차량)|광고\s*촬영|촬영\s*(장|현장)|미공개|몰래\s*찍|\bleak(ed|s)?\b|\bspy\s*(shot|shots|photo|photos|pic|pics)?\b|\bspied\b|\bspotted\b|camouflag|\bcamo\b|prototype|undisguised|\bmule\b|(commercial|ad|tvc|film(ing)?|photo)\s*shoot|erlk[öo]nig|erwischt|getarnt|prototyp|foto\s*spia|muletto|camuffat|photos?\s*espion|camoufl[ée]|fotos?\s*esp[íi]a|camuflad|tarnung|تسريب|مسرب|تسربت|صور\s*تجسس|تجسسية|تمويه|مموه|نموذج\s*(اختبار|تجريبي)|قبل\s*(الكشف|الإطلاق|التدشين)/i;
export const LEAK_NEW = /신형|차세대|풀\s*체인지|페이스\s*리프트|부분\s*변경|페리|신차|\bF\/?L\b|\b[A-Z]{1,3}\d{1,2}\s*PE\b|더\s*뉴\s*(싼타페|산타페|G90)|الجديدة|الجديد|الجيل\s*الجديد|neue|nuova|nouvelle|nuevo/i;
export const LEAK_SHOW = /공개|포착|실물|사진|이미지|떴|등장|모습|찍|لأول\s*مرة|صور|يظهر|تظهر|رصد|ظهور/;
export const leakText = (t) => LEAK_STRONG.test(t) || (LEAK_NEW.test(t) && LEAK_SHOW.test(t));
