// 사용자 요청: 대시보드 숫자를 작성일 기준으로 — 최근 7일 통계를 글이 쓰인 날로 다시 셈 (오늘은 바로, 나머지 6일은 1분마다 하루씩)
import { reclassifyRange } from "./src/settingsTrack.js";
const r = await reclassifyRange(7);
console.log(" R 결과", JSON.stringify(r));
process.exit(0);
