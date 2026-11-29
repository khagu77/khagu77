// 내 알림 · 정보: 카카오톡 연결 · 받을 채널 · 테스트 발송 · 비밀번호
import { esc, toast, busy, CH, CH_ORDER, chIcon, ROLE } from "../ui.js";

export async function render(root, store) {
  const me = store.me;
  const chans = new Set(me.alertChannels?.length ? me.alertChannels : CH_ORDER);
  const kakaoId = store.settings.kakaoClientId;
  const favOnly = { cafe: true, youtube: true, ...(store.settings.alert?.favOnly || {}) };
  root.innerHTML = `
    <div class="page-head"><div><h1>내 알림 · 정보</h1><p>${esc(me.email)} · ${ROLE[me.role] || ""}</p></div></div>
    <div class="dash-grid stagger">
      <div class="card span-7" style="--i:0"><h3>💬 카카오톡 알림</h3>
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:16px">
          <div style="width:64px;height:64px;border-radius:18px;background:#fee500;display:grid;place-items:center;font-size:32px;box-shadow:0 10px 30px rgba(254,229,0,.25);animation:float 3s ease-in-out infinite" title="카카오톡"><svg viewBox="0 0 64 64" width="50" height="50" aria-hidden="true"><path fill="#3c1e1e" d="M32 12C18.7 12 8 20.5 8 31c0 6.8 4.5 12.7 11.2 16.1l-2.3 8.4c-.2.7.6 1.3 1.2.9l9.9-6.6c1.3.2 2.6.2 4 .2 13.3 0 24-8.5 24-19S45.3 12 32 12z"/><text x="32" y="35.5" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="12.5" letter-spacing=".4" fill="#fee500">TALK</text></svg></div>
          <div style="flex:1;min-width:200px"><b>${me.kakaoConnected ? "카카오톡이 연결되어 있어요" : "카카오톡을 연결해 주세요"}</b>
            <div class="hint">주요 키워드가 걸린 새 게시물을 내 카카오톡 '나와의 채팅'으로 보내 드립니다. 언론 기사는 제목이 80% 이상 비슷하면 대표 1건만 보냅니다.</div></div>
          ${me.kakaoConnected ? `<button class="btn" id="test">📨 테스트 발송</button><button class="btn ghost" id="unlink">연결 끊기</button>` : `<button class="btn primary" id="connect" ${kakaoId ? "" : "disabled"}>카카오톡 연결</button>`}
        </div>
        ${kakaoId ? "" : `<p class="hint err">관리자가 아직 카카오 앱 키를 넣지 않았습니다 (설정 → API 키).</p>`}
        ${me.kakaoError ? `<p class="hint err">${esc(me.kakaoError)}</p>` : ""}
        <label class="toggle-row" style="margin-bottom:14px"><span class="switch"><input type="checkbox" id="alertOn" ${me.alertOn ? "checked" : ""}><span></span></span><b>알림 받기</b></label>
        <div class="field" style="margin-bottom:8px">받을 채널</div>
        <div class="chips" id="chs">${CH_ORDER.map((c) => `<button class="chip ${chans.has(c) ? "on" : ""}" data-v="${c}">${chIcon(c, true)} ${favOnly[c] ? `관심 ${CH[c].name}` : CH[c].name}</button>`).join("")}</div>
        <p class="hint" style="margin-top:8px">${favOnly.cafe || favOnly.youtube ? `동호회·유튜브는 <b>관심 동호회·관심 유튜브</b>에서 나온 글만 보냅니다 (네이버 전체·유튜브 전체 검색으로 찾은 글은 목록에서만 확인).` : ""}</p>
        <div class="card" style="margin-top:16px;background:var(--panel-2);box-shadow:none"><div class="hint" style="margin-bottom:8px">이런 모양으로 옵니다</div>
          <div class="kprev-wrap">
            <div class="kprev"><div class="kp-band" style="background-image:url(/img/kakao/news.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-news.png" alt="">언론 · 연합뉴스</div>
              <div class="kp-t">현대차 아이오닉5 ICCU 결함 무상수리 확대…12만대 대상</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 13:19 ]</div>
              <div class="kp-btn">게시물 보기</div></div>
            <div class="kprev"><div class="kp-band" style="background-image:url(/img/kakao/fire.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-news.png" alt="">언론 · 채널A</div>
              <div class="kp-t">🔥 부산서 도로 달리던 승용차 엔진룸 화재</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 10:02 ] · 차종미상</div>
              <div class="kp-btn">게시물 보기</div></div>
            <div class="kprev"><div class="kp-band kp-yt" style="background-image:url(https://i.ytimg.com/vi/IoAbvF2Q0rY/mqdefault.jpg),url(/img/kakao/youtube.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-youtube.png" alt="">유튜브 · 왜있슈TV</div>
              <div class="kp-t">성로야!! 우린 그차의 소비자가 아니야....</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 02:33 ]</div>
              <div class="kp-btn">게시물 보기</div></div>
          </div>
          <p class="hint" style="margin-top:8px">맨 위 그림: 유튜브 = 영상 썸네일 · 화재 🔥·돌진 💥🚘·급발진 🚙💨💨 = 사고 색 띠 · 그 밖 = 채널 색 띠</p></div>
      </div>
      <div class="card span-5" style="--i:1"><h3>👤 내 정보</h3><div style="display:flex;flex-direction:column;gap:12px">
        <label class="field">이름<input class="input" id="name" value="${esc(me.name || "")}"></label>
        <label class="field">부서<input class="input" id="dept" value="${esc(me.dept || "")}"></label>
        <button class="btn" id="saveMe">저장</button>
        <button class="btn ghost" id="pw">🔑 비밀번호 재설정 메일 받기</button>
      </div></div>
    </div>`;
  const $q = (s) => root.querySelector(s);
  const save = async (patch, msg = "저장했습니다") => { try { await store.be.updateMe(patch); Object.assign(me, patch); toast(msg); } catch (e) { toast(e.message, "err"); } };
  $q("#alertOn").onchange = (e) => save({ alertOn: e.target.checked }, e.target.checked ? "알림을 켰습니다" : "알림을 껐습니다");
  $q("#chs").onclick = (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    chans.has(b.dataset.v) ? chans.delete(b.dataset.v) : chans.add(b.dataset.v);
    b.classList.toggle("on");
    save({ alertChannels: [...chans] }, "받을 채널을 바꿨습니다");
  };
  $q("#saveMe").onclick = () => save({ name: $q("#name").value.trim(), dept: $q("#dept").value.trim() });
  $q("#pw").onclick = () => store.be.resetPw(me.email).then(() => toast("비밀번호 재설정 메일을 보냈습니다")).catch((e) => toast(e.message, "err"));
  $q("#connect")?.addEventListener("click", () => {
    const redirect = `${location.origin}/kakao.html`;
    location.href = `https://kauth.kakao.com/oauth/authorize?${new URLSearchParams({ client_id: kakaoId, redirect_uri: redirect, response_type: "code", scope: "talk_message" })}`;
  });
  $q("#test")?.addEventListener("click", (e) => busy(e.currentTarget, async () => { try { const r = await store.be.kakaoTest(); toast(r?.fallback ? `카드 모양이 안 돼 글자로 보냈습니다: ${r.fallback}` : `카카오톡을 확인해 보세요 📨${r?.cards ? ` (알림 카드 예시 ${r.cards}건 포함)` : ""}`, r?.fallback ? "err" : undefined, 6000); } catch (err) { toast(err.message, "err", 6000); } }));
  $q("#unlink")?.addEventListener("click", async () => { await store.be.kakaoUnlink(); me.kakaoConnected = false; toast("연결을 끊었습니다"); render(root, store); });
}
