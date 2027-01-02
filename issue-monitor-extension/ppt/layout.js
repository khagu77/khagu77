// 상세 슬라이드 '게시글 예시' 영역 배치 (작성 가이드 + 템플릿 안내선 기준)
//  - 제목 캡처: 안내선 3.66cm 에서 가로 15cm (크면 12cm 까지 줄임), 5.93cm 부터
//  - 본문 캡처: 안내선 4.56cm 에서 시작, 원본 크기의 51% (크거나 많으면 46%) — 게시물마다 글자 크기가 같게
//  - 댓글 캡처: 3.66cm, 본문과 같은 배율, 아래 안내선(17.13cm)에 맞춰 아래에서 위로
//  - 본문 첨부 이미지: 오른쪽 영역(19.86~25.66cm), 8.03cm 부터 / 크거나 많으면 5.93cm 까지 확장
(function (global) {
  const CM = 360000; // EMU
  const G = {
    xText: 1316037, // 3.66cm
    xBody: 1639887, // 4.56cm
    xRight: 6716712, // 18.66cm
    xImg: 7148512, // 19.86cm
    xImgR: 9237662, // 25.66cm
    yTop: 2133600, // 5.93cm
    yImg: 2889250, // 8.03cm
    yBottom: 6165850, // 17.13cm
    xTableR: 9572669, // 26.59cm (표 오른쪽 끝)
  };
  const GAP = 0.3 * CM;
  const IMG_GAP = 0.2 * CM;
  const TITLE_W = [15 * CM, 12 * CM];
  const TITLE_MAX_H = 2.7 * CM; // 15cm 로 놓았을 때 이보다 높으면 12cm 로
  const TITLE_CROP_H = 3.2 * CM; // 12cm 로도 이보다 높으면 아래를 자름
  // 원본 화면 1px 이 슬라이드에서 차지하는 길이 (100% 기준).
  // 윈도우 125% 화면에서 캡처해 붙여넣은(96dpi) 기존 보고서와 같은 글자 크기가 되도록 맞춘 값.
  const CSS_PX_EMU = (1.25 / 96) * 2.54 * CM;
  const BASE_SCALES = [0.51, 0.46];
  // 담당자가 고친 PPT 에서 배운 글자 캡처 크기 (LayoutPrefs.textScale, 0.8~1.2) (담당자 요청 2026-12-30)
  const tsc = () => {
    const v = Number((global.LayoutPrefs || {}).textScale);
    return v >= 0.8 && v <= 1.2 ? v : 1;
  };
  const SCALES = new Proxy(BASE_SCALES, { get: (t, k) => (/^\d+$/.test(String(k)) ? t[k] * tsc() : t[k]) });

  const sizeAt = (item, scale, maxW) => {
    let w = item.cssWidth * CSS_PX_EMU * scale;
    if (w > maxW) w = maxW;
    return { w, h: (w * item.cssHeight) / item.cssWidth };
  };

  // 오른쪽 이미지 영역: 가로로 긴 그림은 모두 같은 폭(영역 전체 폭)으로 한 줄씩,
  // 세로로 긴 그림은 같은 폭으로 두 개씩 나란히. 넘치면 전체를 같은 비율로 줄인다 (폭이 그림마다 들쭉날쭉하지 않게).
  // 세로로 길거나 정사각형에 가까운 그림(가로:세로 1.25 이하)은 두 개씩 나란히 (담당자 수정 2026-10-22: 정사각형 캡처 4장은 2×2)
  const pairable = (im) => im.cssWidth <= im.cssHeight * 1.25;
  function layoutImagesUniform(images, top, bottom = G.yBottom) {
    const areaW = G.xImgR - G.xImg;
    const areaH = bottom - top;
    const rows = [];
    for (let i = 0; i < images.length; i++) {
      const im = images[i];
      const portrait = pairable(im);
      const nxt = images[i + 1];
      if (portrait && nxt && pairable(nxt)) {
        rows.push([i, i + 1]);
        i++;
      } else rows.push([i]);
    }
    const place = (s) => {
      const out = [];
      let y = top;
      for (const row of rows) {
        const w = row.length === 2 || pairable(images[row[0]]) ? ((areaW - IMG_GAP) / 2) * s : areaW * s;
        const hs = row.map((i) => (w * images[i].cssHeight) / images[i].cssWidth);
        const rowW = row.length * w + (row.length - 1) * IMG_GAP;
        let x = G.xImg + (areaW - rowW) / 2;
        row.forEach((i, k) => {
          out.push({ i, x, y, w, h: hs[k] });
          x += w + IMG_GAP;
        });
        y += Math.max(...hs) + IMG_GAP;
      }
      return { placed: out, height: y - IMG_GAP - top };
    };
    let s = 1;
    let res = place(s);
    if (res.height > areaH) {
      s = areaH / res.height; // 대략 맞추고
      for (let k = 0; k < 20 && place(s).height > areaH; k++) s *= 0.97; // 틈 때문에 넘치면 조금씩 더 줄임
      res = place(s);
    }
    // 마지막 줄에 그림이 하나만 남으면 남은 공간(영역 폭·아래 안내선까지)에 맞게 키워 가운데에 (담당자 수정 2026-10-19:
    // 사진 1장은 영역을 꽉 채우게, 2장+1장이면 세 번째를 아래 공간에 맞게 크게)
    const lastRow = rows[rows.length - 1];
    if (lastRow.length === 1 && s >= 0.999) {
      const p = res.placed.find((q) => q.i === lastRow[0]);
      const im = images[lastRow[0]];
      const roomH = bottom - p.y;
      let w = areaW;
      let h = (w * im.cssHeight) / im.cssWidth;
      if (h > roomH) {
        h = roomH;
        w = (h * im.cssWidth) / im.cssHeight;
      }
      if (w > p.w) Object.assign(p, { w, h, x: G.xImg + (areaW - w) / 2 });
    }
    return { ...res, scale: s };
  }

  // 긴 본문 (51%·46% 로도 안 들어갈 때): 제목·댓글처럼 왼쪽 안내선(3.66cm)에 바짝 붙여, 본문 전체를 최대 2열로 넣는다.
  // 1열(글자를 줄여 한 단)과 2열(줄 경계에서 높이가 비슷하게 나눔) 중 글자가 더 크게 들어가는 쪽. 본문은 자르지 않는다.
  // (담당자 지정 2026-11-12: newgenesisdh/2358243 처럼 본문이 아주 긴 글 — 예전엔 4.56cm 에서 시작하고 3열까지 나누거나 아래를 잘랐음)
  const COL_GAP = 0.4 * CM;
  // 긴 본문일 때 사진은 오른쪽 끝 좁은 한 줄(3cm)로 세로로 쌓고, 본문은 그 앞까지 넓게 쓴다
  // (담당자 예시 2026-11-12 newgenesisdh/2358243: 본문 2열이 슬라이드 폭을 거의 다 쓰고 사진은 오른쪽 끝에 작게)
  const NARROW_W = 3 * CM;
  function splitBody(body, p, y, hasImages = false) {
    if (p.avail < 1 * CM) return null;
    const x0 = G.xText;
    const right = hasImages ? G.xImgR - NARROW_W - COL_GAP : G.xImgR;
    const areaW = right - x0;
    const H = body.canvas.height;
    const inkW = Math.max(1, body.inkWidth || body.canvas.width);
    const emuPerPx = CSS_PX_EMU / body.dpr;
    let best = null;
    // 첨부 사진이 없으면 사진 영역까지 써서 최대 4단 (담당자 수정 2026-12-28 nexocafe 화재 글: 2단이라 글씨가 뭉개짐)
    for (const k of hasImages ? [1, 2] : [1, 2, 3, 4]) {
      const bounds = [0];
      if (k > 1) {
        if (!body.cuts || body.cuts.length < k) continue;
        let ok = true;
        for (let j = 1; j < k; j++) {
          const want = (H * j) / k;
          let b = -1;
          for (const c of body.cuts) if (c > bounds[bounds.length - 1] && c < H && (b < 0 || Math.abs(c - want) < Math.abs(b - want))) b = c;
          if (b <= 0) ok = false;
          else bounds.push(b);
        }
        if (!ok) continue;
      }
      bounds.push(H);
      const colMax = (areaW - (k - 1) * COL_GAP) / k;
      const tallest = Math.max(...bounds.slice(1).map((b, i) => b - bounds[i]));
      const scale = Math.min(p.scale, colMax / (inkW * emuPerPx), p.avail / (tallest * emuPerPx));
      if (!best || scale > best.scale * 1.02) best = { k, bounds, colMax, scale };
    }
    if (!best) return null;
    const { bounds, scale } = best;
    const w = inkW * emuPerPx * scale;
    // 단마다 글자가 실제로 있는 폭까지만 (담당자 수정 2026-12-08 avantemd/1967441: 둘째 단 오른쪽 빈 여백 잘라냄)
    const colInk = (y0, y1) => Math.min(inkW, Math.max(1, inkWidthOf(body.canvas, y0, y1) || inkW));
    return {
      plan: { ...p, scale, fits: true, body: null },
      // 둘째 단은 첫 단의 글자 끝 바로 옆에 (사이 0.4cm) (담당자 수정 2026-12-08, 12/07 GN7·NE PE: 첫 단 오른쪽 빈칸만큼 당김)
      placements: (() => {
        let nx = x0;
        return bounds.slice(0, -1).map((y0, i) => {
          const cw = bounds.length > 2 ? colInk(y0, bounds[i + 1]) : inkW;
          const p = { kind: "body", item: body, region: { y0, y1: bounds[i + 1], w: cw }, x: nx, y, w: cw * emuPerPx * scale, h: (bounds[i + 1] - y0) * emuPerPx * scale };
          nx += p.w + COL_GAP;
          return p;
        });
      })(),
    };
  }

  // 캔버스 y0~y1 줄에서 배경과 다른 점이 있는 가장 오른쪽 x + 여백 (px)
  // 같은 그림·같은 줄은 한 번만 읽고 기억 (미리보기를 다시 그릴 때마다 다시 읽지 않게)
  const inkCache = new WeakMap();
  function inkWidthOf(canvas, y0, y1) {
    let m = inkCache.get(canvas);
    if (!m) inkCache.set(canvas, (m = new Map()));
    const key = `${y0}:${y1}:${canvas.width}x${canvas.height}`;
    if (!m.has(key)) m.set(key, readInkWidth(canvas, y0, y1));
    return m.get(key);
  }
  function readInkWidth(canvas, y0, y1) {
    try {
      const ctx = canvas.getContext("2d");
      const W = canvas.width;
      const H = Math.max(1, y1 - y0);
      const d = ctx.getImageData(0, y0, W, H).data;
      const bg = [d[0], d[1], d[2]];
      let maxX = 0;
      for (let y = 0; y < H; y += 2) {
        for (let x = W - 1; x > maxX; x--) {
          const k = (y * W + x) * 4;
          if (Math.abs(d[k] - bg[0]) + Math.abs(d[k + 1] - bg[1]) + Math.abs(d[k + 2] - bg[2]) > 60) {
            maxX = x;
            break;
          }
        }
      }
      return maxX ? Math.min(W, maxX + 1 + Math.round(8 * (W / 1000))) : 0;
    } catch {
      return 0;
    }
  }

  // 본문 글이 없는 글(영상·사진만): 가로로 긴 영상·사진을 본문 자리(4.56~18.66cm, 제목 아래·댓글 위)에
  // 같은 폭으로 한 줄에 1~3개씩. 그림이 가장 크게 들어가는 칸 수를 고르고, 넘치면 같은 비율로 줄인다.
  function layoutBodyMedia(items, top, avail) {
    const areaW = G.xRight - G.xBody;
    let best = null;
    for (let cols = 1; cols <= Math.min(3, items.length); cols++) {
      const w0 = (areaW - (cols - 1) * IMG_GAP) / cols;
      let total = 0;
      for (let r = 0; r < items.length; r += cols) {
        const row = items.slice(r, r + cols);
        total += Math.max(...row.map((im) => (w0 * im.cssHeight) / im.cssWidth)) + (r ? IMG_GAP : 0);
      }
      const s = Math.min(1, avail / total);
      if (!best || w0 * s > best.w * 1.02) best = { cols, w: w0 * s };
    }
    const out = [];
    let y = top;
    for (let r = 0; r < items.length; r += best.cols) {
      const row = items.slice(r, r + best.cols);
      // 가운데 정렬
      let x = G.xBody + (areaW - (row.length * best.w + (row.length - 1) * IMG_GAP)) / 2;
      const hs = row.map((im) => (best.w * im.cssHeight) / im.cssWidth);
      row.forEach((im, k) => {
        out.push({ kind: "image", item: im, x, y, w: best.w, h: hs[k] });
        x += best.w + IMG_GAP;
      });
      y += Math.max(...hs) + IMG_GAP;
    }
    return out;
  }

  // visuals: { header, body, comments: [], images: [] } (각각 ImageProc 결과 또는 null)
  // → { placements: [{ kind, item, x, y, w, h, crop }], scale, dropped }
  function layout(visuals) {
    const placements = [];
    let y = G.yTop;
    if (visuals.header) {
      const hsc = Number((global.LayoutPrefs || {}).headerScale);
      const hk = hsc >= 0.8 && hsc <= 1.2 ? hsc : 1;
      let w = Math.min(G.xImgR - G.xText, TITLE_W[0] * hk);
      let h = (w * visuals.header.cssHeight) / visuals.header.cssWidth;
      if (h > TITLE_MAX_H) {
        w = TITLE_W[1];
        h = (w * visuals.header.cssHeight) / visuals.header.cssWidth;
      }
      // 제목 영역이 너무 높으면(이상 캡처) 아래를 잘라 슬라이드 밖으로 넘치지 않게
      const crop = h > TITLE_CROP_H ? TITLE_CROP_H / h : 1;
      placements.push({ kind: "header", item: visuals.header, x: G.xText, y, w, h: h * crop, crop });
      y += h * crop + GAP;
    }

    const comments = [...(visuals.comments || [])];
    // 본문·댓글은 언제나 같은 배율 (담당자 지정 2027-01-02: 글씨 크기가 같아야 함 · 본문 기준)
    //  폭이 넓어 칸에 안 들어가는 캡처가 있으면 하나만 줄이지 않고 본문·댓글을 함께 그 배율로
    const common = (keep, scale) => {
      let sc = scale;
      for (const c of comments.slice(0, keep)) sc = Math.min(sc, (G.xRight - G.xText) / (c.cssWidth * CSS_PX_EMU));
      if (visuals.body) sc = Math.min(sc, (G.xRight - G.xBody) / (visuals.body.cssWidth * CSS_PX_EMU));
      return sc;
    };
    const plan = (keep, scale0) => {
      const scale = common(keep, scale0);
      const cs = comments.slice(0, keep).map((c) => sizeAt(c, scale, Infinity));
      const commentsH = cs.reduce((s, c) => s + c.h, 0) + Math.max(0, cs.length - 1) * GAP;
      const avail = G.yBottom - commentsH - (cs.length ? GAP : 0) - y;
      const body = visuals.body ? sizeAt(visuals.body, scale, Infinity) : null;
      return { scale, cs, body, avail, fits: !body || body.h <= avail };
    };
    // 담당자가 고른 댓글(최대 2개)은 반드시 모두 넣는다 (2026-10-20 담당자 지적: 2개 골랐는데 1개만 들어감)
    // 안 들어가면: 51% → 46% → (댓글 2개 나란히) → 본문을 왼쪽에 붙여 최대 2열로 모두 넣음. 본문 자리가 거의 없을 때만 댓글을 줄인다
    const n = comments.length;
    let chosen = plan(n, SCALES[0]);
    if (!chosen.fits) chosen = plan(n, SCALES[1]);
    // 본문이 애매하게 길어 댓글을 위아래로 쌓으면 본문이 안 들어갈 때: 댓글 2개를 맨 아래 한 줄에 나란히 놓아 본문 자리를 넓힌다
    // (담당자 수정 2026-10-22 gruu/1756933: 첫 댓글은 왼쪽(3.66cm), 둘째 댓글은 그 오른쪽(오른쪽 사진 영역 아래까지), 댓글 오른쪽 빈 여백은 잘라냄)
    // 댓글 2개를 위아래로 놓을 여유가 있으면 좌우(나란히) 말고 위아래 (담당자 수정 2026-12-30 suddenattackskincafe/5158635:
    // 본문이 짧아 아래가 비는데 댓글을 좌우로 나란히 놓음 → 위아래로). 본문·댓글 같은 배율로 조금씩 줄여(44→42→40%) 들어가면 위아래
    // 담당자가 고친 PPT 에서 배운 '위아래 선호'가 있으면 38% 까지
    if (!chosen.fits && visuals.body && n >= 2) {
      const lp = global.LayoutPrefs || {};
      const minS = lp.stackComments ? 0.38 : 0.4;
      for (const sc of [0.44, 0.42, 0.4, 0.38].filter((x) => x >= minS).map((x) => x * tsc())) {
        const st = plan(n, sc);
        if (st.fits) {
          chosen = st;
          break;
        }
      }
    }
    let rowMode = null;
    if (!chosen.fits && visuals.body && n >= 2) {
      const pxW = (c) => (c.canvas && c.canvas.width ? c.canvas.width : c.cssWidth * (c.dpr || 1));
      const pxH = (c) => (c.canvas && c.canvas.height ? c.canvas.height : c.cssHeight * (c.dpr || 1));
      const ink = (c) => Math.min(pxW(c), (c.inkWidth || pxW(c)) + Math.round(6 * (c.dpr || 1)));
      for (const sc of [SCALES[1], 0.42, 0.38]) {
        const two = comments.slice(0, 2).map((c) => {
          const ePx = CSS_PX_EMU / (c.dpr || 1);
          const iw = ink(c);
          const w = iw * ePx * sc;
          return { w, h: (w * pxH(c)) / iw, iw };
        });
        const totalW = two[0].w + GAP + two[1].w;
        if (totalW > G.xImgR - G.xText) continue;
        const rowH = Math.max(two[0].h, two[1].h);
        const avail = G.yBottom - rowH - GAP - y;
        const body = sizeAt(visuals.body, sc, Infinity); // 댓글과 같은 배율
        if (body.w > G.xRight - G.xBody) continue;
        if (body.h > avail) continue; // 나란히 놓아도 본문이 안 들어가면 다음 방법으로
        rowMode = { two, rowH, plan: { scale: sc, cs: [], body, avail, fits: true } };
        break;
      }
      if (rowMode) chosen = rowMode.plan;
    }
    // 본문 기준 (담당자 지정 2027-01-02): 댓글을 다 넣느라 본문을 줄이거나 자르거나 잘게 쪼개지 않는다
    //  본문은 댓글 자리(댓글마다 최소 1.2cm)만 남기고 46%~40% 한 단 → 안 되면 단 나누기(확장 splitBody)
    //  댓글은 본문과 같은 배율로 남은 자리에 — 길면 댓글 윗부분만
    let bodyFirst = null;
    if (!chosen.fits && visuals.body) {
      const MIN_C = 1.2 * CM;
      // 댓글 자리는 댓글마다 최대 1.2cm, 짧은 댓글은 그 배율에서의 실제 높이만큼만.
      //  댓글이 본문 배율로 작아지면 비워 둔 자리가 남으므로, 정해진 배율로 댓글 자리를 다시 재서 최대 4번 맞춤 (2027-01-02 확인: 1.4cm 빈칸이 남아 본문이 작아지던 것)
      const tryAt = (guess) => {
        const reserve = n ? comments.slice(0, n).reduce((t, c) => t + Math.min(MIN_C, sizeAt(c, common(n, guess), Infinity).h), 0) + n * GAP : 0;
        const avail0 = G.yBottom - y - reserve;
        for (const sc0 of [SCALES[1], 0.44 * tsc(), 0.42 * tsc(), 0.4 * tsc()]) {
          const s1 = common(n, sc0);
          const b = sizeAt(visuals.body, s1, Infinity);
          if (b.h <= avail0) return { sc: s1, bodyH: b.h, cols: null };
        }
        const c2 = splitBody(visuals.body, { scale: common(n, SCALES[1]), avail: avail0, cs: [] }, y, !!(visuals.images || []).length);
        return c2 ? { sc: c2.plan.scale, bodyH: Math.max(...c2.placements.map((q) => q.h)), cols: c2 } : { sc: 0, bodyH: 0, cols: null };
      };
      // 댓글 자리를 잰 배율(g) ≥ 정해진 본문 배율 이어야 댓글이 잘리지 않음 → 그런 g 중 가장 작은 것을 반씩 좁혀 찾음 (8번)
      let hi = SCALES[1], r = tryAt(hi);
      if (r.sc && r.sc < hi) {
        let lo = r.sc;
        for (let t = 0; t < 8; t++) {
          const mid = (lo + hi) / 2, rm = tryAt(mid);
          if (rm.sc && rm.sc <= mid) { hi = mid; r = rm; } else lo = mid;
        }
      }
      let { sc, bodyH, cols } = r;
      if (sc) {
        const full = comments.map((c) => sizeAt(c, sc, Infinity));
        const room = G.yBottom - y - bodyH - GAP - Math.max(0, n - 1) * GAP;
        const hs = full.map((c) => c.h);
        const out = hs.map(() => 0);
        let left = room, rest = hs.map((_, k) => k);
        while (rest.length) {
          const share = left / rest.length;
          const small = rest.filter((k) => hs[k] <= share);
          if (!small.length) { for (const k of rest) out[k] = share; break; }
          for (const k of small) { out[k] = hs[k]; left -= hs[k]; }
          rest = rest.filter((k) => hs[k] > share);
        }
        const cs = full.map((c, k) => ({ w: c.w, h: out[k], crop: out[k] < c.h ? out[k] / c.h : 1 })).filter((c) => c.h >= Math.min(0.6 * CM, c.h / (c.crop || 1) - 1));
        bodyFirst = { cols, plan: { scale: sc, cs, body: cols ? null : sizeAt(visuals.body, sc, Infinity), avail: bodyH, fits: true } };
        rowMode = null;
        chosen = bodyFirst.plan;
      }
    }
    let split = bodyFirst && bodyFirst.cols ? bodyFirst.cols : null;
    if (!split && !chosen.fits && visuals.body) split = splitBody(visuals.body, chosen, y, !!(visuals.images || []).length);
    // 긴 본문을 2열로 나눴을 때: 댓글 2개는 나란히 말고 왼쪽에 위아래로 쌓음 (본문 글자 크기가 줄지 않을 때)
    // (담당자 수정 2026-12-08 avantemd/1967441: 댓글을 아래 한 줄에 나란히 → 왼쪽 위아래로, 사진 줄은 아래 안내선까지 크게)
    if (split && rowMode) {
      const stacked = plan(n, SCALES[1]);
      const s2 = stacked.avail > 1 * CM ? splitBody(visuals.body, stacked, y, !!(visuals.images || []).length) : null;
      if (s2 && s2.plan.scale >= split.plan.scale * 0.98) {
        split = s2;
        rowMode = null;
      }
    }
    // 본문을 단으로 나누느라 본문 배율이 줄었으면 댓글도 같은 배율로 다시 (줄어든 댓글만큼 본문 자리가 늘어 다시 맞춤 · 최대 4번)
    if (split && !rowMode && !bodyFirst) {
      const keep = split.plan.cs.length;
      for (let t = 0; t < 4 && split.plan.scale < (split.plan.cs[0] ? split.plan.cs[0].w / (comments[0].cssWidth * CSS_PX_EMU) : 0) * 0.999; t++) {
        const again = plan(keep, split.plan.scale);
        const s3 = splitBody(visuals.body, again, y, !!(visuals.images || []).length);
        if (!s3) break;
        split = s3;
      }
      // 마지막으로 댓글을 본문과 똑같은 배율로 (본문이 조금 더 줄었으면 댓글도)
      split.plan.cs = comments.slice(0, keep).map((c) => sizeAt(c, split.plan.scale, Infinity));
    }
    if (split && bodyFirst) {
      placements.push(...split.placements);
    } else if (split) {
      chosen = split.plan;
      placements.push(...split.placements);
    } else if (!chosen.fits && !rowMode) {
      for (let k = n; k >= Math.min(1, n); k--) {
        chosen = plan(k, SCALES[1]);
        if (chosen.avail >= 2 * CM) break;
      }
    }
    if (!split && visuals.body && chosen.body && chosen.avail > 0.5 * CM) {
      const b = chosen.body;
      const crop = b.h > chosen.avail ? chosen.avail / b.h : 1;
      placements.push({ kind: "body", item: visuals.body, x: G.xBody, y, w: b.w, h: b.h * crop, crop });
    }
    let imagesBottom = G.yBottom;
    if (rowMode) {
      let x = G.xText;
      rowMode.two.forEach((c, k) => {
        const it = comments[k];
        placements.push({ kind: "comment", item: it, region: { y0: 0, y1: it.canvas && it.canvas.height ? it.canvas.height : Math.round(it.cssHeight * (it.dpr || 1)), w: c.iw }, x, y: G.yBottom - c.h, w: c.w, h: c.h });
        x += c.w + GAP;
      });
      // 둘째 댓글이 오른쪽 사진 영역 아래까지 오면 사진은 그 위까지만
      if (G.xText + rowMode.two[0].w + GAP + rowMode.two[1].w > G.xImg) imagesBottom = G.yBottom - rowMode.rowH - GAP;
    }
    let cy = G.yBottom;
    for (let k = chosen.cs.length - 1; k >= 0; k--) {
      const c = chosen.cs[k];
      cy -= c.h;
      placements.push({ kind: "comment", item: comments[k], x: G.xText, y: cy, w: c.w, h: c.h, ...(c.crop && c.crop < 1 ? { crop: c.crop } : {}) });
      cy -= GAP;
    }

    let images = visuals.images || [];
    // 본문 글이 없으면(양식 문구만 있던 글 포함) 사진·영상을 본문 자리로
    //  - 가로로 긴 것: 본문 폭에 맞춰 크게
    //  - 세로로 긴 것: 오른쪽 영역과 같은 크기(2.8cm 폭)로 본문 자리 왼쪽부터 한 줄로 (담당자 수정 2026-10-19)
    if (!visuals.body && images.length && chosen.avail > 1.5 * CM) {
      const wide = images.filter((im) => im.cssWidth >= im.cssHeight);
      const tallOnes = images.filter((im) => im.cssWidth < im.cssHeight);
      let top = y;
      if (wide.length) {
        const placed = layoutBodyMedia(wide, top, chosen.avail);
        placements.push(...placed);
        top = Math.max(...placed.map((p) => p.y + p.h)) + IMG_GAP;
      }
      if (tallOnes.length) {
        if (!wide.length) top = Math.max(G.yImg, y - GAP); // 오른쪽 사진 줄과 같은 높이(8.03cm)에 맞춤
        const areaW = G.xRight - G.xBody;
        const w = (G.xImgR - G.xImg - IMG_GAP) / 2; // 2.8cm
        const perRow = Math.max(1, Math.floor((areaW + 0.25 * CM) / (w + 0.25 * CM)));
        const rowsN = Math.ceil(tallOnes.length / perRow);
        const hMax = Math.max(...tallOnes.map((im) => (w * im.cssHeight) / im.cssWidth));
        const room = y + chosen.avail - top;
        const s = Math.min(1, room / (rowsN * hMax + (rowsN - 1) * IMG_GAP));
        if (room > 1.5 * CM) {
          tallOnes.forEach((im, k) => {
            const r = Math.floor(k / perRow);
            const c = k % perRow;
            const ww = w * s;
            placements.push({ kind: "image", item: im, x: G.xBody + c * (ww + 0.25 * CM), y: top + r * (hMax * s + IMG_GAP), w: ww, h: (ww * im.cssHeight) / im.cssWidth });
          });
          images = images.filter((im) => !tallOnes.includes(im));
        }
      }
      images = images.filter((im) => !wide.includes(im));
    }
    // 긴 본문이라도 본문이 오른쪽 사진 영역(19.86cm) 앞에서 끝나고 사진이 1~2장이라 제 크기로 들어가면: 좁은 줄 말고 원래 사진 자리(8.03cm~)에
    // (담당자 수정 2026-12-08, 12/07 GN7 PE 와이퍼: 사진 1장을 오른쪽 영역 전체 폭으로)
    if (images.length && split && images.length <= 2) {
      const bodyRight = Math.max(0, ...placements.filter((q) => q.kind === "body").map((q) => q.x + q.w));
      if (bodyRight <= G.xImg - 0.1 * CM && layoutImagesUniform(images, G.yImg, imagesBottom).scale >= 0.999) split = null;
    }
    if (images.length && split) {
      // 긴 본문: 사진·영상은 오른쪽 끝 좁은 한 줄(3cm)에 위에서부터 세로로, 넘치면 같은 비율로 줄임
      const x0 = G.xImgR - NARROW_W;
      const hs = images.map((im) => (NARROW_W * im.cssHeight) / im.cssWidth);
      const total = hs.reduce((a, b) => a + b, 0) + (images.length - 1) * IMG_GAP;
      const room = imagesBottom - G.yTop;
      const gaps = (images.length - 1) * IMG_GAP;
      const sc = Math.min(1, (room - gaps) / (total - gaps)); // 사이 간격은 줄이지 않으므로 빼고 계산 (아래 안내선 넘지 않게)
      // 본문 단 오른쪽 끝과 표 오른쪽 끝(26.59cm) 사이 가운데 (담당자 수정 2026-12-08)
      const bodyRight = Math.max(G.xText, ...placements.filter((q) => q.kind === "body").map((q) => q.x + q.w));
      let yy = G.yTop;
      images.forEach((im, k) => {
        const w = NARROW_W * sc;
        const h = hs[k] * sc;
        const cx = (bodyRight + G.xTableR) / 2;
        const x = Math.min(G.xImgR + (G.xTableR - G.xImgR) / 2 - w / 2, Math.max(bodyRight + COL_GAP, cx - w / 2));
        placements.push({ kind: "image", item: im, x, y: yy, w, h });
        yy += h + IMG_GAP;
      });
      images = [];
    }
    if (images.length) {
      const normal = layoutImagesUniform(images, G.yImg, imagesBottom);
      const tall = layoutImagesUniform(images, G.yTop, imagesBottom);
      let use = normal.scale >= 0.999 ? normal : tall.scale > normal.scale * 1.1 ? tall : normal; // 크거나 많으면 위로 확장
      // 위로 확장하는 대신: 8.03cm 부터 위로 확장했을 때와 같은 크기로 두고, 넘치는 만큼 사진 위아래를 잘라 아래 안내선에 맞춤
      // (담당자 수정 2026-12-08 allfm01/2189591: 사진 줄을 본문 시작 높이에 맞추고 위아래를 잘라 아래까지 채움). 한 장당 35% 까지만 자름
      let cropped = null;
      // 단 정사각형·세로 사진이 혼자 반쪽 폭으로 들어간 줄이 섞여 있으면 자르지 않고 5.93cm~17.13cm 전체 높이로 키움
      // (담당자 수정 2026-12-15 steamgunz/42219: 작은 사진 2장 + 가로 사진 2장 세로 한 줄 → 자르지 않고 맨 위부터 아래까지 꽉 채움.
      //  가로 사진만 있는 줄은 12/08 규칙대로 8.03cm 부터 위아래 자름)
      const halfAlone = use === tall && tall.placed.some((p) => tall.placed.filter((q) => q.y === p.y).length === 1 && pairable(images[p.i]));
      if (use === tall && tall.placed.length && !halfAlone) {
        const rowsY = [...new Set(tall.placed.map((p) => p.y))].sort((a, b) => a - b);
        const rowH = rowsY.map((ry) => Math.max(...tall.placed.filter((p) => p.y === ry).map((p) => p.h)));
        const totalH = rowH.reduce((a, b) => a + b, 0) + (rowsY.length - 1) * IMG_GAP;
        const over = totalH - (imagesBottom - G.yImg);
        const sumH = rowH.reduce((a, b) => a + b, 0);
        if (over > 0 && over / sumH <= 0.35) {
          const f = over / sumH;
          let yy = G.yImg;
          cropped = [];
          rowsY.forEach((ry, r) => {
            const newH = rowH[r] * (1 - f);
            for (const p of tall.placed.filter((q) => q.y === ry)) {
              const im = images[p.i];
              const H = im.canvas && im.canvas.height ? im.canvas.height : Math.round(im.cssHeight);
              const W = im.canvas && im.canvas.width ? im.canvas.width : Math.round(im.cssWidth);
              const keep = Math.min(1, newH / p.h);
              const cut = Math.round((H * (1 - keep)) / 2); // 가운데 기준 위아래 같은 만큼
              cropped.push({ kind: "image", item: im, region: { y0: cut, y1: H - cut, w: W }, x: p.x, y: yy, w: p.w, h: p.h * keep });
            }
            yy += newH + IMG_GAP;
          });
        }
      }
      if (cropped) placements.push(...cropped);
      else for (const p of use.placed) placements.push({ kind: "image", item: images[p.i], x: p.x, y: p.y, w: p.w, h: p.h });
    }
    return { placements, scale: chosen.scale, dropped: rowMode ? 0 : comments.length - chosen.cs.length };
  }

  global.Layout = { layout, G, CM };
})(typeof window !== "undefined" ? window : self);
