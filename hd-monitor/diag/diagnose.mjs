// 지운 시험 기록 두 건이 웹 보관함에서 빠졌는지 (읽기만 · 시각·건수만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const [db] = await b.getFiles({ prefix: "local/dailyDb/" });
const list = db.map((f) => ({ at: +(f.metadata.metadata?.at || 0), c: f.metadata.metadata?.client })).sort((a, b) => b.at - a.at);
console.log(" R 수집 기록 파일", db.length, "개 | 최근 올림", list.slice(0, 3).map((x) => `${kst(x.at)} ${x.c}`).join(" · "));
const pc = JSON.parse((await b.file("web/pc.json").download())[0].toString());
console.log(" R PC", kst(pc.at), pc.client);
