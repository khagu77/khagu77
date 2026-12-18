// 점검(읽기 전용): 유튜브 분석 시스템 DB 백업(Cloud Storage) 읽을 수 있는지
import { GoogleAuth } from "google-auth-library";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const c = await auth.getClient();
const get = async (u) => { try { return (await c.request({ url: u })).data; } catch (e) { return { err: e.response?.status || e.message }; } };
const bs = await get("https://storage.googleapis.com/storage/v1/b?project=linesquare--monitor");
console.log(" R 버킷", JSON.stringify((bs.items || []).map((b) => b.name)), bs.err || "");
for (const b of (bs.items || []).map((x) => x.name).filter((n) => /db|data|backup/i.test(n))) {
  const o = await get(`https://storage.googleapis.com/storage/v1/b/${b}/o?maxResults=200`);
  const items = (o.items || []).sort((a, z) => String(z.updated).localeCompare(String(a.updated)));
  console.log(" R", b, "파일", items.length, o.err || "");
  for (const x of items.slice(0, 12)) console.log(" R  ", x.name, Math.round(x.size / 1024), "KB", x.updated);
}
