// 1회 작업: '자율주행·전기차 경쟁 비교' 그룹을 유튜브에만 적용
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const gs = (await ref.get()).data().keywordGroups;
const g = gs.find((x) => x.id === "ev_compare");
g.channels = ["youtube"];
g.name = "자율주행·전기차 경쟁 비교 (유튜브만 · FSD·DCAS·ADAS·중국 전기차·테슬라)";
await ref.update({ keywordGroups: gs });
console.log(JSON.stringify((await ref.get()).data().keywordGroups.find((x) => x.id === "ev_compare")).slice(0, 200));
