// 설정 변경(사용자 요청) — @jobless_kim 울산공장 협착 사고 글 1건을 수집 저장 (수집기와 같은 방식 · 카톡 안 보냄)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getSecrets, getSettings, db } = await import("./src/db.js");
const { buildContext } = await import("./src/classify.js");
const { ingest } = await import("./src/store.js");
const sec = await getSecrets();
const u = "jobless_kim";
const j = await (await fetch(`https://graph.facebook.com/${sec.igUserId}?${new URLSearchParams({ fields: `business_discovery.username(${u}){media.limit(12){id,caption,permalink,timestamp,media_type,like_count,comments_count}}`, access_token: sec.igToken })}`)).json();
if (j.error) { console.log(" R 실패", j.error.code, j.error.message); process.exit(0); }
const m = (j.business_discovery?.media?.data || []).find((x) => /협착/.test(x.caption || ""));
if (!m) { console.log(" R 글 못 찾음"); process.exit(0); }
const cap = String(m.caption || "").replace(/\s+/g, " ").trim();
const d = new Date(m.timestamp);
const item = { channel: "instagram", title: (cap.split(/(?<=[.!?…])\s|#/)[0] || cap).slice(0, 100), desc: cap.slice(0, 400), url: m.permalink, source: `@${u}`, sourceId: `@${u}`, postedAt: d, via: "instagram", query: `@${u}`, leakWatch: true, comments: m.comments_count ?? null, likes: m.like_count ?? null };
const log = [];
const created = await ingest([item], buildContext(await getSettings(true)), log);
console.log(" R 저장", created.length, "|", log.join(" / ").slice(0, 200));
for (const p of created) console.log(" R", p.id, "| 이슈", p.isIssue, "| 알림대상", p.alert, "|", (p.kwGroups || []).join(","), "|", (p.cats || []).join(","), "|", String(p.title).slice(0, 60), "|", m.permalink);
if (!created.length) { const s = await db.collection("posts").where("url", "==", m.permalink).limit(1).get(); console.log(" R 이미 있음?", s.size); }
