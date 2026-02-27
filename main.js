/**
 * @type {HTMLCanvasElement}
 */
const canv = document.getElementById("canv");
const fillCanv = document.getElementById("fillCanv");
const stage = document.getElementById("stage");
const ctx = canv.getContext("2d", { willReadFrequently: true });
const fillCtx = fillCanv.getContext("2d", { willReadFrequently: true });
ctx.lineCap = "round";

function capturePageFromCanvas() {
  return {
    fill: fillCtx.getImageData(0, 0, fillCanv.width, fillCanv.height),
    lines: ctx.getImageData(0, 0, canv.width, canv.height),
  };
}

function saveCurrentPageToMemory() {
  pages[page] = capturePageFromCanvas();
}

function resetToBlankPage() {
  ctx.clearRect(0, 0, canv.width, canv.height);
  fillCtx.clearRect(0, 0, fillCanv.width, fillCanv.height);
  fillCtx.fillStyle = "white";
  fillCtx.fillRect(0, 0, fillCanv.width, fillCanv.height);
}

function changePage(pg) {
  if (!pages[pg] || !pages[pg].fill || !pages[pg].lines) return;
  ctx.putImageData(pages[pg].lines, 0, 0);
  fillCtx.putImageData(pages[pg].fill, 0, 0);
}
function getCanvasPoint(e) {
  const rect = stage.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * canv.width,
    y: ((e.clientY - rect.top) / rect.height) * canv.height,
  };
}

// canvas resizing/movement
{
  const MIN_ZOOM = 0.2;
  const MAX_ZOOM = 6;

  function applyView() {
    stage.style.transformOrigin = "0 0";
    stage.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  scrollarea.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();

      if (e.ctrlKey) {
        const rect = stage.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;

        const factor = Math.exp(-e.deltaY * 0.0015);
        const newZoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const s = newZoom / zoom;

        panX = cx - (cx - panX) * s;
        panY = cy - (cy - panY) * s;
        zoom = newZoom;
      } else {
        panX -= e.deltaX;
        panY -= e.deltaY;
      }

      applyView();
    },
    { passive: false },
  );

  // Touch: 2-finger pan + pinch zoom
  const pointers = new Map();
  let lastCenter = null;
  let lastDist = null;

  function getTwo() {
    return Array.from(pointers.values()).slice(0, 2);
  }

  stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      const [a, b] = getTwo();
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dist = Math.hypot(a.x - b.x, a.y - b.y);

      if (lastCenter && lastDist) {
        panX += center.x - lastCenter.x;
        panY += center.y - lastCenter.y;

        const rect = stage.getBoundingClientRect();
        const cx = center.x - rect.left;
        const cy = center.y - rect.top;

        const newZoom = clamp(zoom * (dist / lastDist), MIN_ZOOM, MAX_ZOOM);
        const s = newZoom / zoom;

        panX = cx - (cx - panX) * s;
        panY = cy - (cy - panY) * s;
        zoom = newZoom;
      }

      lastCenter = center;
      lastDist = dist;
      applyView();
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) {
      lastCenter = null;
      lastDist = null;
    }
  }

  stage.addEventListener("pointerup", endPointer);
  stage.addEventListener("pointercancel", endPointer);
  stage.addEventListener("pointerleave", endPointer);

  applyView();
}

// canvas drawing/filling
canv.addEventListener("mousedown", (e) => {
  const pos = getCanvasPoint(e);

  if (ctool === tools.fill) {
    const colorData = fillCtx.getImageData(
      0,
      0,
      fillCanv.width,
      fillCanv.height,
    );
    const lineData = ctx.getImageData(0, 0, canv.width, canv.height);
    fill(colorData, pos, lineData.data);
    fillCtx.putImageData(colorData, 0, 0);
    saveCurrentPageToMemory();
    return;
  }

  mdown = true;
  mx = pmx = pos.x;
  my = pmy = pos.y;
});

window.addEventListener("mouseup", () => {
  mdown = false;
});

canv.addEventListener("mousemove", (e) => {
  if (!mdown || ctool !== tools.pencil) return;

  pmx = mx;
  pmy = my;
  const pos = getCanvasPoint(e);
  mx = pos.x;
  my = pos.y;

  ctx.lineWidth = sz;
  ctx.strokeStyle = `rgba(${clr[0]},${clr[1]},${clr[2]},${clr[3] / 100})`;
  ctx.beginPath();
  ctx.moveTo(pmx, pmy);
  ctx.lineTo(mx, my);
  ctx.stroke();
  saveCurrentPageToMemory();
});

bwr.onchange = () => {
  sz = bwr.value;
};
bwr.onmousemove = () => {
  bwrvs.innerText = bwr.value;
  sz = bwr.value;
};

Array.from(document.querySelectorAll(".cpbtn")).forEach((b) => {
  b.onclick = () => {
    /**
     * @type {String}
     */
    const c = b.style.backgroundColor;
    const red = parseFloat(c.split("(")[1].split(",")[0]);
    const green = parseFloat(c.split("(")[1].split(",")[1]);
    const blue = parseFloat(c.split("(")[1].split(",")[2].split(")")[0]);
    clr = [red, green, blue, 100];
  };
});
Array.from(document.querySelectorAll(".spsib")).forEach((b) => {
  b.onclick = () => {
    sz = b.value;
  };
});
pbb.onclick = () => {
  ctool = tools.fill;
};
pnb.onclick = () => {
  ctool = tools.pencil;
};

npgbtn.onclick = () => {
  saveCurrentPageToMemory();
  page += 1;
  if (!pages[page]) {
    resetToBlankPage();
    pages.push(capturePageFromCanvas());
  } else {
    changePage(page);
  }
    pgnbq.innerText = page + 1;
};
ppgbtn.onclick = () => {
  if (page > 0) {
    saveCurrentPageToMemory();
    page -= 1;
    pgnbq.innerText = page + 1;
    changePage(page);
  }
};
downloadbtn.onclick=async()=>{
  try{
    saveCurrentPageToMemory();
    await exportMergedPngZip()
  } catch(e){
    alert("Error downloading: "+e)
  }
}

saveLocalBtn.onclick = async () => {
  try {
    saveCurrentPageToMemory();
    await saveProjectLocally(
      DEFAULT_PROJECT_ID,
      pages,
      page,
      canv.width,
      canv.height,
    );
    alert("Saved locally.");
  } catch (e) {
    alert("Error saving local data: " + e);
  }
};

loadLocalBtn.onclick = async () => {
  try {
    const loaded = await loadProjectLocally(DEFAULT_PROJECT_ID);
    if (!loaded) {
      alert("No local save found.");
      return;
    }
    pages = loaded.pages;
    page = loaded.currentPage;
    changePage(page);
    pgnbq.innerText = page + 1;
    alert("Loaded local save.");
  } catch (e) {
    alert("Error loading local data: " + e);
  }
};

if (pages.length === 0) {
  resetToBlankPage();
  pages.push(capturePageFromCanvas());
}
