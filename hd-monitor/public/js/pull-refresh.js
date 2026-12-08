// 모바일: 화면 맨 위에서 아래로 당기면 새로고침 (아이폰·안드로이드)
// 브라우저(사파리·크롬)는 원래 당겨서 새로고침이 있어 겹치지 않게 — 홈 화면에 설치한 앱·카카오톡 등 앱 안 브라우저에서만 켬
import { isStandalone } from "./install.js";

const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i;
const GO = 130; // 이만큼(px) 당기면 놓을 때 새로고침 (72px 는 살짝만 당겨도 새로고침돼 너무 예민했음)

let done = false;
export function pullRefresh() {
  if (done) return;
  if (!("ontouchstart" in window) || !(isStandalone() || IN_APP.test(navigator.userAgent))) return;
  done = true;
  const el = document.createElement("div");
  el.className = "ptr";
  el.innerHTML = `<div class="ptr-ball"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg></div><span class="ptr-txt"></span>`;
  document.body.appendChild(el);
  const ball = el.querySelector(".ptr-ball"), txt = el.querySelector(".ptr-txt");
  let y0 = null, x0 = 0, dy = 0, busy = false;
  // 안쪽에서 스크롤되는 칸(목록·팝업)을 위로 올리는 중이면 새로고침 아님
  const innerScrolled = (t) => { for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight) return true; return false; };
  const show = (d) => {
    const p = Math.min(d / GO, 1);
    el.style.transform = `translate(-50%, ${Math.min(d * 0.5, 80) - 60}px)`;
    el.style.opacity = String(Math.min(1, d / 30));
    ball.style.transform = `rotate(${p * 300}deg)`;
    el.classList.toggle("go", d >= GO);
    txt.textContent = d >= GO ? "놓으면 새로고침" : "당겨서 새로고침";
  };
  const reset = () => { el.classList.remove("on", "go"); el.style.transform = ""; el.style.opacity = ""; y0 = null; dy = 0; };
  addEventListener("touchstart", (e) => {
    if (busy || e.touches.length !== 1 || window.scrollY > 0 || document.querySelector(".modal-back") || innerScrolled(e.target)) { y0 = null; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0;
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (y0 == null) return;
    const t = e.touches[0];
    dy = t.clientY - y0;
    // 옆으로 미는 동작(탭·지도)이거나 위로 올리면 취소
    if (dy <= 0 || Math.abs(t.clientX - x0) > dy || window.scrollY > 0) { if (dy < -4 || Math.abs(t.clientX - x0) > 24) reset(); return; }
    el.classList.add("on");
    show(dy);
  }, { passive: true });
  addEventListener("touchend", () => {
    if (y0 == null) return;
    if (dy >= GO) {
      busy = true;
      el.classList.add("on", "spin");
      el.style.transform = "translate(-50%, 0)";
      txt.textContent = "새로고침 중…";
      setTimeout(() => location.reload(), 150);
    } else reset();
  }, { passive: true });
  addEventListener("touchcancel", () => { if (!busy) reset(); }, { passive: true });
}
