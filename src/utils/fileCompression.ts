import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, zipSync } from 'fflate';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MEMO_MAX_UNCOMPRESSED_BYTES = 5 * 1024 * 1024; // 5 MB
export const MEMO_TARGET_COMPRESSED_BYTES = 1 * 1024 * 1024; // 1 MB (1,048,576 bytes)
const SAFE_TARGET_BYTES = 950 * 1024; // ~0.93 MiB / < 1 MB in both decimal and binary

export interface CompressionResult {
  file: File;
  compressed: boolean;
  originalSize: number;
  finalSize: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode canvas image'));
      },
      mimeType,
      quality
    );
  });
}

async function encodeCanvasUnderBudget(
  sourceCanvas: HTMLCanvasElement,
  budgetBytes: number,
  allowPngIfSmall = false
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' }> {
  if (allowPngIfSmall) {
    const pngBlob = await canvasToBlob(sourceCanvas, 'image/png');
    if (pngBlob.size <= budgetBytes) {
      return {
        bytes: new Uint8Array(await pngBlob.arrayBuffer()),
        mime: 'image/png',
      };
    }
  }

  let workingCanvas = sourceCanvas;
  let ownsWorkingCanvas = false;

  const disposeWorking = () => {
    if (ownsWorkingCanvas && workingCanvas !== sourceCanvas) {
      workingCanvas.width = 0;
      workingCanvas.height = 0;
    }
  };

  try {
    // Up to 4 downscale attempts if even low JPEG quality exceeds budget
    for (let scaleAttempt = 0; scaleAttempt < 4; scaleAttempt++) {
      // Quick check at decent quality first
      let bestBlob = await canvasToBlob(workingCanvas, 'image/jpeg', 0.72);
      if (bestBlob.size <= budgetBytes) {
        return {
          bytes: new Uint8Array(await bestBlob.arrayBuffer()),
          mime: 'image/jpeg',
        };
      }

      // Binary search quality between 0.16 and 0.68
      let low = 0.16;
      let high = 0.68;
      let fittingBlob: Blob | null = null;
      let smallestBlob = bestBlob;

      for (let step = 0; step < 5; step++) {
        const mid = (low + high) / 2;
        const candidate = await canvasToBlob(workingCanvas, 'image/jpeg', mid);
        if (candidate.size < smallestBlob.size) {
          smallestBlob = candidate;
        }
        if (candidate.size <= budgetBytes) {
          fittingBlob = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (fittingBlob) {
        return {
          bytes: new Uint8Array(await fittingBlob.arrayBuffer()),
          mime: 'image/jpeg',
        };
      }

      // Need smaller dimensions to meet byte budget cleanly
      const minWidth = 120;
      const minHeight = 120;
      if (workingCanvas.width <= minWidth && workingCanvas.height <= minHeight) {
        return {
          bytes: new Uint8Array(await smallestBlob.arrayBuffer()),
          mime: 'image/jpeg',
        };
      }

      const rawRatio = Math.sqrt(budgetBytes / Math.max(1, smallestBlob.size)) * 0.88;
      const clampedRatio = Math.min(0.8, Math.max(0.32, rawRatio));
      const nextW = Math.max(minWidth, Math.round(workingCanvas.width * clampedRatio));
      const nextH = Math.max(minHeight, Math.round(workingCanvas.height * clampedRatio));

      const nextCanvas = document.createElement('canvas');
      nextCanvas.width = nextW;
      nextCanvas.height = nextH;
      const ctx = nextCanvas.getContext('2d');
      if (!ctx) {
        return {
          bytes: new Uint8Array(await smallestBlob.arrayBuffer()),
          mime: 'image/jpeg',
        };
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, nextW, nextH);
      ctx.drawImage(workingCanvas, 0, 0, nextW, nextH);

      disposeWorking();
      workingCanvas = nextCanvas;
      ownsWorkingCanvas = true;
    }

    const fallbackBlob = await canvasToBlob(workingCanvas, 'image/jpeg', 0.2);
    return {
      bytes: new Uint8Array(await fallbackBlob.arrayBuffer()),
      mime: 'image/jpeg',
    };
  } finally {
    disposeWorking();
  }
}

async function renderAndPackPdf(
  sourceBytes: Uint8Array,
  targetTotalBytes: number,
  onProgress?: (status: string) => void
): Promise<Uint8Array> {
  const loadingTask = pdfjsLib.getDocument({ data: sourceBytes.slice(0) });
  const pdf = await loadingTask.promise;

  try {
    const numPages = pdf.numPages;
    const outPdf = await PDFDocument.create();

    const estimatedOverhead = Math.min(
      Math.floor(targetTotalBytes * 0.35),
      18 * 1024 + numPages * 1400
    );
    const totalImageBudget = Math.max(
      120 * 1024,
      targetTotalBytes - estimatedOverhead
    );
    const perPageBudget = Math.max(3072, Math.floor(totalImageBudget / Math.max(1, numPages)));

    const maxRenderWidth =
      numPages <= 3
        ? 1400
        : numPages <= 10
        ? 1100
        : numPages <= 25
        ? 850
        : numPages <= 60
        ? 640
        : 480;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      onProgress?.(`Compressing PDF page ${pageNum} of ${numPages} to ≤ 1 MB...`);

      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(
        2.0,
        Math.max(0.35, maxRenderWidth / Math.max(1, baseViewport.width))
      );
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not create 2D canvas context for PDF compression');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      page.cleanup();

      try {
        const { bytes: jpgBytes } = await encodeCanvasUnderBudget(canvas, perPageBudget, false);
        const embeddedImg = await outPdf.embedJpg(jpgBytes);
        const outPage = outPdf.addPage([baseViewport.width, baseViewport.height]);
        outPage.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: baseViewport.width,
          height: baseViewport.height,
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    return await outPdf.save({ useObjectStreams: true });
  } finally {
    await loadingTask.destroy();
  }
}

async function compressPdfToUnder1MB(
  file: File,
  sourceBytes: Uint8Array,
  onProgress?: (status: string) => void
): Promise<File> {
  onProgress?.(`Compressing ${file.name} (${formatFileSize(file.size)}) to ≤ 1 MB...`);

  // Fast path: strip unused PDF objects/streams cleanly first
  try {
    const parsed = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
    const structurallyOptimized = await parsed.save({ useObjectStreams: true });
    if (structurallyOptimized.byteLength <= SAFE_TARGET_BYTES) {
      return new File([new Uint8Array(structurallyOptimized)], file.name, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
    }
  } catch {
    // Fall through to page rasterization & JPEG re-encoding
  }

  let packed = await renderAndPackPdf(sourceBytes, SAFE_TARGET_BYTES, onProgress);

  // Safety pass if large page count overhead pushed result slightly above 1 MB
  if (packed.byteLength > MEMO_TARGET_COMPRESSED_BYTES) {
    const ratio = SAFE_TARGET_BYTES / packed.byteLength;
    const tighterTarget = Math.max(
      250 * 1024,
      Math.floor(SAFE_TARGET_BYTES * ratio * 0.86)
    );
    packed = await renderAndPackPdf(sourceBytes, tighterTarget, onProgress);
  }

  return new File([new Uint8Array(packed)], file.name, {
    type: 'application/pdf',
    lastModified: Date.now(),
  });
}

function loadImageElement(bytes: Uint8Array, mime: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: mime });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function guessImageMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

async function compressDocxToUnder1MB(
  file: File,
  sourceBytes: Uint8Array,
  onProgress?: (status: string) => void
): Promise<File> {
  onProgress?.(`Compressing DOCX archive (${formatFileSize(file.size)}) to ≤ 1 MB...`);

  const entries = unzipSync(sourceBytes);

  // Fast lossless pass: level 9 DEFLATE might already shrink uncompressed DOCX under 1 MB
  const losslessZip = zipSync(entries, { level: 9 });
  if (losslessZip.byteLength <= SAFE_TARGET_BYTES) {
    return new File([new Uint8Array(losslessZip)], file.name, {
      type:
        file.type ||
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      lastModified: Date.now(),
    });
  }

  const imageKeys = Object.keys(entries).filter((key) =>
    /^word\/media\/.*\.(png|jpe?g|webp|bmp|gif)$/i.test(key) &&
    entries[key].byteLength > 6 * 1024
  );

  if (imageKeys.length === 0) {
    if (losslessZip.byteLength <= MEMO_TARGET_COMPRESSED_BYTES) {
      return new File([new Uint8Array(losslessZip)], file.name, {
        type:
          file.type ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        lastModified: Date.now(),
      });
    }
    throw new Error(
      `This DOCX is ${formatFileSize(losslessZip.byteLength)} of non-image XML/embedded data and cannot be compressed under 1 MB.`
    );
  }

  const nonImageEntries: Record<string, Uint8Array> = {};
  for (const key of Object.keys(entries)) {
    if (!imageKeys.includes(key)) {
      nonImageEntries[key] = entries[key];
    }
  }
  const nonImageCompressedSize = zipSync(nonImageEntries, { level: 9 }).byteLength;

  const packWithBudget = async (targetTotal: number) => {
    const mediaBudget = Math.max(32 * 1024, targetTotal - nonImageCompressedSize - 8 * 1024);
    const totalMediaBytes = imageKeys.reduce((acc, k) => acc + entries[k].byteLength, 0);
    const updatedEntries: Record<string, Uint8Array> = { ...entries };

    for (let idx = 0; idx < imageKeys.length; idx++) {
      const key = imageKeys[idx];
      onProgress?.(
        `Compressing embedded image ${idx + 1} of ${imageKeys.length} to ≤ 1 MB...`
      );
      const orig = entries[key];
      const imgBudget = Math.max(
        2048,
        Math.floor((mediaBudget * orig.byteLength) / Math.max(1, totalMediaBytes))
      );

      try {
        const mime = guessImageMime(key);
        const img = await loadImageElement(orig, mime);
        const maxDim = 1400;
        const scale = Math.min(1, maxDim / Math.max(1, img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const isPng = key.toLowerCase().endsWith('.png');
        const { bytes: compressedImg } = await encodeCanvasUnderBudget(
          canvas,
          imgBudget,
          isPng
        );
        canvas.width = 0;
        canvas.height = 0;

        if (compressedImg.byteLength < orig.byteLength) {
          updatedEntries[key] = compressedImg;
        }
      } catch {
        // Leave image as-is if unsupported browser image codec (e.g. EMF/WMF)
      }
    }

    return zipSync(updatedEntries, { level: 9 });
  };

  let zipped = await packWithBudget(SAFE_TARGET_BYTES);
  if (zipped.byteLength > MEMO_TARGET_COMPRESSED_BYTES) {
    const ratio = SAFE_TARGET_BYTES / zipped.byteLength;
    zipped = await packWithBudget(Math.floor(SAFE_TARGET_BYTES * ratio * 0.85));
  }

  return new File([new Uint8Array(zipped)], file.name, {
    type:
      file.type ||
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    lastModified: Date.now(),
  });
}

function hasMagic(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

export async function compressMemoFileIfNeeded(
  file: File,
  onProgress?: (status: string) => void
): Promise<CompressionResult> {
  const originalSize = file.size;

  if (originalSize <= MEMO_MAX_UNCOMPRESSED_BYTES) {
    return {
      file,
      compressed: false,
      originalSize,
      finalSize: originalSize,
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const lowerName = file.name.toLowerCase();

  // Detect format using magic bytes first, fallback to extension
  const isPdf =
    hasMagic(bytes, [0x25, 0x50, 0x44, 0x46]) || // %PDF
    file.type === 'application/pdf' ||
    lowerName.endsWith('.pdf');

  const isZipDocx =
    hasMagic(bytes, [0x50, 0x4b, 0x03, 0x04]) || // PK..
    lowerName.endsWith('.docx');

  let compressedFile: File;
  if (isPdf) {
    compressedFile = await compressPdfToUnder1MB(file, bytes, onProgress);
  } else if (isZipDocx) {
    compressedFile = await compressDocxToUnder1MB(file, bytes, onProgress);
  } else {
    throw new Error(
      `Files over 5 MB (${formatFileSize(originalSize)}) must be PDF or DOCX so they can be compressed to ≤ 1 MB before upload.`
    );
  }

  return {
    file: compressedFile,
    compressed: true,
    originalSize,
    finalSize: compressedFile.size,
  };
}
