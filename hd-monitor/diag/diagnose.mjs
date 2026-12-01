// 1회: 사고·화재 그룹 예외어에 산불(산림·들불) 추가 → 31일 다시 분류 · '강릉에 산불 났어요' 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const { buildContext, classify } = await import("./src/classify.js");
const s = await getSettings(true);
const id = (await import("./src/util.js")).hash((await import("./src/util.js")).canonicalUrl("https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=10207004"));
const p = (await db.doc(`posts/${id}`).get()).data();
console.log("글", JSON.stringify({ t: p?.title, kw: p?.kw, g: p?.kwGroups, issue: p?.isIssue }));
const ADD = ["산불", "들불", "산림 화재", "산림화재", "임야 화재", "임야화재", "야산", "산림청", "진화율", "대피령"];
const fireG = (s.keywordGroups || []).filter((g) => g.role === "issue" && /화재|사고|accident|acc_/.test(`${g.id} ${g.name}`));
const groups = (s.keywordGroups || []).map((g) => {
  if (!fireG.includes(g)) return g;
  const have = new Set(String(g.except || "").split(/\s*\+\s*/).map((x) => x.trim()).filter(Boolean));
  const add = ADD.filter((x) => !have.has(x));
  if (!add.length) return g;
  console.log("예외어 추가", g.id, g.name, add.join(","));
  return { ...g, except: [...have, ...add].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 사고·화재 예외어 산불")));
console.log(JSON.stringify(await reclassifyRange(31)));
const q = (await db.doc(`posts/${id}`).get()).data();
console.log("후", JSON.stringify({ t: q?.title, kw: q?.kw, g: q?.kwGroups, issue: q?.isIssue }));
