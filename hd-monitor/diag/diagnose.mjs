import { GoogleAuth } from "google-auth-library";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const c = await auth.getClient();
const r = await c.request({ url: "https://storage.googleapis.com/storage/v1/b?project=linesquare--monitor" });
for (const b of r.data.items || []) console.log(" R 버킷", b.name, b.location, b.storageClass, b.timeCreated);
const sa = await auth.getCredentials(); console.log(" R 계정", (sa.client_email || "").replace(/@.*/, "@…"));
