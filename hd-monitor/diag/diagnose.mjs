// 점검(읽기 전용): 정밀 키워드 적용 전/후 비교 (최근 3일 글 다시 분류 — 저장 안 함) + 네이버 카페 'grandeur' 화면 확인
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
import { applyPrecise } from "./src/precise.js";
import { searchUrl, parseSearchPage, isEmptyPage } from "./src/collectors/naverweb.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const oldCtx = buildContext(s);
const newCtx = buildContext({ ...s, keywordGroups: applyPrecise(s.keywordGroups) });
const snap = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 3 * 86400e3)).get();
let n = 0; const st = { oldIssue: 0, newIssue: 0, oldAlert: 0, newAlert: 0, unknown: 0 };
const grpOld = {}, grpNew = {}, samples = {}, lost = [], newAlerts = [];
for (const d of snap.docs) {
  const p = d.data();
  if (p.manualGarbage || p.excluded) continue;
  const it = { ...p, desc: p.descFull || p.desc, requireMatch: false };
  const a = classify({ ...it }, oldCtx), b = classify({ ...it }, newCtx);
  if (!a || !b) continue;
  n++;
  const ai = a.isIssue || a.must, bi = b.isIssue || b.must;
  st.oldIssue += ai; st.newIssue += bi; st.oldAlert += a.alert; st.newAlert += b.alert; st.unknown += !!b.unknownModel;
  for (const g of a.kwGroups) grpOld[g] = (grpOld[g] || 0) + 1;
  for (const g of b.kwGroups) { grpNew[g] = (grpNew[g] || 0) + 1; (samples[g] ||= []).push(p); }
  if (ai && !bi && lost.length < 400) lost.push(p);
  if (b.alert) newAlerts.push({ p, b });
  p._b = b;
}
console.log("대상", n, JSON.stringify(st));
console.log("그룹별 (전→후)", Object.keys({ ...grpOld, ...grpNew }).map((g) => `${g}:${grpOld[g] || 0}→${grpNew[g] || 0}`).join("  "));
const line = (p) => ` [${p.channel}]${p._b?.alert ? "🔔" : ""}${p._b?.unknownModel ? "❓" : ""} ${String(p.title).slice(0, 60)} | ${(p._b?.kw || []).slice(0, 3).join(",")} | ${(p._b?.targets || []).slice(0, 2).join(",")}`;
const pick = (arr, k) => { const out = []; const step = Math.max(1, Math.floor(arr.length / k)); for (let i = 0; i < arr.length && out.length < k; i += step) out.push(arr[i]); return out; };
for (const [g, arr] of Object.entries(samples)) { console.log(`\n=== 후 ${g} ${arr.length}`); for (const p of pick(arr, 30)) console.log(line(p)); }
console.log(`\n=== 이슈→가비지 ${lost.length}+ (표본)`); for (const p of pick(lost, 50)) console.log(line(p), "| 전kw:", (p.kw || []).slice(0, 3).join(","));
console.log(`\n=== 후 카톡 ${newAlerts.length} (표본)`); for (const { p } of pick(newAlerts, 60)) console.log(line(p));
// 네이버 카페 'grandeur' 화면
try {
  const r = await fetch(searchUrl("cafe", "grandeur", 1), { headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "ko-KR,ko;q=0.9" } });
  const h = await r.text();
  const v = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  console.log("\n카페 grandeur", r.status, h.length, "empty?", isEmptyPage(h), "rows", parseSearchPage(h, "cafe").length);
  for (const kw of ["검색결과", "없습니다", "결과가"]) { const i = v.indexOf(kw); if (i >= 0) console.log(kw, "→", v.slice(Math.max(0, i - 150), i + 150)); }
  console.log("본문 앞", v.slice(0, 600));
} catch (e) { console.log("fetch 실패", e.message); }
