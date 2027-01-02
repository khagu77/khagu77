// 담당자 승인(2027-01-02 "오늘 분 지금 넣어줘"): 오늘 08:20 일일동향 수집 결과를 결과 맞춤으로 이슈에 넣기 (올리기만 · 내리기 없음)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
import { applyIssueSync } from "./src/issueSync.js";
const b = getStorage().bucket("linesquare--monitor-daily");
const [files] = await b.getFiles({ prefix: "local/dailyDb/" });
let best = null;
for (const f of files) { const [x] = await f.download(); const e = JSON.parse(x.toString()); if (e && e.range && (!best || e.finishedAt > best.finishedAt)) best = e; }
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
console.log(" R 기록", kst(best.finishedAt), "· 기간", kst(best.range.start), "~", kst(best.range.end), "·", best.rows.length, "건");
const rows = best.rows.filter((r) => r && r.url).map((r) => ({ url: r.url, title: r.title || r.summary || "", community: r.community || "", ts: r.ts || (r.date ? +new Date(r.date) : 0), category: r.category || "", car: r.car || "", summary: r.summary || "", excerpt: String(r.excerpt || "").slice(0, 400), views: r.views ?? null, ccount: r.ccount ?? null }));
const res = await applyIssueSync({ range: { start: +best.range.start, end: +best.range.end }, stopped: true, cafes: [], communities: [], rows, client: "web backfill (담당자 승인)" });
console.log(" R 결과", JSON.stringify(res));
