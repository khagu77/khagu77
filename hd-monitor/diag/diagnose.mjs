// 사용자 승인: 최근 7일 다시 분류 (관심 동호회 응대 불만 규칙) — 오늘은 바로, 나머지 6일은 대기 줄(1분마다 하루씩)
import { reclassifyRange } from "./src/settingsTrack.js";
const r = await reclassifyRange(7);
console.log(" R 결과", JSON.stringify(r));
process.exit(0);
