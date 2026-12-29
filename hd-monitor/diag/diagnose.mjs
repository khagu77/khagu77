// 사용자 승인: 최근 7일 다시 분류 (비유 '폭발' 제외 · 새 통계 itypeSent/svcAt/qModel 채우기) — 오늘은 바로, 나머지 6일은 대기 줄(1분마다 하루씩)
import { reclassifyRange } from "./src/settingsTrack.js";
const r = await reclassifyRange(7);
console.log(" R 결과", JSON.stringify(r));
process.exit(0);
