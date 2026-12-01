// 점검(읽기 전용): 확장 1.6.1 이후 뽐뿌 조회수·댓글수
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const runs = (await getState("ext_runs")).items || [];
for (const r of runs.slice(0, 4)) console.log("R", r.at?.toDate?.().toISOString(), r.client, (r.log || []).filter((x) => /게시판|목록 모양|뽐뿌/.test(x)).join(" / ").slice(0, 200), "|", String(r.naver || "").slice(0, 80));
const dbg = await getState("ext_debug_rows");
console.log("DBG", JSON.stringify(dbg).slice(0, 1500));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => p.channel === "ppomppu");
const g = {};
for (const p of l) { const k = `${p.sourceId}|${p.collectedAt.toDate() > new Date(Date.now() - 8 * 3600e3) ? "최근8h" : "이전"}|views:${p.views == null ? "없음" : "있음"}`; g[k] = (g[k] || 0) + 1; }
for (const [k, v] of Object.entries(g).sort()) console.log("G", k, v);
for (const p of l.filter((p) => p.sourceId === "ppomppu:car").sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis()).slice(0, 6)) console.log("C", p.via, p.collectedAt.toDate().toISOString(), p.url.split("no=")[1], p.views, p.comments, p.title.slice(0, 30));
const cnt = (await getState("ext_counts")).m || {};
const { hash, canonicalUrl } = await import("./src/util.js");
for (const p of l.filter((p) => p.sourceId === "ppomppu:car").slice(0, 6)) console.log("K", p.url.split("no=")[1], cnt[hash(canonicalUrl(p.url))] ?? "기록없음");
console.log("ext_counts 키", Object.keys(cnt).length);
