// 1회: 키워드 설정에 '주행 중 시동꺼짐 (차종미상 포함)' 사고 그룹 추가 (급발진 그룹 다음 · 채널은 급발진 그룹과 같게) — 다시 분류 없음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const { PRECISE_GROUPS } = await import("./src/precise.js");
const s = await getSettings(true);
const groups = [...(s.keywordGroups || [])];
if (groups.some((g) => g.id === "acc_stall")) { console.log("이미 있음"); process.exit(0); }
const ng = { ...PRECISE_GROUPS.find((g) => g.id === "acc_stall") };
const ref = groups.find((g) => g.id === "acc_sudden");
if (ref?.channels) ng.channels = ref.channels;
groups.splice(groups.indexOf(ref) + 1, 0, ng);
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 주행 중 시동꺼짐 사고 그룹 추가")).slice(0, 200));
const t = (await getSettings(true)).keywordGroups;
const g = t.find((x) => x.id === "acc_stall");
console.log("후", g?.name, "· 채널", JSON.stringify(g?.channels), "· 알림", g?.alert, "· 위치", t.findIndex((x) => x.id === "acc_stall"), "/", t.length);
