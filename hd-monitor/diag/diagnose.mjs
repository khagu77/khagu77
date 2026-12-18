// 점검(읽기 전용): 유튜브 분석 시스템 데이터 위치 찾기 + 8QUa1Up9RKU 가 우리 쪽에 없는 이유
import { initializeApp } from "firebase-admin/app";
import { GoogleAuth } from "google-auth-library";
import { getFirestore } from "firebase-admin/firestore";
const app = initializeApp();
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const c = await auth.getClient();
const P = "linesquare--monitor";
const get = async (u) => { try { return (await c.request({ url: u })).data; } catch (e) { return { err: e.response?.status || e.message }; } };
const dbs = await get(`https://firestore.googleapis.com/v1/projects/${P}/databases`);
console.log(" R DB", JSON.stringify((dbs.databases || []).map((d) => d.name.split("/").pop())), dbs.err || "");
const svc = await get(`https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/hyundai-youtube-monitor`);
const ct = svc.template?.containers?.[0] || {};
console.log(" R 유튜브 시스템 변수 이름", JSON.stringify((ct.env || []).map((e) => e.name + (e.value && !/KEY|SECRET|TOKEN|PASS/i.test(e.name) ? `=${String(e.value).slice(0, 40)}` : ""))), svc.err || "");
for (const d of (dbs.databases || []).map((x) => x.name.split("/").pop())) {
  const fs = getFirestore(app, d);
  const cols = await fs.listCollections().catch((e) => [{ id: `오류 ${e.message}` }]);
  console.log(" R", d, "컬렉션", JSON.stringify(cols.map((x) => x.id)));
  for (const col of cols.slice(0, 25)) {
    if (!col.doc) continue;
    const s = await col.doc("8QUa1Up9RKU").get().catch(() => null);
    if (s?.exists) console.log(" R 찾음", d, col.id, "8QUa1Up9RKU 필드", JSON.stringify(Object.keys(s.data())).slice(0, 400));
    const q = await col.where("video_id", "==", "8QUa1Up9RKU").limit(1).get().catch(() => null);
    if (q?.size) console.log(" R 찾음(video_id)", d, col.id, q.docs[0].id, JSON.stringify(Object.keys(q.docs[0].data())).slice(0, 400));
    const q2 = await col.where("videoId", "==", "8QUa1Up9RKU").limit(1).get().catch(() => null);
    if (q2?.size) console.log(" R 찾음(videoId)", d, col.id, q2.docs[0].id, JSON.stringify(Object.keys(q2.docs[0].data())).slice(0, 400));
  }
}
// 우리 쪽: 이 영상이 있나
const hd = getFirestore(app, "hdmon");
for (const u of ["https://www.youtube.com/watch?v=8QUa1Up9RKU", "https://youtu.be/8QUa1Up9RKU", "https://www.youtube.com/shorts/8QUa1Up9RKU"]) {
  const q = await hd.collection("posts").where("url", "==", u).get();
  for (const d of q.docs) { const p = d.data(); console.log(" R 우리쪽 있음", u, p.isIssue, JSON.stringify(p.cats), p.title); }
}
const yr = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=8QUa1Up9RKU`);
console.log(" R 영상 정보(키 없이)", yr.err || JSON.stringify(yr).slice(0, 200));
