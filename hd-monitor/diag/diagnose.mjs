// 점검(읽기 전용): 네이버 검색 화면을 못 읽었을 때 남긴 화면 정보
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("state/naverweb_debug").get()).data();
if (!d) console.log("아직 기록 없음");
else {
  console.log(new Date(d.at + 9 * 3600e3).toISOString(), d.k, d.q, d.len);
  console.log("링크:\n" + d.hrefs.join("\n"));
  console.log("글자:\n" + d.visible);
}
