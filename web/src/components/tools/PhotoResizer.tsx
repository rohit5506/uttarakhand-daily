"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ImageUp,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { captureEvent } from "@/lib/analytics";

type PresetId = "passport" | "signature" | "postcard" | "custom";
type FitMode = "fit" | "fill";

interface PresetConfig {
  id: PresetId;
  label: string;
  hint: string;
  width: number;
  height: number;
  minKB: number;
  maxKB: number;
  downloadName: string;
}

const PRESETS: PresetConfig[] = [
  {
    id: "passport",
    label: "Passport Photo",
    hint: "20–50 KB · 200 × 230 px",
    width: 200,
    height: 230,
    minKB: 20,
    maxKB: 50,
    downloadName: "shikharsetu-photo.jpg",
  },
  {
    id: "signature",
    label: "Signature",
    hint: "10–20 KB · 140 × 60 px",
    width: 140,
    height: 60,
    minKB: 10,
    maxKB: 20,
    downloadName: "shikharsetu-signature.jpg",
  },
  {
    id: "postcard",
    label: "Postcard Photo",
    hint: "50–100 KB · 400 × 600 px",
    width: 400,
    height: 600,
    minKB: 50,
    maxKB: 100,
    downloadName: "shikharsetu-postcard.jpg",
  },
  {
    id: "custom",
    label: "Custom",
    hint: "Set your own KB & px",
    width: 200,
    height: 230,
    minKB: 20,
    maxKB: 50,
    downloadName: "shikharsetu-photo.jpg",
  },
];

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

function formatKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function PhotoResizer() {
  const [presetId, setPresetId] = useState<PresetId>("passport");
  const [width, setWidth] = useState(200);
  const [height, setHeight] = useState(230);
  const [minKB, setMinKB] = useState(20);
  const [maxKB, setMaxKB] = useState(50);

  const [fitMode, setFitMode] = useState<FitMode>("fit");
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0); // -100 to 100
  const [offsetY, setOffsetY] = useState(0); // -100 to 100

  const [addStrip, setAddStrip] = useState(false);
  const [stripName, setStripName] = useState("");
  const [stripDate, setStripDate] = useState("");

  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceSize, setSourceSize] = useState<number>(0);
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputQuality, setOutputQuality] = useState<number>(0.9);
  const [processing, setProcessing] = useState(false);

  const sourceUrlRef = useRef<string | null>(null);
  const outputUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    };
  }, []);

  const applyPreset = (id: PresetId) => {
    setPresetId(id);
    if (id !== "custom") {
      const p = PRESETS.find((item) => item.id === id);
      if (p) {
        setWidth(p.width);
        setHeight(p.height);
        setMinKB(p.minKB);
        setMaxKB(p.maxKB);
      }
    }
    if (id === "signature") {
      setAddStrip(false);
      setFitMode("fit");
    }
  };

  const handleFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    setFileError(null);

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setFileError("Please select a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError("File is larger than 15 MB. Please choose a smaller image.");
      return;
    }

    if (sourceUrlRef.current) {
      URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = null;
    }

    const url = URL.createObjectURL(file);
    sourceUrlRef.current = url;
    setSourceUrl(url);
    setSourceSize(file.size);

    const img = new Image();
    img.onload = () => {
      setLoadedImage(img);
      setSourceDims({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      setFileError("Could not read this image. Please try another file.");
      setLoadedImage(null);
      setSourceDims(null);
    };
    img.src = url;
  }, []);

  // Re-render & binary-search compress whenever settings change
  useEffect(() => {
    if (!loadedImage) return;
    const targetW = Math.max(40, Math.min(2000, Math.round(width) || 200));
    const targetH = Math.max(30, Math.min(2000, Math.round(height) || 230));
    const minBytes = Math.max(1, minKB) * 1024;
    const maxBytes = Math.max(minKB, maxKB) * 1024;

    let cancelled = false;
    setProcessing(true);

    const run = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Solid #FFFFFF fill prevents transparent PNG signatures turning black in JPEG
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetW, targetH);

      const showStrip = addStrip && (stripName.trim() || stripDate.trim());
      const stripHeight = showStrip ? Math.max(24, Math.round(targetH * 0.18)) : 0;
      const drawAreaH = Math.max(10, targetH - stripHeight);

      const imgW = loadedImage.naturalWidth;
      const imgH = loadedImage.naturalHeight;
      const baseScale =
        fitMode === "fill"
          ? Math.max(targetW / imgW, drawAreaH / imgH)
          : Math.min(targetW / imgW, drawAreaH / imgH);
      const scale = baseScale * zoom;
      const drawW = imgW * scale;
      const drawH = imgH * scale;

      const maxPanX = Math.abs(targetW - drawW) / 2;
      const maxPanY = Math.abs(drawAreaH - drawH) / 2;
      const dx = (targetW - drawW) / 2 + (offsetX / 100) * Math.max(maxPanX, targetW * 0.25);
      const dy = (drawAreaH - drawH) / 2 + (offsetY / 100) * Math.max(maxPanY, drawAreaH * 0.25);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, targetW, drawAreaH);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(loadedImage, dx, dy, drawW, drawH);
      ctx.restore();

      if (showStrip) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, drawAreaH, targetW, stripHeight);
        ctx.strokeStyle = "#18181B";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, drawAreaH);
        ctx.lineTo(targetW, drawAreaH);
        ctx.stroke();

        ctx.fillStyle = "#000000";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const line1 = stripName.trim().toUpperCase();
        const line2 = stripDate.trim();
        const fontSize = Math.max(8, Math.min(18, Math.floor(stripHeight / (line1 && line2 ? 2.6 : 1.9))));
        ctx.font = `700 ${fontSize}px sans-serif`;

        if (line1 && line2) {
          ctx.fillText(line1, targetW / 2, drawAreaH + stripHeight * 0.34, targetW - 8);
          ctx.font = `600 ${Math.max(7, fontSize - 1)}px sans-serif`;
          ctx.fillText(line2, targetW / 2, drawAreaH + stripHeight * 0.72, targetW - 8);
        } else {
          ctx.fillText(line1 || line2, targetW / 2, drawAreaH + stripHeight / 2, targetW - 8);
        }
      }

      // Binary search JPEG quality between 0.10 and 0.95 (~8 iterations)
      let low = 0.1;
      let high = 0.95;
      let bestBlob: Blob | null = null;
      let bestQuality = 0.95;

      // Try highest quality first in case it's already within budget
      const maxQualityBlob = await canvasToBlob(canvas, high);
      if (maxQualityBlob && maxQualityBlob.size <= maxBytes) {
        bestBlob = maxQualityBlob;
        bestQuality = high;
      } else {
        for (let i = 0; i < 8; i++) {
          const mid = (low + high) / 2;
          const candidate = await canvasToBlob(canvas, mid);
          if (!candidate) break;

          if (candidate.size <= maxBytes) {
            bestBlob = candidate;
            bestQuality = mid;
            if (candidate.size >= minBytes) {
              low = mid;
            } else {
              low = mid;
            }
          } else {
            high = mid;
          }
        }
        if (!bestBlob) {
          bestBlob = await canvasToBlob(canvas, 0.1);
          bestQuality = 0.1;
        }
      }

      if (cancelled || !bestBlob) return;

      if (outputUrlRef.current) {
        URL.revokeObjectURL(outputUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(bestBlob);
      outputUrlRef.current = nextUrl;
      setOutputBlob(bestBlob);
      setOutputUrl(nextUrl);
      setOutputQuality(bestQuality);
      setProcessing(false);
    };

    const timer = window.setTimeout(() => {
      void run();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    loadedImage,
    width,
    height,
    minKB,
    maxKB,
    fitMode,
    zoom,
    offsetX,
    offsetY,
    addStrip,
    stripName,
    stripDate,
  ]);

  const outputKB = outputBlob ? outputBlob.size / 1024 : 0;
  const isOverMax = outputBlob ? outputKB > maxKB : false;
  const isUnderMin = outputBlob ? outputKB < minKB : false;
  const isInRange = Boolean(outputBlob && !isOverMax && !isUnderMin);

  const activePreset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const handleDownload = () => {
    if (!outputUrl || !outputBlob) return;
    const link = document.createElement("a");
    link.href = outputUrl;
    link.download = activePreset.downloadName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    captureEvent("photo_resizer_downloaded", { preset: presetId });
  };

  const resetTransforms = () => {
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
  };

  return (
    <div className="space-y-6">
      {/* Preset Selector */}
      <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
            1. Choose Preset
          </h2>
          <span className="text-[11px] text-stone-500 dark:text-zinc-400">
            Common examples — double-check exact specs in your recruitment PDF
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {PRESETS.map((preset) => {
            const active = presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                aria-pressed={active}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-amber-500 bg-amber-50/80 text-stone-900 dark:border-amber-500 dark:bg-amber-950/35 dark:text-zinc-50"
                    : "border-stone-200 bg-stone-50/60 text-stone-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                <div className="text-xs font-bold">{preset.label}</div>
                <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                  {preset.hint}
                </div>
              </button>
            );
          })}
        </div>

        {presetId === "custom" && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 dark:border-zinc-800 sm:grid-cols-4">
            <div>
              <label
                htmlFor="resizer-min-kb"
                className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
              >
                Min KB
              </label>
              <input
                id="resizer-min-kb"
                type="number"
                min={1}
                max={2000}
                value={minKB}
                onChange={(e) => setMinKB(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="resizer-max-kb"
                className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
              >
                Max KB
              </label>
              <input
                id="resizer-max-kb"
                type="number"
                min={1}
                max={2000}
                value={maxKB}
                onChange={(e) => setMaxKB(Math.max(minKB, Number(e.target.value) || minKB))}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="resizer-width"
                className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
              >
                Width (px)
              </label>
              <input
                id="resizer-width"
                type="number"
                min={40}
                max={2000}
                value={width}
                onChange={(e) => setWidth(Math.max(40, Math.min(2000, Number(e.target.value) || 200)))}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="resizer-height"
                className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
              >
                Height (px)
              </label>
              <input
                id="resizer-height"
                type="number"
                min={30}
                max={2000}
                value={height}
                onChange={(e) => setHeight(Math.max(30, Math.min(2000, Number(e.target.value) || 230)))}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
          </div>
        )}
      </section>

      {/* Upload Dropzone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30"
            : "border-stone-300 bg-white dark:border-zinc-700 dark:bg-zinc-900"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="sr-only"
          aria-label="Upload photo or signature"
        />
        <ImageUp className="mx-auto mb-2.5 h-8 w-8 text-amber-600 dark:text-amber-400" />
        <p className="text-sm font-semibold text-stone-800 dark:text-zinc-100">
          Drop your image here, or tap to choose from gallery / camera
        </p>
        <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400">
          Supports JPG, PNG, WebP · Max 15 MB · Never uploaded to any server
        </p>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          <ImageUp className="h-3.5 w-3.5" />
          Select Image
        </button>

        {fileError && (
          <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
            {fileError}
          </p>
        )}
      </section>

      {/* Editor & Live Previews */}
      {loadedImage && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Controls */}
          <section className="space-y-4 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
                2. Adjust Framing
              </h3>
              <button
                type="button"
                onClick={resetTransforms}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            <div
              role="group"
              aria-label="Framing mode"
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                onClick={() => setFitMode("fit")}
                aria-pressed={fitMode === "fit"}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  fitMode === "fit"
                    ? "border-zinc-900 bg-zinc-900 text-stone-50 dark:border-amber-500 dark:bg-amber-500 dark:text-zinc-950"
                    : "border-stone-200 bg-stone-50 text-stone-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                }`}
              >
                Fit (White Padding)
              </button>
              <button
                type="button"
                onClick={() => setFitMode("fill")}
                aria-pressed={fitMode === "fill"}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  fitMode === "fill"
                    ? "border-zinc-900 bg-zinc-900 text-stone-50 dark:border-amber-500 dark:bg-amber-500 dark:text-zinc-950"
                    : "border-stone-200 bg-stone-50 text-stone-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                }`}
              >
                Fill (Center Crop)
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block">
                <div className="mb-1 flex justify-between font-medium text-stone-700 dark:text-zinc-300">
                  <span>Zoom</span>
                  <span>{zoom.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between font-medium text-stone-700 dark:text-zinc-300">
                  <span>Horizontal Pan</span>
                  <span>{offsetX}%</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={2}
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="block">
                <div className="mb-1 flex justify-between font-medium text-stone-700 dark:text-zinc-300">
                  <span>Vertical Pan</span>
                  <span>{offsetY}%</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={2}
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>
            </div>

            {/* Optional Name & Date Strip */}
            <div className="border-t border-stone-100 pt-4 dark:border-zinc-800">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={addStrip}
                  onChange={(e) => setAddStrip(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 accent-amber-500"
                />
                Add Name &amp; Photo Date Strip
              </label>
              {addStrip && (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Candidate Name"
                    value={stripName}
                    onChange={(e) => setStripName(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    placeholder="Photo Date (e.g. 01-01-2027)"
                    value={stripDate}
                    onChange={(e) => setStripDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              )}
            </div>
          </section>

          {/* Side-by-Side Preview & Download */}
          <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900">
            <div>
              <h3 className="mb-3 font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
                3. Preview &amp; Download
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5 text-center">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                    Original
                  </div>
                  <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-100 p-2 dark:border-zinc-700 dark:bg-zinc-950">
                    {sourceUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={sourceUrl}
                        alt="Original preview"
                        className="max-h-full max-w-full object-contain"
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {sourceDims ? `${sourceDims.w}×${sourceDims.h} px` : "—"} ·{" "}
                    {formatKB(sourceSize)}
                  </div>
                </div>

                <div className="space-y-1.5 text-center">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                    Output JPG
                  </div>
                  <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-100 p-2 dark:border-zinc-700 dark:bg-zinc-950">
                    {outputUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={outputUrl}
                        alt="Resized output preview"
                        className="max-h-full max-w-full border border-stone-300 bg-white object-contain dark:border-zinc-600"
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-stone-600 dark:text-zinc-300">
                    {width}×{height} px ·{" "}
                    {outputBlob ? formatKB(outputBlob.size) : "…"}
                    {!processing && outputBlob && (
                      <span className="text-stone-400 dark:text-zinc-500">
                        {" "}
                        (q={Math.round(outputQuality * 100)}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              {outputBlob && (
                <div className="mt-4">
                  {isInRange && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        <strong>Ready to upload:</strong> {formatKB(outputBlob.size)}{" "}
                        is inside the target {minKB}–{maxKB} KB range (1 KB = 1024
                        bytes).
                      </span>
                    </div>
                  )}
                  {isUnderMin && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        <strong>Below {minKB} KB minimum:</strong> Output is{" "}
                        {formatKB(outputBlob.size)} at max JPEG quality. If your
                        portal rejects small files, try a slightly larger dimension
                        or higher-detail photo.
                      </span>
                    </div>
                  )}
                  {isOverMax && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        <strong>Still above {maxKB} KB:</strong> Even at lowest
                        JPEG quality (10%), this image is {formatKB(outputBlob.size)}
                        . Try using a cleaner background, tighter crop, or
                        lowering pixel dimensions slightly under Custom.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDownload}
              disabled={!outputBlob || processing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-stone-50 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              <Download className="h-4 w-4" />
              Download JPG ({activePreset.downloadName})
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
