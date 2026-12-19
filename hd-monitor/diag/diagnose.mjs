// 점검(읽기 전용): 인싸케이 영상이 알림 고르기에서 빠진 규칙 확인
const { db } = await import("./src/db.js");
const { issueEmoji, _crashTest } = await import("./src/alerts.js");
const p = (await db.doc("posts/573c9be3d5db2dc21845").get()).data();
console.log(" R emoji", issueEmoji(p), "| kw", (p.kw || []).join(","), "| kwGroups", (p.kwGroups || []).join(","));
const at = p.collectedAt.toDate().getTime();
const al = await db.collection("alerts").where("at", ">=", new Date(at - 30 * 60e3)).where("at", "<=", new Date(at + 30 * 60e3)).get();
al.forEach((d) => { const x = d.data(); console.log(" R alerts", new Date(x.at.toDate().getTime() + 9 * 3600e3).toISOString().slice(5, 16), x.sent, x.failed, (x.posts || []).map((q) => String(q.title).slice(0, 25)).join(" / ")); });
const st = (await db.doc("state/alert_recent").get()).data() || {};
for (const x of (st.items || []).filter((x) => x.k && x.at > at - 24 * 3600e3 && x.at < at)) if (_crashTest(p.title, x.t)) console.log(" R 같은사고로 봄", x.k, new Date(x.at + 9 * 3600e3).toISOString().slice(5, 16), x.t);
