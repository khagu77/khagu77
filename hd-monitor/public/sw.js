// 웹 푸시 받기 (폰이 잠겨 있어도 잠금화면 알림 · 기본 알림음) · 알림 누르면 게시물 열기
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// 홈 화면 아이콘 숫자 배지 — 알림(카톡과 같은 묶음)이 올 때마다 +1 · 앱을 열면 0
const BADGE_KEY = "/__badge";
async function bumpBadge() {
  try {
    const c = await caches.open("hdmon-badge");
    const r = await c.match(BADGE_KEY);
    const n = (r ? parseInt(await r.text(), 10) || 0 : 0) + 1;
    await c.put(BADGE_KEY, new Response(String(n)));
    if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
  } catch {}
}
// 옛 주소(*.web.app·*.firebaseapp.com)에서 등록한 알림은 정식 주소(im.linesquare.kr)와 같은 알림이 두 번 오게 함
//  → 옛 주소의 등록은 이 알림을 마지막으로 스스로 풂 (서버는 다음 발송 때 '없는 등록'으로 지움)
const OLD_HOST = /\.web\.app$|\.firebaseapp\.com$/.test(self.location.hostname);
self.addEventListener("push", (e) => {
  if (OLD_HOST) e.waitUntil(self.registration.pushManager.getSubscription().then((s) => s && s.unsubscribe()).catch(() => {}));
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "새 이슈 알림", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([bumpBadge(), self.registration.showNotification(d.title || "새 이슈 알림", {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: true,
    silent: false, // 소리 있음 (폰 설정에서 이 앱의 사운드가 켜져 있어야 울림)
    requireInteraction: !!d.urgent, // 이슈 급증은 누를 때까지 남김
    icon: d.icon || "/img/app-192.png?v=5",
    badge: "/img/app-badge.png?v=4",
    vibrate: d.urgent ? [400, 120, 400, 120, 400, 120, 700] : [180, 80, 180, 80, 260],
    data: { url: d.url || "/#/dashboard" },
  })]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // 게시물 링크(/go)는 새 창으로 · 사이트 안 화면이면 열려 있는 창을 씀
    if (!/\/go[?.]/.test(url)) for (const w of wins) if (w.url.startsWith(self.location.origin)) { await w.focus(); w.navigate?.(url); return; }
    await self.clients.openWindow(url);
  })());
});
