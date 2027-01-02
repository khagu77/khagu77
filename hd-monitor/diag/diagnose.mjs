// 확장 1.10.177 설치 확인 (읽기만): 최근 올라온 파일의 확장 버전 · 웹 저장 대기
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const [all] = await b.getFiles({ autoPaginate: true });
const rec = all.filter((f) => f.metadata.metadata && f.metadata.metadata.client).sort((x, y) => Number(y.metadata.metadata.at) - Number(x.metadata.metadata.at)).slice(0, 5);
for (const f of rec) console.log(" R", new Date(Number(f.metadata.metadata.at) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " "), f.metadata.metadata.client, f.name.split("/")[0]);
console.log(" R 웹 저장 대기", all.filter((f) => f.name.startsWith("web/saves/")).map((f) => f.name.split("/").slice(2).join("/")).join(", ") || "없음");
