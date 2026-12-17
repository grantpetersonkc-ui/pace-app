/** On-device text recognition for run screenshots (tesseract.js, self-hosted under /tesseract). */

/** Grayscale, invert dark-mode screenshots, and upscale small images: OCR reads dark-on-light best. */
async function preprocess(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const scale = bmp.width < 1000 ? 2 : bmp.width > 2400 ? 2400 / bmp.width : 1;
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const px = img.data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = g;
    sum += g;
  }
  if (sum / (px.length / 4) < 110) {
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function readScreenshot(file: File, onProgress?: (p: number) => void): Promise<string> {
  const [{ createWorker }, canvas] = await Promise.all([import("tesseract.js"), preprocess(file)]);
  const worker = await createWorker("eng", 1, {
    workerPath: new URL("tesseract/worker.min.js", document.baseURI).href,
    corePath: new URL("tesseract/", document.baseURI).href,
    langPath: new URL("tesseract/lang", document.baseURI).href,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
