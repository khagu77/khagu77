// 현대차 온라인 이슈 모니터링 — Firebase Functions (codebase: hdmon, 서울 리전)
import { setGlobalOptions } from "firebase-functions/v2";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import crypto from "node:crypto";
import { ingestFromExtension, extensionConfig } from "./src/external.js";
import { igConnect } from "./src/collectors/instagram.js";
import { getAuth } from "firebase-admin/auth";
import { db, FieldValue, getSettings, getSecrets, SECRETS_REF, SETTINGS_REF, getState } from "./src/db.js";
import { DEFAULT_SETTINGS } from "./src/defaults.js";
import { runCollection } from "./src/collect.js";
import { cleanupOldGarbage } from "./src/cleanup.js";
import { analyzePosts } from "./src/ai.js";
import { applySentiment } from "./src/sentimentApply.js";
const SENT_LABELS = ["pos", "neu", "neg", "abuse"];
import { kakaoExchange, kakaoSend, kakaoSendCard, kakaoDisconnect } from "./src/kakao.js";
import { buildContext, classify, categoriesFor } from "./src/classify.js";
import { statsDelta, statsDiff } from "./src/store.js";
import { itypeFields, issueTypeOf, ITYPES } from "./src/issuetype.js";
import { kstParts, statDay } from "./src/util.js";
import { SITE_URL, formatAlert, alertCard, goLink, ytHdThumb } from "./src/alerts.js";

setGlobalOptions({ region: "asia-northeast3", maxInstances: 5 });

const RANK = { viewer: 1, editor: 2, admin: 3 };

async function requireUser(req, min = "viewer") {
  if (!req.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다");
  const snap = await db.doc(`users/${req.auth.uid}`).get();
  const p = snap.exists ? snap.data() : null;
  if (!p || p.status !== "active") throw new HttpsError("permission-denied", "관리자 승인 후 사용할 수 있습니다");
  if ((RANK[p.role] || 0) < RANK[min]) throw new HttpsError("permission-denied", "권한이 없습니다");
  return { uid: req.auth.uid, ...p };
}
const wrap = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError("internal", e.message || String(e));
  }
};

// ── 수집 (5분마다) ───────────────────────────────────────────
export const collectTick = onSchedule(
  // 비용: 수집은 대부분 사이트 응답을 기다리는 시간이라 CPU 1개가 필요 없음 → 메모리에 맞는 작은 CPU(1/3)로 (과금 시간의 대부분을 차지하던 기능)
  { schedule: "every 5 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 280, memory: "512MiB", cpu: "gcf_gen1", concurrency: 1, maxInstances: 1, retryCount: 0 },
  async () => { await runCollection(); },
);

// 유튜브 분석 시스템 동기화 (30분마다): 그 시스템이 수집한 영상 중 우리에게 없는 것을 가져옴 — DB 백업(약 1GB)을 메모리 디스크에 내려받아 읽으므로 메모리 넉넉히
export const ytSyncTick = onSchedule(
  { schedule: "17,47 * * * *", timeZone: "Asia/Seoul", timeoutSeconds: 300, memory: "4GiB", cpu: 1, maxInstances: 1, retryCount: 0 },
  async () => { const { runYtSync } = await import("./src/ytSync.js"); await runYtSync(); },
);

// 가비지 정리 (매일 새벽 4시 10분): 보관 기간이 지난 가비지 글 삭제 — 일별 통계(가비지 건수)는 그대로 남음
export const cleanupGarbage = onSchedule(
  { schedule: "10 4 * * *", timeZone: "Asia/Seoul", timeoutSeconds: 540, memory: "512MiB", maxInstances: 1, retryCount: 0 },
  async () => { await cleanupOldGarbage(); },
);

// 감시 (15분마다): 이슈 급증 카톡 · 수집 멈춤/복구 관리자 카톡
export const watchTick = onSchedule(
  { schedule: "every 15 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 120, memory: "256MiB", maxInstances: 1, retryCount: 0 },
  async () => { const { runWatch } = await import("./src/watch.js"); const log = await runWatch(); if (log.length) console.log(log.join(" / ")); },
);

// 다시 분류 줄 처리 (1분마다): 설정 되돌리기·키워드 변경 뒤 지난 날들을 하루씩 다시 분류 (줄이 비면 문서 1건만 읽고 끝)
export const reclassTick = onSchedule(
  { schedule: "every 1 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 540, memory: "2GiB", maxInstances: 1, retryCount: 0 },
  async () => { const { runReclassQueue } = await import("./src/settingsTrack.js"); const r = await runReclassQueue(); if (r) console.log("다시 분류 줄", JSON.stringify(r)); },
);

// 자가 점검 (30분마다): 자동 학습 단어(이슈어·예외어·관련어·성향 사전·카톡 알림어) 정리 · 카톡 알림 스스로 고도화 · 통계 맞춤 · AI·수집·필수 알림 멈춤 감시
export const selfCheckTick = onSchedule(
  { schedule: "every 30 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 540, memory: "2GiB", maxInstances: 1, retryCount: 0 },
  async () => { const { runSelfCheck } = await import("./src/selfcheck.js"); const r = await runSelfCheck(); console.log("자가 점검", JSON.stringify({ fixed: r.fixed, warn: r.warn, ok: r.ok })); },
);
export const selfCheckRun = onCall({ timeoutSeconds: 540, memory: "2GiB" }, wrap(async (req) => {
  await requireUser(req, "admin");
  const { runSelfCheck } = await import("./src/selfcheck.js");
  return runSelfCheck({ force: true });
}));

// 지난 이슈 글 AI 성향 다시 판정 (20분마다 · Gemini 무료 하루 몫 안에서 · 새 글용 몫은 남겨 둠)
export const aiBackfillTick = onSchedule(
  { schedule: "every 20 minutes", timeZone: "Asia/Seoul", timeoutSeconds: 300, memory: "512MiB", cpu: "gcf_gen1", concurrency: 1, maxInstances: 1, retryCount: 0 },
  async () => { const { aiBackfill } = await import("./src/ai.js"); const r = await aiBackfill(await getSettings(), await getSecrets()); if (r) console.log("AI 성향 다시 판정", JSON.stringify(r)); },
);

// 키워드 자동 고도화 (매일 아침 6시 40분): 신차명·코드명 자동 추가 · 안 쓰는 자동 단어 정리 · 삭제 추천
export const autoTuneDaily = onSchedule(
  { schedule: "40 6 * * *", timeZone: "Asia/Seoul", timeoutSeconds: 540, memory: "2GiB", maxInstances: 1, retryCount: 0 },
  async () => { const { runAutoTune } = await import("./src/autotune.js"); await runAutoTune(); },
);
export const autoTuneRun = onCall({ timeoutSeconds: 540, memory: "2GiB" }, wrap(async (req) => {
  await requireUser(req, "admin");
  const { runAutoTune } = await import("./src/autotune.js");
  const log = [];
  const r = await runAutoTune({ log, force: true });
  return { ...r, log };
}));
export const autoTuneAct = onCall({ timeoutSeconds: 540, memory: "2GiB" }, wrap(async (req) => {
  const u = await requireUser(req, "admin");
  const { applyKwLog } = await import("./src/autotune.js");
  const id = String(req.data?.id || "");
  const op = req.data?.op === "apply" ? "apply" : "undo";
  if (!id) throw new HttpsError("invalid-argument", "기록 ID 가 없습니다");
  try { return await applyKwLog(id, op, u.name || u.email || u.uid); } catch (e) { throw new HttpsError("failed-precondition", e.message); }
}));

export const runNow = onCall({ timeoutSeconds: 300, memory: "512MiB" }, wrap(async (req) => {
  await requireUser(req, "admin");
  const parts = Array.isArray(req.data?.parts) ? req.data.parts : null;
  return runCollection({ force: true, parts });
}));

// ── 로그인 · 사용자 ──────────────────────────────────────────
// 로그인할 때마다 호출: 프로필이 없으면 만든다 (맨 처음 가입자는 관리자)
export const me = onCall(wrap(async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다");
  const ref = db.doc(`users/${req.auth.uid}`);
  let snap = await ref.get();
  if (!snap.exists) {
    const any = await db.collection("users").limit(1).get();
    const first = any.empty;
    await ref.set({
      email: req.auth.token.email || "",
      name: String(req.data?.name || req.auth.token.name || "").slice(0, 40),
      dept: String(req.data?.dept || "").slice(0, 40),
      role: first ? "admin" : "viewer",
      status: first ? "active" : "pending",
      alertOn: false,
      alertChannels: [],
      createdAt: FieldValue.serverTimestamp(),
    });
    snap = await ref.get();
  }
  // 로그인 이메일을 바꿨으면(확인 메일 링크를 누른 뒤) 프로필 이메일도 맞춤
  const tokMail = req.auth.token.email || "";
  const mailFix = tokMail && snap.data().email !== tokMail ? { email: tokMail } : {};
  await ref.set({ lastLoginAt: FieldValue.serverTimestamp(), ...mailFix }, { merge: true });
  if (mailFix.email) snap = await ref.get();
  if (snap.data().status === "active") await getSettings(); // 설정 문서가 없으면 기본값으로 생성
  return { uid: req.auth.uid, ...snap.data(), createdAt: null, lastLoginAt: null };
}));

export const adminCreateUser = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const { email, password, name = "", dept = "", role = "viewer" } = req.data || {};
  if (!email || !RANK[role]) throw new HttpsError("invalid-argument", "이메일·권한을 확인해 주세요");
  const auth = getAuth();
  let user;
  try {
    user = await auth.getUserByEmail(email); // 같은 프로젝트의 다른 시스템에 이미 있는 계정이면 그대로 사용
  } catch {
    if (!password || password.length < 6) throw new HttpsError("invalid-argument", "비밀번호는 6자 이상");
    user = await auth.createUser({ email, password, displayName: name });
  }
  await db.doc(`users/${user.uid}`).set({
    email, name, dept, role, status: "active", alertOn: false, alertChannels: [], createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { uid: user.uid };
}));

// 이 시스템에서만 삭제 (로그인 계정은 같은 프로젝트의 유튜브 시스템과 함께 쓰므로 기본은 남김)
export const adminDeleteUser = onCall(wrap(async (req) => {
  const me = await requireUser(req, "admin");
  const { uid, deleteAccount = false } = req.data || {};
  if (!uid || uid === me.uid) throw new HttpsError("invalid-argument", "자기 자신은 삭제할 수 없습니다");
  await Promise.all([db.doc(`users/${uid}`).delete(), db.doc(`kakao/${uid}`).delete()]);
  if (deleteAccount) await getAuth().deleteUser(uid).catch(() => {});
  return { ok: true };
}));

// ── API 키 (서버 전용 저장소) ─────────────────────────────────
const SECRET_KEYS = ["naverKeys", "youtubeKeys", "geminiKey", "geminiPaidKey", "claudeKey", "kakaoRestKey", "kakaoSecret", "metaAppId", "metaAppSecret"];
export const saveSecrets = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const patch = {};
  for (const k of SECRET_KEYS) if (typeof req.data?.[k] === "string") patch[k] = req.data[k].trim();
  if (Object.keys(patch).length) await SECRETS_REF().set(patch, { merge: true });
  // Gemini 키를 다시 넣으면 한도 초과로 잠시 쉬던 것도 바로 풀어 줌
  if (patch.geminiKey) await db.doc("state/ai").set({ geminiBlockedUntil: 0 }, { merge: true });
  // 카카오 REST API 키는 로그인 주소에 그대로 보이는 공개 값이라 화면에서도 쓸 수 있게 설정에 복사
  const site = typeof req.data?.siteUrl === "string" && /^https:\/\//.test(req.data.siteUrl) ? req.data.siteUrl.replace(/\/$/, "") : null;
  if ("kakaoRestKey" in patch || site) {
    await SETTINGS_REF().set({ ...("kakaoRestKey" in patch ? { kakaoClientId: patch.kakaoRestKey } : {}), ...(site ? { siteUrl: site } : {}) }, { merge: true });
  }
  // Meta 앱 ID 도 로그인 주소에 보이는 공개 값이라 화면에서 쓸 수 있게
  if ("metaAppId" in patch) {
    await SETTINGS_REF().set({ metaAppId: patch.metaAppId }, { merge: true });
  }
  return secretsInfo(await getSecrets());
}));
function secretsInfo(s) {
  const lines = (t) => String(t || "").split(/\n/).map((x) => x.trim()).filter(Boolean).length;
  const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
  return {
    naverKeys: lines(s.naverKeys), youtubeKeys: words(s.youtubeKeys), geminiKey: !!s.geminiKey, geminiPaidKey: !!s.geminiPaidKey, claudeKey: !!s.claudeKey,
    kakaoRestKey: !!s.kakaoRestKey, kakaoSecret: !!s.kakaoSecret, ingestToken: !!s.ingestToken, dailyToken: !!s.dailyToken,
    metaAppId: !!s.metaAppId, metaAppSecret: !!s.metaAppSecret,
    instagram: s.igToken ? { username: s.igUsername || "", page: s.igPage || "", expiresAt: s.igTokenExp || null } : null,
  };
}
export const secretsStatus = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const ig = await getState("instagram").catch(() => ({}));
  const auto = Object.entries(ig.auto || {}).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(([u, a]) => ({ u, at: a.at || 0, hit: a.hit || 0 }));
  return { ...secretsInfo(await getSecrets()), igAuto: auto, igCand: Object.values(ig.cand || {}).length };
}));

// 설정 되돌리기 (항목별)
export const resetSettings = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const key = req.data?.key;
  if (!(key in DEFAULT_SETTINGS)) throw new HttpsError("invalid-argument", "알 수 없는 항목");
  await SETTINGS_REF().set({ [key]: DEFAULT_SETTINGS[key], updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { ok: true };
}));

// ── 카카오톡 ─────────────────────────────────────────────────
export const kakaoConnect = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  const { code, redirectUri } = req.data || {};
  if (!code || !redirectUri) throw new HttpsError("invalid-argument", "카카오 인증 코드가 없습니다");
  await kakaoExchange(u.uid, code, redirectUri);
  await db.doc(`users/${u.uid}`).set({ alertOn: true }, { merge: true });
  return { ok: true };
}));
export const kakaoTest = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  const s = await getSettings();
  const site = s.siteUrl || SITE_URL;
  const secrets = await getSecrets();
  await kakaoSend(u.uid, `🔔 [테스트] 현대차 온라인 이슈 모니터링\n\n알림이 잘 연결되었습니다.\n이슈 게시물이 수집되면 아래처럼 카드로 알려 드립니다.`, `${site}/#/posts`, secrets, "시스템 열기");
  // 카드 모양 미리보기: 최근 카톡 발송된 유튜브 1건 + 그 밖의 채널 1건 (없으면 최근 이슈 글)
  const recent = await db.collection("posts").orderBy("alertedAt", "desc").limit(30).get().catch(() => null);
  const list = (recent?.docs || []).map((d) => ({ id: d.id, ...d.data() }));
  const pick = [list.find((p) => p.channel === "youtube"), list.find((p) => p.channel !== "youtube")].filter(Boolean);
  const notes = [];
  await ytHdThumb(pick);
  for (const p of pick) {
    const link = goLink(site, p.url, p.id);
    const r = await kakaoSendCard(u.uid, alertCard(p, link, site, "[테스트]"), `[테스트]\n${formatAlert(p)}`.slice(0, 200), link, secrets);
    if (r?.fallback) notes.push(r.fallback);
  }
  return { ok: true, cards: pick.length, fallback: notes[0] || "" };
}));
// 담당자가 고른 글을 카톡으로 바로 보내기 (나에게 · 알림 받는 모든 담당자)
// 웹 푸시: 이 기기에서 알림 받기 · 끄기 · 시험 알림
export const pushSubscribe = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  const { subscribe, getVapid } = await import("./src/webpush.js");
  if (req.data?.keyOnly) return { publicKey: (await getVapid()).publicKey };
  await subscribe(u.uid, req.data?.sub, req.data?.ua, req.data?.dev);
  return { ok: true };
}));
export const pushUnsubscribe = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  await (await import("./src/webpush.js")).unsubscribe(u.uid, req.data?.endpoint);
  return { ok: true };
}));
export const pushTest = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  const msg = req.data?.kind === "spike"
    ? { title: "🚨 이슈 급증 · (시험) 그랜저 + 화재", body: "최근 2시간 6건 (평소 0.2건)\n· 시험 알림입니다", url: "/#/dashboard", tag: "test-spike", icon: "/img/app-spike-192.png?v=4", urgent: true }
    : { title: "🔔 시험 알림 · 온라인 이슈 모니터링", body: "이 기기로 이슈 알림이 옵니다. 폰이 잠겨 있어도 잠금화면에 뜹니다.", url: "/#/dashboard", tag: "test", icon: "/img/app-kakao-192.png?v=4" };
  const r = await (await import("./src/webpush.js")).sendToUsers({ [u.uid]: [msg] });
  return r;
}));

export const kakaoShare = onCall({ timeoutSeconds: 120 }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const ids = [...new Set((req.data?.ids || []).map(String))];
  if (!ids.length) throw new HttpsError("invalid-argument", "보낼 게시물을 고르세요");
  if (ids.length > 20) throw new HttpsError("invalid-argument", "카톡 발송은 한 번에 20건까지 고를 수 있습니다");
  const secrets = await getSecrets();
  if (!secrets.kakaoRestKey) throw new HttpsError("failed-precondition", "카카오 키가 없습니다 (설정 → API 키)");
  const snaps = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
  const posts = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
  await ytHdThumb(posts);
  // 사고 글: '전달용 복사하기' 글에 시각·장소를 넣으려고 기사 본문을 읽어 둠 (AI 없이 · 본문 첫 문장에서 규칙으로)
  try {
    const { fetchArticle } = await import("./src/alertAi.js");
    const { shareText, newsOrig } = await import("./src/alerts.js");
    await Promise.all(posts.filter((p) => p.channel === "news" && /^https?:/.test(p.url || "") && shareText(p) && (!p.aiBrief || (/news\.google\./.test(p.url) && !p.origUrl))).slice(0, 10).map(async (p) => {
      // 구글 뉴스 글은 원문 기사 주소를 찾아 그 주소로 (전달 글 주소·본문 모두)
      if (/news\.google\./.test(p.url) && !p.origUrl) { const o = await newsOrig(p); if (o?.orig) p._orig = o.orig; }
      if (p.aiBrief) return;
      const a = await fetchArticle(p._orig || p.origUrl || p.url); if (a.text) p._body = a.text;
    }));
  } catch (e) { console.error("share body", e); }
  let people;
  if (req.data?.to === "all") {
    const q = await db.collection("users").where("status", "==", "active").where("alertOn", "==", true).get();
    people = q.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((p) => p.kakaoConnected);
  } else people = [u];
  if (!people.some((p) => p.kakaoConnected)) throw new HttpsError("failed-precondition", req.data?.to === "all" ? "카톡을 연결하고 알림을 켠 담당자가 없습니다" : "먼저 '내 알림 · 정보'에서 카카오톡을 연결해 주세요");
  const s = await getSettings();
  const site = s.siteUrl || SITE_URL;
  const who = u.name || u.email || "담당자";
  let sent = 0;
  const fails = [];
  const got = [];
  for (const p of people.filter((x) => x.kakaoConnected)) {
    try {
      for (const post of posts) {
        const link = goLink(site, post.url, post.id);
        await kakaoSendCard(p.uid, alertCard(post, link, site, `📢 ${who} 공유`), `📢 ${who} 공유\n${formatAlert(post)}`.slice(0, 200), link, secrets);
        sent++;
      }
      got.push(p.name || p.email || p.uid);
    } catch (e) { fails.push(`${p.name || p.email}: ${e.message}`); }
  }
  if (got.length) {
    // 카톡 알림 스스로 고도화: 자동 알림이 안 갔던 글을 담당자가 직접 공유 = 알렸어야 할 글
    try { const { tallyAlert } = await import("./src/autotune.js"); await tallyAlert(posts.filter((p) => !p.alerted), "up"); } catch (e) { console.error("tallyAlert", e); }
    const batch = db.batch();
    for (const post of posts) batch.update(db.doc(`posts/${post.id}`), { alerted: true, alertedAt: new Date(), alertedTo: FieldValue.arrayUnion(...got.slice(0, 20)) });
    await batch.commit();
  }
  return { sent, people: got, fails };
}));
export const kakaoUnlink = onCall(wrap(async (req) => {
  const u = await requireUser(req);
  await kakaoDisconnect(u.uid);
  return { ok: true };
}));

// ── AI 성향 재분석 ───────────────────────────────────────────
export const analyze = onCall({ timeoutSeconds: 300 }, wrap(async (req) => {
  await requireUser(req, "editor");
  const ids = [...new Set((req.data?.ids || []).map(String))].slice(0, 100);
  if (!ids.length) throw new HttpsError("invalid-argument", "분석할 게시물을 고르세요");
  const snaps = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
  const posts = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
  const log = [];
  const res = await analyzePosts(posts, await getSettings(), await getSecrets(), log);
  await applySentiment(res, new Map(posts.map((p) => [p.id, p])));
  return { results: res, log };
}));

// 담당자가 고른 글을 가비지로 (또는 되돌리기): 카테고리 · 일별 통계 · 실시간 피드를 함께 바꿈
// manualGarbage 표시가 있으면 '다시 분류'를 해도 가비지로 남음
export const moveToGarbage = onCall({ timeoutSeconds: 120 }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const ids = [...new Set((req.data?.ids || []).map(String))].slice(0, 300);
  const undo = !!req.data?.undo;
  // toIssue: 가비지에서 제외 → 담당자가 이슈로 지정 (다시 분류해도 이슈로 남음)
  const toIssue = req.data?.mode === "issue";
  // unfav: 관심 동호회·관심 유튜브에서 '이슈 제외' → 관심 카테고리에서만 빠지고 동호회(네이버 전체)·유튜브(전체)로 (카톡 알림도 끔 · 다시 분류해도 유지)
  const unFav = req.data?.mode === "unfav";
  if (!ids.length) throw new HttpsError("invalid-argument", "게시물을 고르세요");
  const ctx = buildContext(await getSettings());
  const snaps = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
  const batch = db.batch();
  const inc = {}; // 날짜별 통계 차이 (statsDiff 를 더해 감)
  const addDiff = (day, d) => { const t = (inc[day] ||= {}); const go = (src, dst) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") go(v, (dst[k] ||= {})); else dst[k] = (dst[k] || 0) + v; } }; go(d, t); };
  let n = 0;
  for (const s of snaps) {
    if (!s.exists) continue;
    const p = s.data();
    let next;
    if (unFav) {
      if (p.favOut === !undo) continue;
      next = { favOut: !undo, ...(undo ? {} : { alert: false, must: false }) };
    } else if (toIssue) {
      if ((p.isIssue || p.must) && !p.manualGarbage) continue;
      next = { isIssue: true, manualIssue: true, manualGarbage: false };
    } else if (!undo) {
      if (!(p.isIssue || p.must) && p.manualGarbage) continue;
      next = { isIssue: false, must: false, alert: false, manualGarbage: true, manualIssue: false };
    } else {
      if (!p.manualGarbage) continue;
      const cls = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
      next = { isIssue: !!cls?.isIssue, must: !!cls?.must, alert: !!cls?.alert, manualGarbage: false };
    }
    next.cats = categoriesFor({ ...p, ...next }, ctx.categories);
    if (!unFav) Object.assign(next, itypeFields({ ...p, ...next })); // 이슈 ↔ 가비지면 이슈 구분도 다시
    next.editedBy = u.uid;
    next.editedAt = FieldValue.serverTimestamp();
    batch.update(s.ref, next);
    n++;
    // 일별 통계: 이 글이 바뀌기 전과 뒤의 차이를 그대로 (카테고리·이슈/가비지·채널·성향·시간대·지역·차종·안전 모두)
    addDiff(statDay(p), statsDiff(p, { ...p, ...next }));
  }
  const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
  for (const [day, fields] of Object.entries(inc)) { const data = asInc(fields); if (Object.keys(data).length) batch.set(db.doc(`stats/${day}`), data, { merge: true }); }
  if (n) await batch.commit();
  // 조회수·댓글수 TOP 의 이슈 표시도 맞춤
  if (n) { try { await (await import("./src/topStats.js")).syncTopFlags(ids); } catch (e) { console.error("syncTopFlags", e); } }
  // 자동 고도화: 담당자가 올리고 내린 글을 학습 자료로 모음
  if (n && !undo && !unFav) { try { const { tallyManual } = await import("./src/autotune.js"); await tallyManual(snaps.filter((x) => x.exists).map((x) => x.data()), toIssue ? "up" : "down"); } catch (e) { console.error("tallyManual", e); } }
  // 카톡 알림이 간 글을 가비지로 내림 = 안 알려도 될 글 (카톡 알림 스스로 고도화)
  if (n && !undo && !toIssue && !unFav) { try { const { tallyAlert } = await import("./src/autotune.js"); await tallyAlert(snaps.filter((x) => x.exists && x.data().alerted && !x.data().manualGarbage).map((x) => x.data()), "down"); } catch (e) { console.error("tallyAlert", e); } }
  // 실시간 피드의 '이슈' 표시도
  const live = db.doc("status/live");
  await db.runTransaction(async (tx) => {
    const s = await tx.get(live);
    const items = s.exists ? s.data().items || [] : [];
    if (!unFav && items.some((x) => ids.includes(x.id))) tx.update(live, { items: items.map((x) => (ids.includes(x.id) ? { ...x, isIssue: undo || toIssue } : x)) });
  });
  return { moved: n };
}));

// 담당자가 이슈 구분을 직접 바꿈 (품질·응대·결품·리콜·사건・사고·보안・유출 · "none" 구분 없음 · "" 자동으로 되돌림)
//  itypeManual 로 남겨 다시 분류해도 유지 · 일별 통계(대시보드 이슈 구분별)와 실시간 피드 배지도 함께
export const setIssueType = onCall({ timeoutSeconds: 60 }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const ids = [...new Set((req.data?.ids || []).map(String))].slice(0, 300);
  const t = String(req.data?.itype ?? "");
  if (!ids.length) throw new HttpsError("invalid-argument", "게시물을 고르세요");
  if (t && t !== "none" && !ITYPES.includes(t)) throw new HttpsError("invalid-argument", "알 수 없는 이슈 구분");
  const snaps = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
  const batch = db.batch();
  const inc = {};
  const addDiff = (day, d) => { const o = (inc[day] ||= {}); const go = (src, dst) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") go(v, (dst[k] ||= {})); else dst[k] = (dst[k] || 0) + v; } }; go(d, o); };
  const after = new Map();
  let n = 0;
  for (const s of snaps) {
    if (!s.exists) continue;
    const p = s.data();
    const next = { itypeManual: t ? t : FieldValue.delete(), editedBy: u.uid, editedAt: FieldValue.serverTimestamp() };
    if (!p.itypeKw) next.itypeKw = itypeFields({ ...p, isIssue: true }).itypeKw; // 예전 글: 사고 낱말이 없으면 채움
    const np = { ...p, itypeManual: t || undefined, itypeKw: next.itypeKw || p.itypeKw };
    if ((p.itypeManual || "") === t) continue;
    batch.update(s.ref, next);
    after.set(s.id, np);
    n++;
    addDiff(statDay(p), statsDiff(p, np));
  }
  const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
  for (const [day, fields] of Object.entries(inc)) { const data = asInc(fields); if (Object.keys(data).length) batch.set(db.doc(`stats/${day}`), data, { merge: true }); }
  if (n) await batch.commit();
  if (n) {
    const live = db.doc("status/live");
    await db.runTransaction(async (tx) => {
      const s = await tx.get(live);
      const items = s.exists ? s.data().items || [] : [], issues = s.exists ? s.data().issues || [] : [];
      const fix = (x) => { const np = after.get(x.id); if (!np) return x; const it = issueTypeOf(np); const { it: _a, itk: _b, ...rest } = x; return it ? { ...rest, it, itk: (np.itypeKw || []).slice(0, 3) } : rest; };
      if ([...items, ...issues].some((x) => after.has(x.id))) tx.update(live, { items: items.map(fix), issues: issues.map(fix) });
    });
  }
  return { changed: n };
}));

// '글 직접 추가'에서 주소만 넣으면 제목 · 작성 일시 · 요약 자동 입력
export const previewPostUrl = onCall({ timeoutSeconds: 30 }, wrap(async (req) => {
  await requireUser(req, "editor");
  const url = String(req.data?.url || "").trim();
  if (!/^https?:\/\//.test(url)) throw new HttpsError("invalid-argument", "주소(http…)를 넣어 주세요");
  const { previewUrl } = await import("./src/preview.js");
  return previewUrl(url, await getSecrets());
}));

// 담당자가 글을 직접 추가 (수집이 놓친 글): 주소로 채널을 정하고 다른 글과 같게 분류 · 저장
export const addPostManual = onCall({ timeoutSeconds: 60 }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const url = String(req.data?.url || "").trim();
  const title = String(req.data?.title || "").trim().slice(0, 300);
  if (!/^https?:\/\//.test(url) || !title) throw new HttpsError("invalid-argument", "주소(http…)와 제목을 넣어 주세요");
  const host = (() => { try { return new URL(url).hostname.replace(/^(www|m)\./, ""); } catch { return ""; } })();
  let channel = "news", source = String(req.data?.source || "").trim().slice(0, 80), sourceId = "";
  const q = (k) => { try { return new URL(url).searchParams.get(k) || ""; } catch { return ""; } };
  if (/ppomppu\.co\.kr$/.test(host)) { channel = "ppomppu"; sourceId = `ppomppu:${q("id") || "car"}`; source ||= q("id") === "freeboard" ? "뽐뿌 자유게시판" : "뽐뿌 자동차포럼"; }
  else if (/bobaedream\.co\.kr$/.test(host)) { channel = "bobae"; sourceId = `bobae:${q("code") || "national"}`; source ||= "보배드림"; }
  else if (/clien\.net$/.test(host)) { channel = "clien"; sourceId = `clien:${(url.match(/\/board\/([^/?#]+)/) || [])[1] || ""}`; source ||= "클리앙"; }
  else if (/cafe\.naver\.com$/.test(host)) { channel = "cafe"; sourceId = (url.match(/cafe\.naver\.com\/([\w-]+)\/\d+/) || [])[1] || ""; }
  else if (/blog\.naver\.com$/.test(host)) { channel = "blog"; sourceId = (url.match(/blog\.naver\.com\/([\w-]+)/) || [])[1] || ""; }
  else if (/youtube\.com$|youtu\.be$/.test(host)) channel = "youtube";
  else if (/instagram\.com$/.test(host)) channel = "instagram";
  const d = req.data?.postedAt ? new Date(req.data.postedAt) : null;
  const item = { channel, url, title, desc: String(req.data?.desc || "").slice(0, 400), source, sourceId, postedAt: d && !isNaN(d) ? d : null, requireMatch: false, via: "manual" };
  const ctx = buildContext(await getSettings());
  const { ingest } = await import("./src/store.js");
  const log = [];
  const created = await ingest([item], ctx, log);
  if (!created.length) {
    const cls = classify(item, ctx);
    if (!cls) throw new HttpsError("failed-precondition", "제외어에 걸려 저장하지 않았습니다 (설정 → 키워드의 제외어 확인)");
    return { created: 0, exists: true };
  }
  await db.doc(`posts/${created[0].id}`).update({ addedBy: u.name || u.email || u.uid }).catch(() => {});
  return { created: 1, id: created[0].id, channel, isIssue: !!(created[0].isIssue || created[0].must), cats: created[0].cats };
}));

// 담당자가 성향 지정: 게시물 + 통계 + 실시간 피드를 함께 바꿈
export const setSentiment = onCall(wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const ids = [...new Set((req.data?.ids || []).map(String))].slice(0, 300);
  const sentiment = String(req.data?.sentiment || "");
  if (!ids.length || !SENT_LABELS.includes(sentiment)) throw new HttpsError("invalid-argument", "게시물과 성향을 고르세요");
  const reason = `${u?.name || "담당자"} 지정`;
  const n = await applySentiment(ids.map((id) => ({ id, sentiment, by: "manual", reason })), new Map(), { editedBy: req.auth.uid, editedAt: FieldValue.serverTimestamp() });
  return { updated: n, reason };
}));

// ── 키워드·카테고리를 바꾼 뒤 최근 글 다시 분류 + 통계 다시 계산 ─────────
export const reclassify = onCall({ timeoutSeconds: 540, memory: "2GiB" }, wrap(async (req) => {
  await requireUser(req, "admin");
  const days = Math.min(31, Math.max(1, Number(req.data?.days) || 3));
  const { reclassifyRange } = await import("./src/settingsTrack.js");
  return reclassifyRange(days);
}));

// 설정 저장 (관리자): 키워드·카테고리·관심 채널·성향 사전은 바뀌기 전 값을 기록에 남김
export const saveSettingsTracked = onCall(wrap(async (req) => {
  const u = await requireUser(req, "admin");
  const patch = req.data?.patch || {};
  if (typeof patch !== "object" || !Object.keys(patch).length) throw new HttpsError("invalid-argument", "저장할 내용이 없습니다");
  const { saveTracked } = await import("./src/settingsTrack.js");
  return saveTracked(patch, u.name || u.email || u.uid);
}));

// 설정 변경 기록에서 '이 시점으로 되돌리기' (관리자)
export const restoreSettings = onCall({ timeoutSeconds: 540, memory: "2GiB" }, wrap(async (req) => {
  const u = await requireUser(req, "admin");
  const d = await db.doc(`settingsHistory/${String(req.data?.id || "")}`).get();
  if (!d.exists) throw new HttpsError("not-found", "기록을 찾을 수 없습니다");
  const h = d.data();
  const patch = {};
  for (const k of h.keys || []) if (h.before?.[k] !== undefined && h.before[k] !== null) patch[k] = h.before[k];
  if (!Object.keys(patch).length) throw new HttpsError("failed-precondition", "되돌릴 값이 없습니다");
  const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
  await saveTracked(patch, `되돌리기: ${u.name || u.email || u.uid}`);
  await d.ref.update({ restoredAt: new Date(), restoredBy: u.name || u.email || u.uid });
  const r = await reclassifyRange(31);
  return { ok: true, keys: Object.keys(patch), ...r };
}));



// ── 크롬 확장(수집 도우미)이 보내는 글 받기: 사이트가 서버 접속을 막는 곳(뽐뿌 등)을 담당자 PC 크롬이 읽어 보냄 ──
export const ingestExternal = onRequest({ timeoutSeconds: 300, memory: "512MiB", cpu: "gcf_gen1", concurrency: 1, invoker: "public" }, async (req, res) => {
  if (req.method !== "POST" && req.method !== "GET") { res.status(405).json({ error: "GET·POST 만 받습니다" }); return; }
  const token = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const secrets = await getSecrets();
  const same = (t) => !!t && token.length === t.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(t));
  // 일일동향 확장 전용 토큰: 결과 맞춤(issueSync)·데일리 DB 보관(dailyBackup)만 받음 (수집 도우미 토큰과 따로 · 담당자 요청 2027-01-02)
  const daily = same(secrets.dailyToken) && req.method === "POST" && req.body && (req.body.issueSync || req.body.dailyBackup);
  const ok = same(secrets.ingestToken) || daily;
  if (!ok) { res.status(401).json({ error: "수집 토큰이 맞지 않습니다 (시스템 설정 → API 키 → 크롬 수집 도우미)" }); return; }
  try {
    if (req.method === "GET") { res.json(await extensionConfig(secrets)); return; }
    if (daily && req.body.dailyBackup) { res.json({ dailyBackup: await (await import("./src/dailyBackup.js")).dailyBackup(req.body.dailyBackup, req.body.client) }); return; }
    res.json(await ingestFromExtension(daily ? { issueSync: req.body.issueSync, client: req.body.client } : req.body || {}, secrets));
  } catch (e) {
    res.status(500).json({ error: e.message || String(e) });
  }
});

// 일일동향 데일리 DB 웹 보관 현황 (관리자 설정 화면)
export const dailyBackupStatus = onCall({ timeoutSeconds: 60 }, wrap(async (req) => {
  await requireUser(req, "admin");
  return (await import("./src/dailyBackup.js")).backupStatus();
}));

// 웹 데일리 DB 화면 (로그인한 사용자 누구나 보기·받기)
export const dailyDbIndex = onCall({ timeoutSeconds: 120, memory: "1GiB" }, wrap(async (req) => {
  await requireUser(req);
  return (await import("./src/dailyBackup.js")).dailyDbIndex();
}));
export const dailyDbRun = onCall({ timeoutSeconds: 60, memory: "512MiB" }, wrap(async (req) => {
  await requireUser(req);
  return (await import("./src/dailyBackup.js")).dailyDbRun(req.data?.id, !!req.data?.full);
}));
export const dailyDbSafety = onCall({ timeoutSeconds: 60, memory: "512MiB" }, wrap(async (req) => {
  await requireUser(req);
  return (await import("./src/dailyBackup.js")).dailyDbSafety(req.data?.day || "");
}));
// 수집·결과 화면에서 노란색 · 보고 필요 고치기 (편집 권한 이상) → 확장 프로그램이 가져가 반영
export const dailyDbEdit = onCall({ timeoutSeconds: 30, memory: "256MiB" }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  return (await import("./src/dailyBackup.js")).dailyDbEdit(req.data || {}, u.name || u.uid);
}));
// 웹에서 만든 PPT·RAW 저장 (편집 권한 이상) → 확장이 가져가 자기 저장소에 넣고 보관함에 올림
export const dailyWebSave = onCall({ timeoutSeconds: 120, memory: "512MiB" }, wrap(async (req) => {
  const u = await requireUser(req, "editor");
  const m = await import("./src/dailyBackup.js");
  if (req.data?.op === "pending") return { saves: await m.webSavesPending() };
  return m.dailyWebSave(req.data || {}, u.name || u.uid);
}));
// 일일동향 확장 내려받기 (설정 → 💻 새 PC 에 설치하기 · 편집 권한 이상): 배포 때 확장 가지에서 만든 zip 을 비공개 저장소에서
export const dailyExtension = onCall({ timeoutSeconds: 60, memory: "256MiB" }, wrap(async (req) => {
  await requireUser(req, "editor");
  const { getStorage } = await import("firebase-admin/storage");
  const b = getStorage().bucket("linesquare--monitor-daily");
  const [vb] = await b.file("ext/daily-version.json").download().catch(() => [null]);
  const ver = vb ? JSON.parse(vb.toString()) : {};
  if (req.data?.op === "version") return ver;
  const [zb] = await b.file("ext/daily-extension.zip").download().catch(() => [null]);
  if (!zb) throw new HttpsError("not-found", "아직 준비된 확장 파일이 없어요 (다음 배포 때 생겨요)");
  return { version: ver.version || "", b64: zb.toString("base64") };
}));
// 웹 일일동향 설정: 보기(누구나) · 고치기(편집 권한 이상) → 수집 PC 확장이 1분 안에 가져가 적용
export const dailySettings = onCall({ timeoutSeconds: 30, memory: "256MiB" }, wrap(async (req) => {
  const m = await import("./src/dailyBackup.js");
  if (req.data?.op === "get") { await requireUser(req); return m.settingsGet(); }
  const u = await requireUser(req, "editor");
  return m.settingsSave(req.data?.patch || {}, u.name || u.uid);
}));
// 웹 수집 화면: 수집 PC 상태·진행 보기 (누구나) · 수집 시작·중지 (편집 권한 이상) → 확장이 1분 안에 가져가 실행
export const dailyCollect = onCall({ timeoutSeconds: 30, memory: "256MiB" }, wrap(async (req) => {
  const m = await import("./src/dailyBackup.js");
  const op = req.data?.op;
  if (op === "status") { await requireUser(req); return m.collectStatus(); }
  if (op === "liveRun") { await requireUser(req); return { run: await m.liveRunGet() }; }
  const u = await requireUser(req, "editor");
  return m.collectCmd(req.data || {}, u.name || u.uid);
}));
// 파일 받기: /api/daily-file?path=…&name=… · Authorization: Bearer <로그인 토큰>
export const dailyDbFile = onRequest({ timeoutSeconds: 300, memory: "512MiB", invoker: "public" }, async (req, res) => {
  try {
    const tok = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const dec = await getAuth().verifyIdToken(tok).catch(() => null);
    if (!dec) { res.status(401).json({ error: "로그인이 필요합니다" }); return; }
    const u = (await db.doc(`users/${dec.uid}`).get()).data();
    if (!u || u.status !== "active") { res.status(403).json({ error: "관리자 승인 후 사용할 수 있습니다" }); return; }
    await (await import("./src/dailyBackup.js")).streamFile(String(req.query.path || ""), res, String(req.query.name || ""));
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ error: e.message || String(e) });
  }
});

// 수집 도우미 토큰 새로 만들기 (관리자) — 만든 값은 이 응답에서만 보임
export const makeIngestToken = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const token = crypto.randomBytes(24).toString("hex");
  // kind "daily": 일일동향 확장 전용 토큰 (수집 도우미 토큰은 그대로)
  await SECRETS_REF().set(req.data?.kind === "daily" ? { dailyToken: token } : { ingestToken: token }, { merge: true });
  return { token };
}));

// 인스타그램 연결 (관리자): 페이스북 로그인 코드 → 서버가 토큰 보관
export const instagramConnect = onCall(wrap(async (req) => {
  await requireUser(req, "admin");
  const { code, redirectUri } = req.data || {};
  if (!code || !redirectUri) throw new HttpsError("invalid-argument", "페이스북 로그인 코드가 없습니다");
  return igConnect(code, redirectUri, await getSecrets());
}));

// 카톡 '게시물 보기' → 저장된 글의 원문 주소로 바로 이동 (글 ID 로 찾음 · 저장된 주소로만 이동)
export const openPost = onRequest({ timeoutSeconds: 20, memory: "256MiB", invoker: "public" }, async (req, res) => {
  const id = String(req.query.id || "").replace(/[^\w-]/g, "").slice(0, 60);
  try {
    const d = id ? await db.doc(`posts/${id}`).get() : null;
    const p = d?.exists ? d.data() : {};
    let url = String(p.url || "");
    // 회원만 보는 동호회 글 → 네이버 카페 검색(제목)으로 열어 검색 결과에서 확인
    if (p.channel === "cafe" && p.title) {
      const { cafeSlug, lockedCafes, cafeSearchUrl } = await import("./src/cafeAuthors.js");
      const slug = cafeSlug(url);
      if (slug && (await lockedCafes()).has(slug)) url = cafeSearchUrl(p.title);
    }
    if (/^https?:\/\//i.test(url)) { res.set("Cache-Control", "private, max-age=0"); return res.redirect(302, url); }
  } catch {}
  res.redirect(302, "/");
});
