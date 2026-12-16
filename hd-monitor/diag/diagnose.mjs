// 점검(읽기 전용): 최근 카톡 보낸 관심 유튜브 글 — 채널별 본 영상·숏츠 흐름
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("alert_recent");
const ids = [...new Set((st.items || []).map((x) => x.id).filter(Boolean))];
console.log(" R 최근 보낸 기록", ids.length);
const refs = ids.map((id) => db.doc(`posts/${id}`));
const docs = [];
for (let i = 0; i < refs.length; i += 100) docs.push(...(await db.getAll(...refs.slice(i, i + 100), { fieldMask: ["title", "desc", "channel", "source", "sourceId", "short", "url", "alerted", "postedAt", "fav", "must"] })));
const yt = docs.filter((d) => d.exists && d.data().channel === "youtube").map((d) => ({ id: d.id, ...d.data() }));
const by = {};
for (const p of yt) (by[p.source] ||= []).push(p);
for (const [ch, list] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) {
  list.sort((a, b) => (a.postedAt?.toMillis?.() || 0) - (b.postedAt?.toMillis?.() || 0));
  console.log(" R ==", ch, list.length, "건 (숏츠", list.filter((p) => p.short).length, ")");
  for (const p of list) {
    const links = (String(p.desc || "").match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/g) || []).slice(0, 3).join(",");
    console.log(" R  ", kst(p.postedAt), p.short ? "S" : "V", String(p.title).slice(0, 55), "|", String(p.url).slice(-14), links ? "| 링크 " + links : "", "| desc", String(p.desc || "").replace(/\s+/g, " ").slice(0, 70));
  }
}
