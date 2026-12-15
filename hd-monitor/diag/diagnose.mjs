// 점검(읽기 전용): 전기차동호회 '전기차 화재 관련'(12/15 10:38) 글이 수집됐는지 · 왜 아닌지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const q = await db.collection("posts").where("title", "==", "전기차 화재 관련").get();
for (const d of q.docs) { const p = d.data(); console.log(" R 찾음", d.id, p.channel, p.source, p.sourceId, p.url, kst(p.collectedAt), "isIssue", p.isIssue, "alert", p.alert, "alerted", !!p.alerted, "kw", JSON.stringify(p.kw), "grp", JSON.stringify(p.kwGroups), "garbage", !!p.manualGarbage, "via", p.via, "desc", String(p.desc || "").slice(0, 80)); }
if (!q.size) console.log(" R 제목 일치 글 없음");
const s = (await db.doc("settings/main").get()).data();
const fc = (s.favCafes || []).filter((c) => /전기차/.test(c.name || ""));
console.log(" R 관심 동호회(전기차)", JSON.stringify(fc).slice(0, 300));
console.log(" R naverByExtension", s.collect?.naverByExtension, "naver kinds", JSON.stringify(s.collect?.naver));
const er = (await getState("ext_runs")).items || [];
for (const r of er.slice(0, 12)) console.log(" R ext", kst(r.at), JSON.stringify(r).replace(/"at":[^,]*,/, "").slice(0, 220));
for (const c of fc) {
  const r = await db.collection("posts").where("sourceId", "==", String(c.id)).orderBy("collectedAt", "desc").limit(5).select("title", "collectedAt", "via", "postedAt").get().catch((e) => ({ docs: [], e }));
  console.log(" R 최근 글", c.name, r.e ? r.e.message.slice(0, 80) : r.docs.map((d) => `${kst(d.data().collectedAt)} ${d.data().via} ${String(d.data().title).slice(0, 20)}`).join(" | "));
}
