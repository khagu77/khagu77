// 점검(읽기 전용): 31일 다시 분류 진행 상황
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const q = await getState("reclass");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(0, 16) : "";
console.log("남은 날", (q.days || []).length, JSON.stringify((q.days || []).slice(0, 40)), "키", Object.keys(q).join(","), JSON.stringify(Object.fromEntries(Object.entries(q).filter(([k]) => k !== "days"))));
const ss = await db.collection("stats").orderBy("__name__", "desc").limit(35).select("rebuiltAt").get();
console.log("다시 만든 날", ss.docs.filter((d) => d.get("rebuiltAt")).map((d) => d.id + "@" + kst(d.get("rebuiltAt"))).join(" "));
console.log("안 된 날", ss.docs.filter((d) => !d.get("rebuiltAt")).map((d) => d.id).join(" "));
