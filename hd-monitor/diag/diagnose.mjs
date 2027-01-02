import { initializeApp } from "firebase-admin/app"; initializeApp();
import { dailyDbIndex } from "./src/dailyBackup.js";
const t = Date.now(); const d = await dailyDbIndex();
console.log(" R 목록", Date.now() - t, "ms", JSON.stringify(d).length, "바이트");
const L = Object.values(d.costLog);
console.log(" R 비용기록", L.length, "PPT", L.filter((e) => e.section === "ppt").length, "월간", L.filter((e) => e.section === "monthly").length, "ms있음", L.filter((e) => e.ms).length);
console.log(" R 합계 수집 $", d.runs.reduce((n, e) => n + (e.costUsd || 0), 0).toFixed(2), "PPT $", L.filter((e) => e.section === "ppt").reduce((n, e) => n + e.usd, 0).toFixed(2), "월간 $", L.filter((e) => e.section === "monthly").reduce((n, e) => n + e.usd, 0).toFixed(2));
console.log(" R 휴일줄", String(d.cal.holidays).split("\n").filter(Boolean).length, "근무요일", d.cal.workdays, "보고일바꾼달", JSON.stringify(d.moOverride), "안전", d.safety ? d.safety.length : "없음");
