let sz = 5;
let clr = [0, 0, 0, 100];
let mx = 0;
let my = 0;
let pmx = 0;
let pmy = 0;
let mdown = false;
let panX = 0;
let panY = 0;
let zoom = 1;
let pages = [];
let page = 0;

const STORAGE_DB_NAME = "comicdraw-db";
const STORAGE_DB_VERSION = 1;
const STORAGE_STORE = "projects";
const DEFAULT_PROJECT_ID = "default";

const tools = Object.freeze({
  pencil: 23798,
  fill: 934298,
});
let ctool = tools.pencil;

function fill(imageData, pos, boundaryData) {
  const data = imageData.data;
  const width = imageData.width;
  const height = imageData.height;
  const BOUNDARY_ALPHA_THRESHOLD = 220;
  const x0 = Math.round(pos.x);
  const y0 = Math.round(pos.y);

  if (x0 < 0 || x0 >= width || y0 < 0 || y0 >= height) return;

  const idx0 = (y0 * width + x0) * 4;
  if (boundaryData && boundaryData[idx0 + 3] >= BOUNDARY_ALPHA_THRESHOLD) return;

  const srcR = data[idx0];
  const srcG = data[idx0 + 1];
  const srcB = data[idx0 + 2];
  const srcA = data[idx0 + 3];
  const dstA = Math.round((Math.max(0, Math.min(100, clr[3])) / 100) * 255);

  if (srcR === clr[0] && srcG === clr[1] && srcB === clr[2] && srcA === dstA) return;

  const queue = [{ x: x0, y: y0 }];
  let head = 0;
  const dirs = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ];

  while (head < queue.length) {
    const first = queue[head++];
    const idx = (first.y * width + first.x) * 4;

    if (boundaryData && boundaryData[idx + 3] >= BOUNDARY_ALPHA_THRESHOLD) {
      continue;
    }

    if (
      data[idx] !== srcR ||
      data[idx + 1] !== srcG ||
      data[idx + 2] !== srcB ||
      data[idx + 3] !== srcA
    ) {
      continue;
    }

    data[idx] = clr[0];
    data[idx + 1] = clr[1];
    data[idx + 2] = clr[2];
    data[idx + 3] = dstA;

    dirs.forEach((dir) => {
      const nx = first.x + dir.x;
      const ny = first.y + dir.y;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
      queue.push({ x: nx, y: ny });
    });
  }
}

function toBlobAsync(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to create blob."));
        return;
      }
      resolve(blob);
    }, type);
  });
}

async function imageDataToPngBlob(imageData) {
  const temp = document.createElement("canvas");
  temp.width = imageData.width;
  temp.height = imageData.height;
  const tempCtx = temp.getContext("2d");
  tempCtx.putImageData(imageData, 0, 0);
  return toBlobAsync(temp, "image/png");
}

async function pngBlobToImageData(blob, width, height) {
  const temp = document.createElement("canvas");
  temp.width = width;
  temp.height = height;
  const tempCtx = temp.getContext("2d");
  const bitmap = await createImageBitmap(blob);
  tempCtx.clearRect(0, 0, width, height);
  tempCtx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return tempCtx.getImageData(0, 0, width, height);
}

function openStorageDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(STORAGE_DB_NAME, STORAGE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORAGE_STORE)) {
        db.createObjectStore(STORAGE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted."));
  });
}

async function saveProjectLocally(projectId, allPages, currentPage, width, height) {
  const serializedPages = [];
  for (let i = 0; i < allPages.length; i++) {
    const pg = allPages[i];
    if (!pg || !pg.fill || !pg.lines) continue;
    serializedPages.push({
      fillBlob: await imageDataToPngBlob(pg.fill),
      lineBlob: await imageDataToPngBlob(pg.lines),
    });
  }

  const payload = {
    savedAt: Date.now(),
    currentPage,
    width,
    height,
    pageCount: serializedPages.length,
    pages: serializedPages,
  };

  const db = await openStorageDb();
  const tx = db.transaction(STORAGE_STORE, "readwrite");
  tx.objectStore(STORAGE_STORE).put(payload, projectId);
  await txDone(tx);
  db.close();
}

async function loadProjectLocally(projectId) {
  const db = await openStorageDb();
  const tx = db.transaction(STORAGE_STORE, "readonly");
  const req = tx.objectStore(STORAGE_STORE).get(projectId);
  const payload = await new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  await txDone(tx);
  db.close();

  if (!payload || !payload.pages || payload.pages.length === 0) return null;

  const restoredPages = [];
  for (let i = 0; i < payload.pages.length; i++) {
    const pg = payload.pages[i];
    restoredPages.push({
      fill: await pngBlobToImageData(pg.fillBlob, payload.width, payload.height),
      lines: await pngBlobToImageData(pg.lineBlob, payload.width, payload.height),
    });
  }

  return {
    pages: restoredPages,
    currentPage: Math.max(0, Math.min(payload.currentPage, restoredPages.length - 1)),
    width: payload.width,
    height: payload.height,
  };
}

async function exportMergedPngZip() {
  const zip = new JSZip();

  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    if (!pg || !pg.fill || !pg.lines) continue;

    const out = document.createElement("canvas");
    out.width = pg.fill.width;
    out.height = pg.fill.height;
    const octx = out.getContext("2d");

    octx.putImageData(pg.fill, 0, 0);
    octx.putImageData(pg.lines, 0, 0);

    const pngBlob = await toBlobAsync(out, "image/png");
    zip.file(`page-${i + 1}.png`, pngBlob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  saveAs(zipBlob, "drawing.zip");
}
