import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const f = getStorage().bucket("linesquare--monitor-daily").file("local/webSafety.json");
const [m] = await f.getMetadata().catch(() => [null]);
if (!m) { console.log(" R 안전 우려 아직 없음"); process.exit(0); }
const [b] = await f.download(); const s = JSON.parse(b.toString());
const days = s.days || []; const total = days.reduce((n, d) => n + (d.rows || []).length, 0);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
console.log(" R 안전 우려 올라옴", kst(Date.parse(m.updated)), "·", days.length, "일 · 총", total, "건 · 1인용", days.filter((d) => d.solo).length, "일");
console.log(" R 기간", days.at(-1)?.dayKey, "~", days[0]?.dayKey, "· 최근", days.slice(0, 3).map((d) => `${d.dayKey} ${d.rows.length}건`).join(" / "));
