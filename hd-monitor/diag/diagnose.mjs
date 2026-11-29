// 1회 적용: '~불'로 끝나는 가까이 규칙(주행 중 불편 등이 걸림)을 '~불이'로
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const fix = (rules) => String(rules || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean).map((r) => r.replace(/~불$/, "~불이")).join(" + ");
const out = s.keywordGroups.map((g) => (["accident", "acc_sudden", "acc_crash"].includes(g.id) ? { ...g, rules: fix(g.rules) } : g));
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
console.log(out.find((g) => g.id === "accident").rules.match(/[^+]*~불[^+]*/g));
