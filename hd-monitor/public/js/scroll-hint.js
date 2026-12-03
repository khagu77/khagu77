// 좌우로 밀리는 탭·버튼 줄: 넘칠 때 양쪽 끝에 « » 안내 + 페이드 · 누르면 그쪽으로 넘김
const SEL = ".tabs, .seg, .top-tabs";

function attach(el) {
  if (el.dataset.sh) return;
  el.dataset.sh = "1";
  const cs = getComputedStyle(el);
  const w = document.createElement("span");
  w.className = "sh-wrap " + (cs.display.startsWith("inline") ? "sh-inline" : "sh-block");
  w.style.margin = cs.margin; // 바깥 여백은 감싼 쪽으로 옮김
  el.style.margin = "0";
  el.parentNode.insertBefore(w, el);
  w.appendChild(el);
  const mk = (dir) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `sh-arr sh-${dir}`;
    b.setAttribute("aria-label", dir === "l" ? "왼쪽으로 넘기기" : "오른쪽으로 넘기기");
    b.innerHTML = `<span class="sh-drop"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${dir === "l" ? "M9.8 3.8 5.6 8l4.2 4.2" : "M6.2 3.8 10.4 8l-4.2 4.2"}"/></svg></span>`;
    b.addEventListener("click", (e) => { e.stopPropagation(); el.scrollBy({ left: (dir === "l" ? -1 : 1) * el.clientWidth * 0.7, behavior: "smooth" }); });
    w.appendChild(b);
  };
  mk("l"); mk("r");
  let raf = 0;
  const upd = () => {
    raf = 0;
    const max = el.scrollWidth - el.clientWidth;
    const l = max > 2 && el.scrollLeft > 2, r = max > 2 && el.scrollLeft < max - 2;
    w.classList.toggle("can-l", l);
    w.classList.toggle("can-r", r);
  };
  const q = () => { if (!raf) raf = requestAnimationFrame(upd); };
  el.addEventListener("scroll", q, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(q).observe(el);
  new MutationObserver(q).observe(el, { childList: true, subtree: true });
  upd();
}

export function scrollHints() {
  const scan = () => document.querySelectorAll(SEL).forEach((el) => { if (!el.dataset.sh && el.parentNode) attach(el); });
  scan();
  let t = 0;
  new MutationObserver(() => { if (!t) t = requestAnimationFrame(() => { t = 0; scan(); }); }).observe(document.body, { childList: true, subtree: true });
}
