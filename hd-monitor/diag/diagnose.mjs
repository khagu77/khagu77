// 점검(읽기 전용): 언론 사고 기사 안 나간 이유 상세
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const { issueEmoji } = await import("./src/alerts.js");
const ms = (t) => t ? (t.toMillis ? t.toMillis() : +new Date(t)) : 0;
const k = (t) => t ? new Date(ms(t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const ACC = /(차량?|승용차|SUV|트럭|버스|택시|화물차|전기차)\s*(에서\s*)?(화재|불)|차량\s*화재|돌진|급발진|시동\s*꺼|역주행/;
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 48 * 3600e3)).where("channel", "==", "news")
  .select("title", "isIssue", "alert", "alerted", "kwGroups", "dupOf", "noAlert", "unknownModel", "targets", "collectedAt", "time", "source").get();
const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => ACC.test(p.title || "") && !p.alerted && !/음원|차트|주가|증시/.test(p.title));
for (const p of rows.slice(0, 70)) console.log(" R", k(p.time), "수집", k(p.collectedAt), `지연${Math.round((ms(p.collectedAt) - ms(p.time)) / 6e4)}분`, "|", String(p.title).slice(0, 45), "|", JSON.stringify({ a: !!p.alert, d: !!p.dupOf, na: p.noAlert || null, g: (p.kwGroups || []).slice(0, 3), e: issueEmoji(p) }));
const s = (await db.doc("settings/main").get()).data() || {};
console.log(" R 설정 alert", JSON.stringify({ maxAge: s.alert?.maxAgeHours, rt: s.alert?.requireTarget, dupH: s.alert?.dupHours }));
for (const g of (s.groups || []).filter((g) => /^acc_|noalert/.test(g.id) || g.role === "noalert")) console.log(" R 그룹", g.id, JSON.stringify({ alert: g.alert, ant: g.alertNoTarget, rt: g.requireTarget, tw: g.titleWordCh, rules: String(g.rules || "").slice(0, 200) }));
const runs = (await getState("runs")).items || [];
const ls = runs.flatMap((r) => (r.log || []).map((l) => `${k(r.at)} ${l}`)).filter((l) => /알림/.test(l));
for (const l of ls.slice(0, 40)) console.log(" R 로그", String(l).slice(0, 230));
