// 수집 PC 확장 버전 (읽기만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const pc = JSON.parse((await b.file("web/pc.json").download())[0].toString());
console.log(" R 지금", kst(Date.now()), "| PC", kst(pc.at), pc.client);
