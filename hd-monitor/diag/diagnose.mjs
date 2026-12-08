// 점검(읽기 전용): 최근 48시간 언론 사고 기사(화재·돌진·급발진·시동꺼짐·역주행) 카톡 발송 여부와 안 나간 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const { issueEmoji, KIND } = await import("./src/alerts.js").then((m) => ({ ...m, KIND: m.KIND }));
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const ACC = /(차량?|승용차|SUV|트럭|버스|택시|화물차|전기차)\s*(에서\s*)?(화재|불)|차량\s*화재|돌진|급발진|시동\s*꺼|역주행|인도\s*돌진/;
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 48 * 3600e3)).where("channel", "==", "news")
  .select("title", "isIssue", "alert", "alerted", "alertedAt", "kwGroups", "kw", "dupOf", "manualGarbage", "must", "targets", "collectedAt", "time", "source").get();
const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => ACC.test(p.title || ""));
console.log(" R 언론 사고 제목 기사", rows.length, "· 카톡 나감", rows.filter((p) => p.alerted).length);
for (const p of rows.filter((p) => !p.alerted)) console.log(" R 안나감", k(p.collectedAt), "|", String(p.title).slice(0, 60), "|", JSON.stringify({ iss: !!p.isIssue, alert: !!p.alert, dup: p.dupOf || null, g: (p.kwGroups || []).slice(0, 4), tg: (p.targets || []).slice(0, 3), emo: issueEmoji(p) }));
const runs = (await getState("runs")).items || [];
const ls = runs.flatMap((r) => (r.log || []).map((l) => `${k(r.at)} ${l}`)).filter((l) => /알림 AI|사고 아님|해외|같은 사고|비슷한|안 보냄/.test(l));
for (const l of ls.slice(0, 25)) console.log(" R 로그", String(l).slice(0, 220));
