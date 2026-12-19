// 점검(읽기 전용): 인싸케이 '그랜저 한대씩' 영상 카톡 안 간 이유
const { db } = await import("./src/db.js");
const s = await db.collection("posts").where("collectedAt", ">=", new Date("2026-12-18T00:00:00+09:00")).where("collectedAt", "<", new Date("2026-12-19T12:00:00+09:00")).get();
const kst = (d) => d ? new Date(d.toDate().getTime() + 9 * 3600e3).toISOString().slice(5, 16) : "-";
s.forEach((d) => { const p = d.data(); if (!/인싸/.test(p.source || "")) return;
  console.log(" R 글", d.id, "|", String(p.title).slice(0, 40), "| via", p.via, "| 게시", kst(p.postedAt), "수집", kst(p.collectedAt), "| must", p.must, "alert", p.alert, "isIssue", p.isIssue, "fav", p.fav, "favOut", p.favOut, "alerted", p.alerted, kst(p.alertedAt), "| dupOf", p.dupOf, "short", p.short, "noAlert", JSON.stringify(p.noAlert || null), "manualGarbage", p.manualGarbage, "cats", (p.cats || []).join(","));
});
for (const k of ["must_missed", "review_drops", "acc_missed"]) {
  const it = ((await db.doc(`state/${k}`).get()).data()?.items || []).filter((x) => x.at > Date.parse("2026-12-18T00:00:00+09:00"));
  for (const x of it) console.log(" R", k, new Date(x.at + 9 * 3600e3).toISOString().slice(5, 16), x.id, x.t, "|", x.why, x.card || "");
}
const ar = (await db.doc("state/alert_recent").get()).data() || {};
for (const x of (ar.ytMain || []).filter((x) => x.at > Date.parse("2026-12-17T00:00:00+09:00"))) console.log(" R ytMain", new Date(x.at + 9 * 3600e3).toISOString().slice(5, 16), x.ch, x.s || "", "|", x.t);
const set = (await db.doc("settings/main").get()).data() || {};
console.log(" R 설정 alert", JSON.stringify({ maxAgeHours: set.alert?.maxAgeHours, favOnly: set.alert?.favOnly, sentOnly: set.alert?.sentOnly }));
const fy = (set.favYoutube || []).filter((c) => /인싸/.test(c.name || ""));
console.log(" R 관심유튜브 인싸", JSON.stringify(fy).slice(0, 400));
const runs = (await db.doc("state/runs").get()).data()?.items || [];
console.log(" R runs 범위", runs.length, kst(runs.at(-1)?.at), "~", kst(runs[0]?.at));
