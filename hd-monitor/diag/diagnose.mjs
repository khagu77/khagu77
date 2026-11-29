// 점검(읽기 전용): 키워드 그룹 규칙 전체 + 최근 3일 이슈 글을 그룹별로 표본 출력 (정밀 수집 규칙 설계용)
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("settings/main").get()).data();
for (const g of d.keywordGroups) {
  console.log(`\n### ${g.id} | ${g.role} | ${g.name} | collect=${g.collect} issue=${g.issue} alert=${g.alert} reqT=${g.requireTarget} ch=${g.channels || ""}`);
  console.log(String(g.rules || "").replace(/\n/g, " / "));
}
console.log("\nalert settings", JSON.stringify({ requireTarget: d.alert?.requireTarget }));
const since = Timestamp.fromMillis(Date.now() - 3 * 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", since).get();
console.log("\n최근 3일 글", snap.size);
const by = {};
for (const doc of snap.docs) {
  const p = doc.data();
  for (const g of p.kwGroups || []) (by[g] ||= []).push(p);
}
for (const [g, arr] of Object.entries(by)) {
  console.log(`\n=== ${g} ${arr.length}건 (알림 ${arr.filter((p) => p.alert).length})`);
  for (const p of arr.slice(0, 60)) console.log(` [${p.channel}]${p.alert ? "🔔" : ""} ${String(p.title).slice(0, 70)} | kw=${(p.kw || []).slice(0, 4).join(",")} | t=${(p.targets || []).slice(0, 3).join(",")}`);
}
