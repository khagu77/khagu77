// 1회: 상단 카톡 알림 띠 — 최근 2일 카톡 발송 기록으로 처음 채움
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const { issueEmoji } = await import("./src/alerts.js");
const snap = await db.collection("alerts").where("at", ">=", new Date(Date.now() - 2 * 86400e3)).get();
const rows = snap.docs.map((d) => d.data()).filter((a) => a.sent > 0).sort((a, b) => b.at.toMillis() - a.at.toMillis());
const ids = [...new Set(rows.flatMap((a) => (a.posts || []).map((p) => p.id)))].slice(0, 30);
const posts = ids.length ? await db.getAll(...ids.map((id) => db.doc(`posts/${id}`))) : [];
const byId = new Map(posts.filter((s) => s.exists).map((s) => [s.id, s.data()]));
const items = [];
for (const a of rows) for (const p of a.posts || []) {
  if (items.some((x) => x.id === p.id) || items.length >= 30) continue;
  const full = byId.get(p.id) || p;
  items.push({ id: p.id, title: String(p.title || "").slice(0, 140), url: p.url, channel: p.channel, source: String(full.source || "").slice(0, 60), emoji: issueEmoji(full) || "", at: a.at.toDate() });
}
const day = kstParts().day;
const today = items.filter((x) => kstParts(x.at).day === day).length;
await db.doc("status/kakao").set({ items, day, today, at: new Date() });
console.log("카톡 띠 채움", items.length, "오늘", today, items.slice(0, 3).map((x) => x.title.slice(0, 30)).join(" | "));
