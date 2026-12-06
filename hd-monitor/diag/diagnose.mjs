// 점검(읽기 전용): 인싸케이 영상 카톡 알림이 안 온 이유 — 최근 영상 저장·must·alert·발송 여부 · 실행 기록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState, getSettings } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await getSettings();
const ch = (s.favYoutube || []).filter((c) => /인싸/.test(c.name));
console.log(" R fav", JSON.stringify(ch));
for (const c of ch) {
  const q = await db.collection("posts").where("sourceId", "==", c.id).orderBy("collectedAt", "desc").limit(6).get().catch((e) => ({ docs: [], e }));
  if (q.e) console.log(" R rror", q.e.message.slice(0, 200));
  for (const d of q.docs) { const p = d.data(); console.log(" R", kst(p.time), "수집", kst(p.collectedAt), "| must", p.must, "alert", p.alert, "issue", p.isIssue, "fav", p.fav, "alerted", p.alerted, kst(p.alertedAt), "garbage", p.manualGarbage, "dup", p.dupOf || "", "short", p.isShort, "via", p.via, "|", (p.title || "").slice(0, 40)); }
}
const seen = await getState("yt_rss_seen");
for (const c of ch) console.log(" R seen", c.id, (seen[c.id] || []).slice(0, 5).join(","));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 30)) for (const l of r.log || []) if (/알림|유튜브 관심|오류|rror/.test(l)) console.log(" R log", kst(r.at), String(l).slice(0, 200));
