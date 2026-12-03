// 바로가기(앱) 만들기: 처음 접속한 기기에 한 번 물어보고, 만들겠다고 하면
// - 크롬·엣지(컴퓨터)·안드로이드: 브라우저 설치 창을 바로 띄움 → 바탕화면/홈 화면에 생김
// - 아이폰·아이패드·맥 사파리: 애플이 자동 추가를 막아 두어 따라 하는 단계 안내
import { h, esc, toast } from "./ui.js";

const SHARE = `<svg class="ins-share" viewBox="0 0 24 24" width="15" height="15" aria-label="공유"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
let deferred = null; // 브라우저가 준 '설치' 기회
let installed = false;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
window.addEventListener("appinstalled", () => { installed = true; deferred = null; ls("hdmon-install", "done"); toast("바로가기를 만들었습니다 📲"); });

function ls(k, v) { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = () => /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isMacSafari = () => /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|CriOS|Edg|Firefox/.test(ua) && navigator.maxTouchPoints <= 1;
const isMobile = () => isIOS() || /Android/i.test(ua);
const where = () => (isMobile() ? "홈 화면" : "바탕화면");

function sheet(title, body, buttons) {
  const back = h(`<div class="modal-back ins-back"><div class="modal ins-modal"><div class="ins-ico"><img src="/img/app-192.png?v=5" alt=""></div><h3>${title}</h3><div class="mbody">${body}</div><div class="foot">${buttons}</div></div></div>`);
  const close = () => { back.style.animation = "fadeIn .2s reverse both"; setTimeout(() => back.remove(), 180); };
  back.addEventListener("click", (e) => { if (e.target === back || e.target.closest("[data-x]")) close(); });
  document.body.append(back);
  return { back, close };
}

function guide() {
  let steps;
  if (isIOS()) {
    const chrome = /CriOS/.test(ua);
    steps = [`${chrome ? "주소창 오른쪽" : "화면 아래쪽"}의 <b>공유 버튼 <span class="ins-key">${SHARE}</span></b>을 누르세요`, `목록을 내려 <b>홈 화면에 추가</b>를 누르세요`, `이름이 <b>현대차 이슈 모니터링</b>인지 보고 오른쪽 위 <b>추가</b>`];
  } else if (isMacSafari()) {
    steps = [`위쪽 메뉴 <b>파일</b>(또는 공유 버튼 <span class="ins-key">${SHARE}</span>)을 누르세요`, `<b>Dock에 추가</b>를 누르세요`, `Dock과 응용 프로그램 폴더에 생깁니다`];
  } else {
    steps = [`주소창 오른쪽의 <b>설치 아이콘 <span class="ins-key">⊕</span></b> 또는 <b>⋮ 메뉴</b>를 누르세요`, `<b>앱 설치</b>(또는 '홈 화면에 추가', '바로가기 만들기')를 누르세요`, `${where()}에 <b>현대차 이슈 모니터링</b>이 생깁니다`];
  }
  const { close } = sheet(`${where()} 바로가기 만드는 법`, `<ol class="ins-steps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol>${isIOS() ? `<p class="hint">홈 화면 아이콘으로 열면 폰 잠금화면 알림도 받을 수 있어요.</p>` : ""}`, `<button class="btn primary" data-x>알겠어요</button>`);
  ls("hdmon-install", "guided");
  return close;
}

// 만들기 실행 (버튼을 누른 직후에 불러야 함)
export async function makeShortcut() {
  if (isStandalone() || installed) return toast("이미 바로가기(앱)로 열려 있어요");
  if (deferred) {
    const e = deferred; deferred = null;
    e.prompt();
    const r = await e.userChoice.catch(() => null);
    if (r?.outcome === "accepted") ls("hdmon-install", "done");
    else toast("만들지 않았습니다. 나중에 '내 알림 · 정보'에서 다시 만들 수 있어요");
    return;
  }
  guide();
}

// 처음 접속한 기기에 한 번 묻기 (나중에 → 7일 뒤 다시, 괜찮아요 → 다시 묻지 않음)
export function askInstallOnce() {
  if (isStandalone()) return;
  const st = ls("hdmon-install") || "";
  if (/^(done|never|guided)$/.test(st)) return;
  if (st.startsWith("later:") && Date.now() < +st.slice(6)) return;
  // 크롬 등은 설치 기회가 조금 늦게 올 수 있어 잠시 기다렸다가
  setTimeout(() => {
    if (isStandalone() || document.querySelector(".modal-back")) return;
    const { back, close } = sheet(`${where()}에 바로가기를 만들까요?`,
      `<p>다음부터 <b>${where()}의 '현대차 이슈 모니터링' 아이콘</b>으로 바로 열 수 있어요.${isMobile() ? " 앱처럼 화면 전체로 열리고, 폰 잠금화면 알림도 받을 수 있어요." : " 브라우저 탭 없이 앱처럼 따로 열려요."}</p>`,
      `<button class="btn ghost" data-never>괜찮아요</button><button class="btn" data-later>나중에</button><button class="btn primary" data-make>📲 만들기</button>`);
    back.querySelector("[data-never]").onclick = () => { ls("hdmon-install", "never"); close(); };
    back.querySelector("[data-later]").onclick = () => { ls("hdmon-install", `later:${Date.now() + 7 * 86400e3}`); close(); };
    back.querySelector("[data-make]").onclick = () => { close(); makeShortcut(); };
  }, 2500);
}

// 바로가기 만드는 법 안내 (설정 · 내 알림 · 정보에서 씀) — 지금 기기 칸은 테두리로 표시
const WIN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#00A4EF" d="M1 1h10.4v10.4H1zM12.6 1H23v10.4H12.6zM1 12.6h10.4V23H1zM12.6 12.6H23V23H12.6z"/></svg>`;
export const ANDROID_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="#A4C639"><path d="M5.9 9.9a6.1 5.6 0 0 1 12.2 0z"/><path d="M8.3 3.1l1.2 2M15.7 3.1l-1.2 2" stroke="#A4C639" stroke-width=".8" stroke-linecap="round"/><path d="M5.9 10.6h12.2v7.6a1.4 1.4 0 0 1-1.4 1.4H7.3a1.4 1.4 0 0 1-1.4-1.4z"/><rect x="2.6" y="10.6" width="2.5" height="6.6" rx="1.25"/><rect x="18.9" y="10.6" width="2.5" height="6.6" rx="1.25"/><rect x="8.4" y="17" width="2.5" height="5.4" rx="1.25"/><rect x="13.1" y="17" width="2.5" height="5.4" rx="1.25"/></g><circle cx="9.5" cy="7.6" r=".7" fill="#fff"/><circle cx="14.5" cy="7.6" r=".7" fill="#fff"/></svg>`;
const APPLE_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.02-2.24 1.83-3.32 1.91-3.37-1.04-1.52-2.66-1.73-3.24-1.75-1.38-.14-2.69.81-3.39.81-.7 0-1.78-.79-2.92-.77-1.5.02-2.89.87-3.66 2.22-1.56 2.71-.4 6.72 1.12 8.92.75 1.07 1.63 2.28 2.79 2.24 1.12-.05 1.54-.72 2.89-.72s1.73.72 2.91.7c1.2-.02 1.96-1.09 2.7-2.17.85-1.24 1.2-2.45 1.22-2.51-.03-.01-2.34-.9-2.36-3.58zM14.15 6.03c.62-.75 1.03-1.78.92-2.82-.89.04-1.97.59-2.6 1.34-.57.66-1.07 1.71-.94 2.73.99.08 2.01-.5 2.62-1.25z"/></svg>`;
const os = () => (isIOS() ? "ios" : /Android/i.test(ua) ? "and" : /Mac/.test(ua) ? "mac" : /Windows/.test(ua) ? "win" : "");
export function guideHtml() {
  const me = os();
  const col = (k, cls, ico, name, sub, body) => `<div class="og-col ${cls}${me === k ? " me" : ""}"><div class="og-h"><span class="og-ico">${ico}</span><div><b>${name}</b><small>${sub}</small></div>${me === k ? `<span class="ig-me">지금 이 기기</span>` : ""}</div>${body}</div>`;
  const ol = (a) => `<ol>${a.map((x) => `<li>${x}</li>`).join("")}</ol>`;
  return `<div class="ig-top"><img src="/img/app-192.png?v=5" alt=""><div><b>현대차 이슈 모니터링 바로가기</b><small>아이콘으로 브라우저 탭 없이 앱처럼 바로 열려요 · 기기마다 한 번씩</small></div>${isStandalone() ? `<span class="ig-open"><i>✅</i><b>이미 앱으로 열려 있어요</b></span>` : `<button class="btn primary" data-mk>📲 지금 이 기기에 만들기</button>`}</div>
  <div class="ig-wrap">
    ${col("win", "og-win", WIN_SVG, "Windows", "바탕화면 · 시작 메뉴 · 작업 표시줄",
      `<div class="ig-br">크롬 (Chrome)</div>${ol(["주소창 오른쪽 <b>설치 아이콘</b>(모니터 모양) 또는 <b>⋮ → 전송, 저장 및 공유 → 페이지를 앱으로 설치</b>", "<b>설치</b> → 바탕화면·시작 메뉴에 생김", "작업 표시줄에 둘 때: 앱 아이콘 <b>마우스 오른쪽 → 작업 표시줄에 고정</b>"])}
       <div class="ig-br">엣지 (Edge)</div>${ol(["<b>⋯ → 앱 → 이 사이트를 앱으로 설치</b>", "<b>설치</b> → '바탕 화면 바로 가기 만들기' 체크 후 <b>허용</b>"])}`)}
    ${col("mac", "og-mac", APPLE_SVG, "Mac", "Dock · 응용 프로그램(Launchpad)",
      `<div class="ig-br">사파리 (Safari · macOS 14 이상)</div>${ol([`위쪽 메뉴 <b>파일 → Dock에 추가</b> (또는 공유 버튼 <span class="ins-key">${SHARE}</span> → Dock에 추가)`, "이름 <b>현대차 이슈 모니터링</b> 확인 후 <b>추가</b>"])}
       <div class="ig-br">크롬 (Chrome)</div>${ol(["주소창 오른쪽 <b>설치 아이콘</b> 또는 <b>⋮ → 전송, 저장 및 공유 → 페이지를 앱으로 설치</b>", "<b>설치</b> → 응용 프로그램 › Chrome 앱 폴더에 생김", "Dock에 둘 때: Dock 아이콘 <b>마우스 오른쪽 → 옵션 → Dock에 유지</b>"])}`)}
    ${col("and", "og-and", ANDROID_SVG, "Android", "홈 화면 · 앱 서랍",
      ol(["크롬에서 사이트 열기", "<b>⋮ → 홈 화면에 추가 → 설치</b> (또는 아래에 뜨는 '앱 설치' 누르기)", "홈 화면 아이콘으로 열기"]))}
    ${col("ios", "og-ios", APPLE_SVG, "iPhone · iPad", "홈 화면 · 잠금화면 알림도 이 아이콘으로",
      ol(["사파리(또는 크롬)에서 사이트 열기", `<b>공유 버튼 <span class="ins-key">${SHARE}</span></b> (사파리는 아래쪽, 크롬은 주소창 오른쪽)`, "목록을 내려 <b>홈 화면에 추가</b> → <b>추가</b>", "새 아이콘으로 열어 로그인 → <b>내 알림 · 정보 → 이 기기에서 알림 받기</b>"]))}
  </div>`;
}
export function bindGuide(el) { el.querySelector("[data-mk]")?.addEventListener("click", () => makeShortcut()); }
