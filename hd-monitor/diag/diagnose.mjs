import { GoogleAuth } from "google-auth-library";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const c = await auth.getClient();
const name = "linesquare--monitor-daily";
try {
  const r = await c.request({ url: "https://storage.googleapis.com/storage/v1/b?project=linesquare--monitor", method: "POST", data: { name, location: "ASIA-NORTHEAST3", storageClass: "STANDARD", iamConfiguration: { uniformBucketLevelAccess: { enabled: true }, publicAccessPrevention: "enforced" } } });
  console.log(" R 만듦", r.data.name, r.data.location);
} catch (e) { console.log(" R 만들기 오류", e.response?.status, JSON.stringify(e.response?.data?.error?.message || e.message).slice(0, 200)); }
const p = await c.request({ url: `https://storage.googleapis.com/storage/v1/b/${name}/iam` }).catch((e) => ({ data: { err: e.message } }));
console.log(" R 권한", JSON.stringify(p.data.bindings || p.data).slice(0, 400));
