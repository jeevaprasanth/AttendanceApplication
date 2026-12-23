import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ZoomIn, ZoomOut, Move, Save, X, Crop } from 'lucide-react';

const OUTPUT_SIZE = 400;
const CROP_VIEW_SIZE = 280;

export default function ImageCropModal({
  open,
  imageSrc,
  fileName = 'avatar.jpg',
  mimeType = 'image/jpeg',
  saving = false,
  onCancel,
  onSave,
}) {
  const imgRef = useRef(null);
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!open) return undefined;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, imageSrc]);

  const baseScale =
    imgSize.w && imgSize.h ? Math.max(CROP_VIEW_SIZE / imgSize.w, CROP_VIEW_SIZE / imgSize.h) : 1;
  const totalScale = baseScale * zoom;

  const clampOffset = useCallback(
    (nextX, nextY, nextZoom = zoom) => {
      if (!imgSize.w || !imgSize.h) return { x: 0, y: 0 };
      const sc = Math.max(CROP_VIEW_SIZE / imgSize.w, CROP_VIEW_SIZE / imgSize.h) * nextZoom;
      const dispW = imgSize.w * sc;
      const dispH = imgSize.h * sc;
      const maxX = Math.max(0, (dispW - CROP_VIEW_SIZE) / 2);
      const maxY = Math.max(0, (dispH - CROP_VIEW_SIZE) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    [imgSize.w, imgSize.h, zoom]
  );

  const handlePointerDown = (e) => {
    draggingRef.current = true;
    const pt = 'touches' in e ? e.touches[0] : e;
    dragStartRef.current = { x: pt.clientX, y: pt.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    const pt = 'touches' in e ? e.touches[0] : e;
    const dx = pt.clientX - dragStartRef.current.x;
    const dy = pt.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy));
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handleZoomChange = (nextZoom) => {
    const z = Math.min(3, Math.max(1, Number(nextZoom)));
    setZoom(z);
    setOffset((prev) => clampOffset(prev.x, prev.y, z));
  };

  const handleSaveCrop = () => {
    const img = imgRef.current;
    if (!img || !imgSize.w || !imgSize.h) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const factor = OUTPUT_SIZE / CROP_VIEW_SIZE;
    const drawW = imgSize.w * totalScale * factor;
    const drawH = imgSize.h * totalScale * factor;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * factor;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * factor;

    ctx.fillStyle = '#FFFFFF';
    if (mimeType !== 'image/png' && mimeType !== 'image/webp') {
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const outMime =
      mimeType === 'image/png'
        ? 'image/png'
        : mimeType === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const dataUrl = canvas.toDataURL(outMime, 0.88);
    onSave?.(dataUrl, outMime, fileName);
  };

  if (!open || !imageSrc || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Crop Profile Image"
    >
      <div className="w-full max-w-[440px] max-h-[92dvh] flex flex-col rounded-[22px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#24344F] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[10px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Crop Profile Photo
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Drag to reposition and use slider to zoom
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close crop dialog"
            className="w-8 h-8 rounded-[10px] text-[#64748B] hover:bg-slate-100 dark:hover:bg-[#1E2E4A] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Crop Area */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col items-center gap-4">
          <div
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
            style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
            className="relative rounded-[16px] bg-slate-900 overflow-hidden cursor-move touch-none select-none ring-1 ring-slate-300 dark:ring-[#304363]"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                setImgSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
              }}
              style={{
                width: imgSize.w ? imgSize.w * totalScale : 'auto',
                height: imgSize.h ? imgSize.h * totalScale : 'auto',
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
              }}
              className="absolute top-1/2 left-1/2 max-w-none pointer-events-none"
            />
            {/* Circular preview cutout overlay */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none rounded-full shadow-[0_0_0_9999px_rgba(15,23,42,0.58)] ring-2 ring-white/90"
            />
          </div>

          <div className="w-full max-w-[280px] flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#304363] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => handleZoomChange(e.target.value)}
              className="flex-1 accent-[#2563EB] cursor-pointer"
              aria-label="Zoom level"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#304363] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <Move className="w-3.5 h-3.5" />
            Output: 400×400 px optimized circular avatar
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 shrink-0 border-t border-slate-100 dark:border-[#24344F] bg-slate-50/70 dark:bg-[#111B30]/70 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="h-9 px-4 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveCrop}
            disabled={saving || !imgSize.w}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Photo'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
