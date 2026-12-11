// 설정 변경(사용자 승인) — '신차·유출' 키워드 그룹에 문서·기밀 유출 말 추가 (2차: 가격표) (이미 있는 말은 건너뜀 · 설정 변경 기록 남김)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { SETTINGS_REF } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const { parseRules, norm } = await import("./src/keywords.js");
const s = (await SETTINGS_REF().get()).data() || {};
const groups = s.keywordGroups || [];
const g = groups.find((x) => x.id === "newcar") || groups.find((x) => /유출/.test(x.name || ""));
if (!g) { console.log(" R 그룹 없음", groups.map((x) => `${x.id}:${x.name}`).join(" | ")); process.exit(0); }
console.log(" R 그룹", g.id, g.name, "collect", g.collect, "issue", g.issue, "alert", g.alert, "requireTarget", g.requireTarget);
console.log(" R 전", JSON.stringify(g.rules).slice(0, 600));
const have = new Set(parseRules(g.rules).map((r) => norm(r.raw)));
const add = ["가격표", "브로셔", "브로슈어", "카탈로그", "제원표", "내부 문건", "내부 문서", "내부 자료", "사내 문건", "기밀", "대외비"].filter((w) => !have.has(norm(w)));
const sep = /\n/.test(g.rules || "") && !/ \+ /.test(g.rules || "") ? "\n" : " + ";
const rules = [String(g.rules || "").trim(), ...add].filter(Boolean).join(sep);
const next = groups.map((x) => x === g ? { ...x, rules } : x);
const r = await saveTracked({ keywordGroups: next }, "Claude (사용자 요청)");
console.log(" R 추가", add.join(", "), "| 저장", JSON.stringify(r));
console.log(" R 후", JSON.stringify(rules).slice(-300));
