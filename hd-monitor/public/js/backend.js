// 데이터 연결: Firebase (Auth · Firestore 'hdmon' 데이터베이스 · Functions 서울 리전)
// 주소 끝에 ?demo 를 붙이면 Firebase 없이 예시 데이터로 화면만 볼 수 있음
const V = "10.14.1";
export const IS_DEMO = new URLSearchParams(location.search).has("demo");

export async function createBackend() {
  if (IS_DEMO) return (await import("./demo.js")).createDemoBackend();

  const cfg = await (await fetch("/__/firebase/init.json")).json();
  const [{ initializeApp }, A, F, Fn] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-functions.js`),
  ]);
  const app = initializeApp(cfg);
  // 이메일 로그인만 쓰므로 팝업·리디렉트용 숨은 창(firebaseapp.com iframe)을 띄우지 않음 → 인스타·카톡 앱 안 브라우저에서 로그인이 멈추던 문제 줄임
  // 로그인 유지: localStorage 를 먼저 (아이폰 Safari 는 다른 앱 갔다 돌아오면 IndexedDB 연결이 끊겨 로그인이 풀려 보이는 일이 잦음)
  // 예전에 IndexedDB 에 저장된 로그인은 처음 열 때 localStorage 로 자동으로 옮겨짐
  let auth;
  try { auth = A.initializeAuth(app, { persistence: [A.browserLocalPersistence, A.indexedDBLocalPersistence, A.browserSessionPersistence] }); } catch { auth = A.getAuth(app); }
  const db = F.getFirestore(app, "hdmon");
  const fns = Fn.getFunctions(app, "asia-northeast3");
  const call = async (name, data) => {
    try {
      return (await Fn.httpsCallable(fns, name, { timeout: 540000 })(data)).data;
    } catch (e) {
      throw new Error(e.message?.replace(/^.*?:\s*/, "") || String(e));
    }
  };
  const { collection, doc, getDoc, getDocs, setDoc, updateDoc, query, where, orderBy, limit, startAfter, onSnapshot, Timestamp, serverTimestamp, getCountFromServer } = F;
  // '가비지 포함 검색': 카테고리의 채널(1개면 ==, 여럿이면 in) + 관심 여부
  const scopeCons = (sc) => !sc ? [] : [
    sc.channels.length === 1 ? where("channel", "==", sc.channels[0]) : where("channel", "in", sc.channels.slice(0, 10)),
    ...(sc.fav ? [where("fav", "==", true)] : []),
  ];

  return {
    demo: false,
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signUp: async (email, pw) => A.createUserWithEmailAndPassword(auth, email, pw),
    signOut: () => A.signOut(auth),
    resetPw: (email) => A.sendPasswordResetEmail(auth, email),
    // 이메일 변경: 현재 비밀번호로 다시 확인한 뒤 새 이메일로 확인 메일 (링크를 누르면 로그인 이메일이 바뀜)
    changeEmail: async (email, pw) => {
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, pw));
      await A.verifyBeforeUpdateEmail(u, email);
    },
    currentEmail: () => auth.currentUser?.email,
    me: (extra) => call("me", extra || {}),

    getSettings: async () => (await getDoc(doc(db, "settings/main"))).data(),
    watchSettings: (cb) => onSnapshot(doc(db, "settings/main"), (s) => cb(s.data())),
    saveSettings: (patch, who) => setDoc(doc(db, "settings/main"), { ...patch, ...(who ? { lastEditBy: who } : {}), updatedAt: serverTimestamp() }, { merge: true }),
    resetSettings: (key) => call("resetSettings", { key }),

    // sents: 성향으로 서버에서 거름 (화면에서 3,000건만 읽고 거르면 적은 성향 글을 못 찾음)
    // scope: '가비지 포함 검색' — 카테고리 대신 전체 글에서 그 카테고리의 채널(·관심 여부)로 고름 → 이슈 글 + 가비지 글이 한 줄로 최신순
    //  (지역·성향은 화면에서 거름 · 색인: cats + channel (+ fav) + 시각)
    async listPosts({ cat = "all", from, to, sort = "time", pageSize = 200, cursor = null, sents = null, region = null, issue = false, scope = null }) {
      const cons = [where("cats", "array-contains", scope ? "all" : cat), ...scopeCons(scope)];
      if (scope) { sents = null; region = null; issue = false; }
      if (issue) cons.push(where("isIssue", "==", true)); // '이슈 글만': 서버에서 거름 (글 많은 날 목록·건수가 대시보드와 달랐던 문제)
      if (region) cons.push(where("region", "==", region)); // 지도에서 누른 지역: 서버에서 바로 거름 (글이 많은 날 목록에서 빠지던 문제)
      if (sents?.length) cons.push(where("sentiment", "in", sents.slice(0, 10)));
      if (from) cons.push(where(sort, ">=", Timestamp.fromDate(from)));
      if (to) cons.push(where(sort, "<", Timestamp.fromDate(to)));
      cons.push(orderBy(sort, "desc"), limit(pageSize));
      if (cursor) cons.push(startAfter(cursor));
      let snap;
      try { snap = await getDocs(query(collection(db, "posts"), ...cons)); }
      catch (e) {
        // 새 색인을 만드는 중이면 '이슈 글만'을 빼고 불러옴 (화면에서 거름)
        if (scope && /index|failed-precondition/i.test(`${e.code} ${e.message}`)) throw new Error("'가비지 포함 검색'을 준비하는 중이에요 (서버 색인 만드는 중) — 몇 분 뒤 다시 켜 주세요");
        if (issue && /index|failed-precondition/i.test(`${e.code} ${e.message}`)) return this.listPosts({ cat, from, to, sort, pageSize, cursor, sents, region, issue: false });
        throw e;
      }
      return { items: snap.docs.map((d) => ({ id: d.id, ...d.data() })), cursor: snap.docs[snap.docs.length - 1] || null, done: snap.size < pageSize };
    },
    // 기간 안의 글 수 (글을 다 불러오지 않고 서버에서 셈)
    async countPosts({ cat = "all", from, to, sort = "time", short = null, sents = null, region = null, issue = false, scope = null }) {
      if (scope) { sents = null; region = null; issue = false; short = null; }
      const cons = [where("cats", "array-contains", scope ? "all" : cat), ...scopeCons(scope)];
      if (issue) cons.push(where("isIssue", "==", true));
      if (region) cons.push(where("region", "==", region));
      if (sents?.length) cons.push(where("sentiment", "in", sents.slice(0, 10)));
      if (short !== null) cons.push(where("short", "==", short));
      if (from) cons.push(where(sort, ">=", Timestamp.fromDate(from)));
      if (to) cons.push(where(sort, "<", Timestamp.fromDate(to)));
      // 목록과 같은 정렬(최신순)을 붙여야 이미 있는 색인(카테고리 + 시각 내림차순)을 씀 — 없으면 세기가 실패해 '300+' 로 나왔음
      cons.push(orderBy(sort, "desc"));
      try { return (await getCountFromServer(query(collection(db, "posts"), ...cons))).data().count; }
      catch (e) { if ((issue || scope) && /index|failed-precondition/i.test(`${e.code} ${e.message}`)) return null; throw e; } // 색인 만드는 중: 건수는 화면에서
    },
    updatePost: (id, patch) => updateDoc(doc(db, "posts", id), patch),
    watchLive: (cb) => onSnapshot(doc(db, "status/live"), (s) => cb(s.data() || { items: [] })),
    watchStatus: (cb) => onSnapshot(doc(db, "status/main"), (s) => cb(s.data() || {})),
    async getStats(fromDay, toDay) {
      const snap = await getDocs(query(collection(db, "stats"), where("day", ">=", fromDay), where("day", "<=", toDay)));
      return snap.docs.map((d) => d.data());
    },
    getCafeBook: async () => (await getDoc(doc(db, "status/cafeNames"))).data()?.names || {},
    getTop: async () => (await getDoc(doc(db, "status/top"))).data()?.items || [],
    // 조회수·댓글수 TOP 실시간 (숫자만 바뀌어도 바로 반영)
    watchKakao: (cb) => onSnapshot(doc(db, "status/kakao"), (snap) => cb(snap.data() || {})),
    watchTop: (cb) => onSnapshot(doc(db, "status/top"), (snap) => cb(snap.data()?.items || [])),
    getRuns: async () => (await getDoc(doc(db, "state/runs"))).data()?.items || [],
    analyze: (ids) => call("analyze", { ids }),
    previewPostUrl: (url) => call("previewPostUrl", { url }),
    addPostManual: (data) => call("addPostManual", data),
    moveToGarbage: (ids, undo = false, mode = "") => call("moveToGarbage", { ids, undo, mode }),
    kakaoShare: (ids, to) => call("kakaoShare", { ids, to }),
    setSentiment: (ids, sentiment) => call("setSentiment", { ids, sentiment }),
    setIssueType: (ids, itype) => call("setIssueType", { ids, itype }),
    pushKey: () => call("pushSubscribe", { keyOnly: true }),
    // dev: 이 브라우저 고유 번호 — 같은 브라우저에서 다시 등록하면 예전 등록을 지워 알림이 두 번 오지 않게
    pushSubscribe: (sub, ua) => {
      let dev = "";
      try { dev = localStorage.getItem("pushDev") || ""; if (!dev) { dev = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("pushDev", dev); } } catch {}
      return call("pushSubscribe", { sub, ua, dev });
    },
    pushUnsubscribe: (endpoint) => call("pushUnsubscribe", { endpoint }),
    pushTest: (kind) => call("pushTest", { kind }),
    runNow: (parts) => call("runNow", { parts }),
    selfCheckRun: () => call("selfCheckRun", {}),
    reclassify: (days) => call("reclassify", { days }),
    // 키워드 자동 고도화 기록 · 설정 변경 기록 (관리자)
    listKwLog: async () => (await getDocs(query(collection(db, "kwlog"), orderBy("at", "desc"), limit(40)))).docs.map((d) => ({ id: d.id, ...d.data() })),
    listSettingsHistory: async () => (await getDocs(query(collection(db, "settingsHistory"), orderBy("at", "desc"), limit(30)))).docs.map((d) => ({ id: d.id, ...d.data(), before: undefined })),
    saveSettingsTracked: (patch) => call("saveSettingsTracked", { patch }),
    autoTuneRun: () => call("autoTuneRun"),
    autoTuneAct: (id, op) => call("autoTuneAct", { id, op }),
    restoreSettings: (id) => call("restoreSettings", { id }),

    listUsers: async () => (await getDocs(collection(db, "users"))).docs.map((d) => ({ uid: d.id, ...d.data() })),
    updateUser: (uid, patch) => updateDoc(doc(db, "users", uid), patch),
    createUser: (data) => call("adminCreateUser", data),
    deleteUser: (uid, deleteAccount) => call("adminDeleteUser", { uid, deleteAccount }),
    updateMe: (patch) => updateDoc(doc(db, "users", auth.currentUser.uid), patch),
    // 접속 표시: 화면을 열어 둔 동안 2분마다 기록 (off 면 지움 — 로그아웃할 때)
    ping: (off) => auth.currentUser && updateDoc(doc(db, "users", auth.currentUser.uid), { seenAt: off ? null : serverTimestamp() }),

    secretsStatus: () => call("secretsStatus"),
    saveSecrets: (patch) => call("saveSecrets", { ...patch, siteUrl: location.origin }),
    kakaoConnect: (code, redirectUri) => call("kakaoConnect", { code, redirectUri }),
    kakaoTest: () => call("kakaoTest"),
    makeIngestToken: (kind) => call("makeIngestToken", kind ? { kind } : {}),
    dailyBackupStatus: () => call("dailyBackupStatus"),
    dailyDbIndex: () => call("dailyDbIndex"),
    dailyDbRun: (id, full) => call("dailyDbRun", { id, full: !!full }),
    dailyDbSafety: (day) => call("dailyDbSafety", { day: day || "" }),
    dailyDbEdit: (id, url, field, value) => call("dailyDbEdit", { id, url, field, value }),
    dailyWebSave: (d) => call("dailyWebSave", d),
    dailyCollect: (d) => call("dailyCollect", d),
    dailyExtension: (d) => call("dailyExtension", d),
    dailySettings: (d) => call("dailySettings", d),
    // 데일리 DB 파일 받기 (로그인 토큰으로 /api/daily-file 에서 바로)
    dailyDbFile: async (path, name) => {
      const tok = await auth.currentUser.getIdToken();
      const r = await fetch(`/api/daily-file?path=${encodeURIComponent(path)}&name=${encodeURIComponent(name || "")}`, { headers: { Authorization: `Bearer ${tok}` } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
      return r.blob();
    },
    instagramConnect: (code, redirectUri) => call("instagramConnect", { code, redirectUri }),
    kakaoUnlink: () => call("kakaoUnlink"),
  };
}
