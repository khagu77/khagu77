// 수정(승인됨): 자동 고도화가 넣은 '앤서픽'(제네시스네스트의 AI 제품)을 현대차 관련 기본어에서 빼고 다시 넣지 않게 막음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings, getState, setState } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const W = "앤서픽", k = norm(W);
const ruleList = (rules) => String(rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
const s = await getSettings(true);
let hit = 0;
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "target" && g.id !== "target") return g;
  const list = ruleList(g.rules); const next = list.filter((r) => norm(r.split("*")[0]) !== k);
  hit += list.length - next.length;
  return next.length === list.length ? g : { ...g, rules: next.join(" + ") };
});
if (hit) await saveTracked({ keywordGroups: groups }, "관리자 (사용자 요청)");
console.log(" R 기본어에서 뺌", hit);
const st = await getState("autotune");
const blocked = new Set(st.blocked || []); blocked.add(k);
const cands = st.cands || {}; const drop = Object.keys(cands).filter((x) => (cands[x].t || []).some((t) => /제네시스\s*네스트|genesis\s*nest|제네시스\s*코텍스/i.test(t)));
for (const x of drop) { delete cands[x]; blocked.add(x); }
await setState("autotune", { ...st, cands, added: (st.added || []).filter((a) => norm(a.w) !== k), blocked: [...blocked].slice(-300) });
console.log(" R 차단 추가", k, "· 함께 지운 후보", JSON.stringify(drop));
const lq = await db.collection("kwlog").where("word", "==", W).get();
for (const d of lq.docs) { const e = d.data(); console.log(" R kwlog", d.id, e.action, e.group, e.reason, JSON.stringify(e.samples || []).slice(0, 200)); if (e.action === "add" && !e.undone) await d.ref.update({ undone: true, undoneBy: "관리자 (사용자 요청)", undoneAt: FieldValue.serverTimestamp() }); }
const pq = await db.collection("posts").where("targets", "array-contains", W).limit(50).select("title", "targets", "isIssue", "manualGarbage", "channel").get();
console.log(" R '앤서픽' 대상 글", pq.size);
for (const d of pq.docs) { const p = d.data(); console.log(" R  ", d.id, p.channel, p.isIssue ? "I" : "-", p.manualGarbage ? "G" : "", String(p.title).slice(0, 50), JSON.stringify(p.targets)); }
