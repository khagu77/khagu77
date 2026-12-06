// 점검(읽기 전용): 인싸케이 영상 카톡 알림이 안 온 이유 — 최근 영상 저장·must·alert·발송 여부 · 실행 기록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState, getSettings } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await getSettings();
const ch = (s.favYoutube || []).filter((c) => /인싸/.test(c.name));
console.log(" R fav", JSON.stringify(ch));
for (const c of ch) {
  const q0 = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "youtube").where("collectedAt", ">=", new Date(Date.now() - 2 * 864e5)).orderBy("collectedAt", "desc").get();
  const q = { docs: q0.docs.filter((d) => d.data().sourceId === c.id).slice(0, 6) };
  const aq = await db.collection("posts").where("cats", "array-contains", "all").where("alertedAt", ">=", new Date(Date.now() - 864e5)).orderBy("alertedAt", "desc").limit(10).get().catch((e) => ({ docs: [] }));
  for (const d of aq.docs) console.log(" R 최근 발송", kst(d.data().alertedAt), d.data().channel, (d.data().title || "").slice(0, 30));
  for (const d of q.docs) { const p = d.data(); console.log(" R", kst(p.time), "수집", kst(p.collectedAt), "| must", p.must, "alert", p.alert, "issue", p.isIssue, "fav", p.fav, "alerted", p.alerted, kst(p.alertedAt), "garbage", p.manualGarbage, "dup", p.dupOf || "", "short", p.isShort, "via", p.via, "|", (p.title || "").slice(0, 40)); }
}
const us = await db.collection("users").where("status", "==", "active").where("alertOn", "==", true).get();
for (const u of us.docs) { const x = u.data(); console.log(" R 사용자", x.name || "(이름없음)", "kakao", !!x.kakaoConnected, "channels", JSON.stringify(x.alertChannels || "전체"), "issueOnly", !!x.alertIssueOnly); }
const seen = await getState("yt_rss_seen");
for (const c of ch) console.log(" R seen", c.id, (seen[c.id] || []).slice(0, 5).join(","));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 30)) for (const l of r.log || []) if (/알림|오류|rror/.test(l)) console.log(" R log", kst(r.at), String(l).slice(0, 200));
