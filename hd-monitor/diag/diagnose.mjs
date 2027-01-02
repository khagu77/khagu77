import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const [files] = await getStorage().bucket("linesquare--monitor-daily").getFiles({ autoPaginate: true });
const g = {}; let size = 0, last = 0, first = Infinity;
for (const f of files) {
  const n = f.name; const k = n.startsWith("local/dailyDb/") ? "수집기록" : n.startsWith("idb/dailyPpt:") ? "그날PPT" : n.replace(/[:/].*$/, "") + ":" + (n.split("/")[1] || "").replace(/[:.%].*$/, "");
  const s = Number(f.metadata.size || 0); size += s;
  const t = Date.parse(f.metadata.updated); last = Math.max(last, t); first = Math.min(first, t);
  (g[k] ||= { n: 0, s: 0 }); g[k].n++; g[k].s += s;
}
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
console.log(" R 전체", files.length, "개", (size / 1048576).toFixed(1), "MB", "처음", files.length ? kst(first) : "-", "마지막", files.length ? kst(last) : "-");
for (const [k, v] of Object.entries(g).sort((a, b) => b[1].s - a[1].s)) console.log(" R", k, v.n, "개", (v.s / 1048576).toFixed(2), "MB");
const runs = files.filter((f) => f.name.startsWith("local/dailyDb/")).map((f) => f.name.slice(14, -5)).sort();
console.log(" R 수집기록 아이디 처음·끝", runs[0], runs.at(-1));
const ppt = files.filter((f) => f.name.startsWith("idb/dailyPpt:")).map((f) => f.name.slice(13, 23)).sort();
console.log(" R 그날PPT 날짜 처음·끝", ppt[0], ppt.at(-1));
const st = files.find((f) => f.name === "local/settings.json");
if (st) { const [b] = await st.download(); const s = b.toString(); console.log(" R 설정에 비밀값?", /"apiKey"|"kakaoRestKey"|"kakaoSecret"/.test(s)); }
