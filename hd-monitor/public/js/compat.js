// 구형 브라우저(LG 스탠바이미 등 TV) 보정: color-mix() 를 모르면 그 줄이 통째로 무시돼 그래프 색이 빠짐
// → 지원하지 않는 브라우저에서만 app.css 를 읽어 color-mix 를 대신 색으로 바꿔 덧붙임 (최신 브라우저는 아무것도 안 함)
//   투명과 섞은 50% 미만(옅은 배경)은 그 선언을 빼서 원래처럼 · 그 밖은 기준 색 그대로
export function cssCompat() {
  try {
    if (!window.CSS || CSS.supports("color", "color-mix(in srgb, red 50%, blue)")) return;
    const link = document.querySelector('link[rel="stylesheet"][href*="app.css"]');
    if (!link) return;
    fetch(link.href).then((r) => r.text()).then((css) => {
      const st = document.createElement("style");
      st.textContent = rewrite(css).replace(/[^;{}]*\u0000[^;{}]*;?/g, "");
      link.after(st);
    }).catch(() => {});
  } catch {}
}

function rewrite(css) {
  let i = 0, out = "";
  for (;;) {
    const at = css.indexOf("color-mix(", i);
    if (at < 0) return out + css.slice(i);
    let d = 0, j = at + 9;
    for (; j < css.length; j++) { if (css[j] === "(") d++; else if (css[j] === ")" && --d === 0) break; }
    const args = split(css.slice(at + 10, j)).map(rewrite);
    const m = (args[1] || "").match(/^(.*?)\s+([\d.]+)%$/);
    const col = (m ? m[1] : args[1] || "").trim(), p = m ? +m[2] : 50;
    out += css.slice(i, at) + (/^transparent$/i.test(args[2] || "") && p < 50 ? "\u0000" : col || "transparent");
    i = j + 1;
  }
}
function split(s) {
  const parts = []; let d = 0, cur = "";
  for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { parts.push(cur.trim()); cur = ""; } else cur += ch; }
  parts.push(cur.trim());
  return parts;
}
