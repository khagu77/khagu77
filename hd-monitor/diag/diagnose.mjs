// 점검(읽기 전용): 자동 고도화로 추가된 키워드 전체 · 지금 설정에 남아 있는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(2, 16).replace("T", " ") : "-";
const s = await getSettings(true);
const ruleList = (r) => String(r || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
const inGroup = (gid, field, w) => { const g = (s.keywordGroups || []).find((x) => x.id === gid || (gid === "target" && x.role === "target")); return !!g && ruleList(g[field || "rules"]).some((r) => norm(r) === norm(w) || norm(r.split("*")[0]) === norm(w)); };
const q = await db.collection("kwlog").where("action", "==", "add").get();
console.log(" R kwlog add", q.size);
const rows = q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.at?.toMillis?.() || 0) - (b.at?.toMillis?.() || 0));
for (const e of rows) {
  const grp = e.gid || e.group;
  const live = String(e.group || "").startsWith("lexicon:") ? JSON.stringify((s.lexicon || {})).includes(`"${e.word}"`) : inGroup(grp, e.field, e.word);
  console.log(" R", kst(e.at), e.by, e.undone ? "되돌림" : live ? "적용중" : "없음", "|", grp, e.field || "", "|", e.word, "|", String(e.reason || "").slice(0, 70), "|", JSON.stringify(e.samples || []).slice(0, 260));
}
const st = await getState("autotune");
console.log(" R 차단", JSON.stringify(st.blocked || []).slice(0, 400));
const top = Object.values(st.cands || {}).map((c) => ({ w: c.w, n: Object.values(c.d || {}).reduce((a, b) => a + b, 0), src: (c.src || []).length, hy: c.hy, ot: c.ot, t: (c.t || [])[0] })).sort((a, b) => b.n - a.n).slice(0, 15);
for (const c of top) console.log(" R 후보", c.w, c.n, "건", c.src, "곳 hy", c.hy, "ot", c.ot, "|", String(c.t).slice(0, 70));
