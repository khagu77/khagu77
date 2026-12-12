// 웹 푸시: 폰이 잠겨 있어도 잠금화면 알림 + 기본 알림음 (카톡 '나에게 보내기'는 휴대폰 알림이 없어서)
// 기기마다 '이 기기에서 알림 받기'로 등록 → 카톡 발송과 같은 글을 등록된 기기로도 보냄
import webpush from "web-push";
import { db, getSecrets, SECRETS_REF } from "./db.js";
import { hash } from "./util.js";

const SUBS = "pushSubs";
let vapid = null;

// 보내는 쪽 열쇠(VAPID): 처음 한 번 만들어 비밀값에 보관 · 공개 열쇠만 화면에서 읽을 수 있게 status/push 에 둠
export async function getVapid() {
  if (vapid) return vapid;
  const sec = await getSecrets();
  let v = sec.vapid;
  if (!v?.publicKey || !v?.privateKey) {
    v = webpush.generateVAPIDKeys();
    await SECRETS_REF().set({ vapid: v }, { merge: true });
  }
  await db.doc("status/push").set({ publicKey: v.publicKey }, { merge: true });
  webpush.setVapidDetails("https://im.linesquare.kr", v.publicKey, v.privateKey);
  vapid = v;
  return v;
}

export async function subscribe(uid, sub, ua = "", dev = "") {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error("알림 등록 정보가 올바르지 않습니다");
  await getVapid();
  const id = hash(sub.endpoint, 24);
  dev = String(dev || "").slice(0, 40);
  await db.doc(`${SUBS}/${id}`).set({ uid, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, ua: String(ua).slice(0, 200), dev, at: new Date() });
  // 같은 브라우저(dev)에서 다시 등록하면 받는 주소가 바뀌어 예전 등록이 남음 → 지워서 같은 알림이 두 번 오지 않게
  if (dev) {
    const old = await db.collection(SUBS).where("uid", "==", uid).get();
    await Promise.all(old.docs.filter((d) => d.id !== id && d.data().dev === dev).map((d) => d.ref.delete()));
  }
  return id;
}

export async function unsubscribe(uid, endpoint) {
  const id = hash(String(endpoint || ""), 24);
  const ref = db.doc(`${SUBS}/${id}`);
  const s = await ref.get();
  if (s.exists && s.data().uid === uid) await ref.delete();
}

// uid 별로 보낼 알림 목록 { uid: [{ title, body, url, tag }] } → 그 사람이 등록한 기기 모두에
export async function sendToUsers(byUid) {
  const uids = Object.keys(byUid).filter((u) => byUid[u]?.length);
  if (!uids.length) return { sent: 0, devices: 0, removed: 0 };
  await getVapid();
  let sent = 0, devices = 0, removed = 0;
  for (let i = 0; i < uids.length; i += 30) {
    const q = await db.collection(SUBS).where("uid", "in", uids.slice(i, i + 30)).get();
    for (const d of q.docs) {
      devices++;
      const { uid, sub } = d.data();
      for (const n of byUid[uid].slice(0, 6)) {
        try {
          await webpush.sendNotification(sub, JSON.stringify(n), { TTL: 3600, urgency: "high" });
          sent++;
        } catch (e) {
          // 지워진 기기(알림 끔·앱 삭제)는 목록에서 뺌
          if (e.statusCode === 404 || e.statusCode === 410) { await d.ref.delete().catch(() => {}); removed++; break; }
        }
      }
    }
  }
  return { sent, devices, removed };
}
