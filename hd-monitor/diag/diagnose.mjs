// 점검(읽기 전용): AI 분석 상태 · 용인 화재 알림 원인 · 인싸케이 알림 누락
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const j = (x) => JSON.stringify(x).slice(0, 400);
for (const k of ["ai", "ai_alert", "ai_alert_sent", "ai_paid"]) { const s = await getState(k); console.log(" R state", k, j({ ...s, lastAt: kst(s.lastAt), geminiBlockedUntil: kst(s.geminiBlockedUntil), blockedUntil: kst(s.blockedUntil), lastErrAt: kst(s.lastErr?.at), lastErr: s.lastErr?.msg })); }
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 30)) for (const l of r.log || []) if (/AI|성향|알림|오류|rror/.test(l)) console.log(" R log", kst(r.at), String(l).slice(0, 220));
const ar = await getState("alert_recent");
for (const x of (ar.items || []).slice(-40)) console.log(" R recent", kst(x.at), x.k || "", String(x.t).slice(0, 50));
for (const x of (ar.crashes || []).filter((c) => (c.tg || []).some((t) => /라이터/.test(t)) || (c.w || []).some((w) => /용인|상가/.test(w)))) console.log(" R crash", kst(x.at), j(x));
const al = await db.collection("alerts").where("at", ">=", new Date(Date.now() - 2 * 864e5)).orderBy("at", "desc").get();
for (const d of al.docs) { const a = d.data(); console.log(" R alerts", kst(a.at), a.sent, a.failed, (a.posts || []).map((p) => `${p.channel}:${String(p.title).slice(0, 30)}`).join(" | ").slice(0, 300)); }
const day = await db.collection("posts").where("cats", "array-contains", "all").where("collectedAt", ">=", new Date(Date.now() - 864e5)).get();
const by = {};
for (const d of day.docs) { const p = d.data(); if (!(p.isIssue || p.must) || p.manualGarbage) continue; const h = kst(p.collectedAt).slice(0, 8) + "h"; by[h] = by[h] || {}; by[h][p.sentimentBy || "?"] = (by[h][p.sentimentBy || "?"] || 0) + 1; }
for (const [h, v] of Object.entries(by).sort()) console.log(" R 성향", h, j(v));
for (const d of day.docs) { const p = d.data(); if (/용인/.test(p.title || "")) console.log(" R 용인", p.channel, kst(p.time), p.alerted, "|", p.title, "|", String(p.desc || "").slice(0, 300), "|", j(p.kw)); }
const s = await (await import("./src/db.js")).getSettings();
console.log(" R ai settings", j(s.ai), "alert", j({ aiGate: s.alert?.aiGate, maxAgeHours: s.alert?.maxAgeHours }));
