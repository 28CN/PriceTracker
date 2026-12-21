'use client';

import { ExternalLink, Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent
} from 'react';

import {
  clampPanOffset,
  clampScale,
  LIGHTBOX_CLICK_ZOOM,
  LIGHTBOX_DRAG_THRESHOLD_PX,
  LIGHTBOX_MAX_SCALE,
  LIGHTBOX_MIN_SCALE,
  pinchDistance,
  zoomAroundPoint,
  type Point
} from '@/lib/lightboxMath';

type ImageLightboxProps = {
  open: boolean;
  src: string;
  alt: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
};

/**
 * Full-viewport image viewer stacked in the native dialog top layer.
 * Supports click-to-zoom, wheel zoom, mouse drag-to-pan, touch pinch zoom,
 * Escape, toolbar controls, and clicking the dark backdrop to close.
 */
export default function ImageLightbox({
  open,
  src,
  alt,
  title,
  subtitle,
  onClose
}: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const scaleRef = useRef(1);
  const offsetRef = useRef<Point>({ x: 0, y: 0 });
  const activePointers = useRef<Map<number, Point>>(new Map());
  const dragStartRef = useRef<{ pointerId: number; point: Point; originOffset: Point; moved: boolean } | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const downOnImageRef = useRef(false);
  const suppressBackdropClickRef = useRef(false);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  const measureSizes = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    const viewport = stage
      ? { width: stage.clientWidth, height: stage.clientHeight }
      : { width: window.innerWidth, height: window.innerHeight };
    const baseSize = img
      ? { width: img.offsetWidth || viewport.width, height: img.offsetHeight || viewport.height }
      : viewport;
    return { viewport, baseSize };
  }, []);

  const resetZoom = useCallback(() => {
    scaleRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDragging(false);
  }, []);

  const applyZoom = useCallback(
    (nextScale: number, focalPointFromCenter: Point = { x: 0, y: 0 }) => {
      const { viewport, baseSize } = measureSizes();
      const result = zoomAroundPoint({
        currentScale: scaleRef.current,
        nextScale,
        currentOffset: offsetRef.current,
        focalPointFromCenter,
        baseSize,
        viewport
      });
      scaleRef.current = result.scale;
      offsetRef.current = result.offset;
      setScale(result.scale);
      setOffset(result.offset);
    },
    [measureSizes]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      resetZoom();
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, src, resetZoom]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        applyZoom(scaleRef.current + 0.5);
      } else if (event.key === '-') {
        event.preventDefault();
        applyZoom(scaleRef.current - 0.5);
      } else if (event.key === '0') {
        event.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, applyZoom, resetZoom]);

  function getFocalFromCenter(clientX: number, clientY: number): Point {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    return {
      x: clientX - (rect.left + rect.width / 2),
      y: clientY - (rect.top + rect.height / 2)
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const point = { x: event.clientX, y: event.clientY };
    activePointers.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (activePointers.current.size === 1) {
      downOnImageRef.current = event.target === imgRef.current;
      dragStartRef.current = {
        pointerId: event.pointerId,
        point,
        originOffset: offsetRef.current,
        moved: false
      };
      pinchStartRef.current = null;
      if (scaleRef.current > 1) {
        setDragging(true);
      }
    } else if (activePointers.current.size === 2) {
      const pts = [...activePointers.current.values()];
      pinchStartRef.current = {
        dist: pinchDistance(pts[0], pts[1]),
        scale: scaleRef.current
      };
      dragStartRef.current = null;
      setDragging(false);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!activePointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    activePointers.current.set(event.pointerId, point);

    if (activePointers.current.size === 2 && pinchStartRef.current) {
      const pts = [...activePointers.current.values()];
      const nextDist = pinchDistance(pts[0], pts[1]);
      if (pinchStartRef.current.dist > 0) {
        const nextScale = clampScale(
          pinchStartRef.current.scale * (nextDist / pinchStartRef.current.dist)
        );
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        applyZoom(nextScale, getFocalFromCenter(midX, midY));
      }
      suppressBackdropClickRef.current = true;
      return;
    }

    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;

    const dx = point.x - start.point.x;
    const dy = point.y - start.point.y;
    if (Math.hypot(dx, dy) >= LIGHTBOX_DRAG_THRESHOLD_PX) {
      start.moved = true;
    }

    if (scaleRef.current > 1 && start.moved) {
      const { viewport, baseSize } = measureSizes();
      const clamped = clampPanOffset(
        { x: start.originOffset.x + dx, y: start.originOffset.y + dy },
        scaleRef.current,
        baseSize,
        viewport
      );
      offsetRef.current = clamped;
      setOffset(clamped);
      suppressBackdropClickRef.current = true;
    }
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    activePointers.current.delete(event.pointerId);

    if (activePointers.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (start && start.pointerId === event.pointerId) {
      const wasTap = !start.moved;
      const tappedImage = downOnImageRef.current;
      dragStartRef.current = null;
      setDragging(false);

      if (wasTap) {
        if (tappedImage) {
          if (scaleRef.current > 1) {
            resetZoom();
          } else {
            applyZoom(LIGHTBOX_CLICK_ZOOM, getFocalFromCenter(event.clientX, event.clientY));
          }
        } else if (!suppressBackdropClickRef.current && event.target === stageRef.current) {
          onClose();
        }
      }
    }

    if (activePointers.current.size === 0) {
      // Clear suppression on next tick after click/pointerup sequence completes.
      window.setTimeout(() => {
        suppressBackdropClickRef.current = false;
      }, 0);
    }
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
    applyZoom(scaleRef.current * factor, getFocalFromCenter(event.clientX, event.clientY));
  }

  return (
    <dialog
      ref={dialogRef}
      className="dh-lightbox"
      aria-label={`Full image preview: ${title}`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      {open ? (
        <div className="dh-lightbox-shell">
          <div className="dh-lightbox-bar">
            <div className="dh-lightbox-caption">
              <strong>{title}</strong>
              {subtitle ? <span>{subtitle}</span> : null}
            </div>
            <div className="dh-lightbox-controls">
              <button
                type="button"
                className="dh-lb-btn"
                aria-label="Zoom out"
                disabled={scale <= LIGHTBOX_MIN_SCALE}
                onClick={() => applyZoom(scaleRef.current - 0.5)}
              >
                <Minus size={16} aria-hidden="true" />
              </button>
              <span className="dh-lb-zoom" aria-live="polite">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                className="dh-lb-btn"
                aria-label="Zoom in"
                disabled={scale >= LIGHTBOX_MAX_SCALE}
                onClick={() => applyZoom(scaleRef.current + 0.5)}
              >
                <Plus size={16} aria-hidden="true" />
              </button>
              {scale > 1 ? (
                <button
                  type="button"
                  className="dh-lb-btn"
                  aria-label="Reset zoom"
                  onClick={resetZoom}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
              ) : null}
              <a
                href={src}
                target="_blank"
                rel="noopener noreferrer"
                className="dh-lb-btn"
                aria-label="Open original image in new tab"
                title="Open original"
              >
                <ExternalLink size={15} aria-hidden="true" />
              </a>
              <button
                type="button"
                className="dh-lb-btn is-close"
                aria-label="Close full image"
                onClick={onClose}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            ref={stageRef}
            className={`dh-lightbox-stage${scale > 1 ? ' is-zoomed' : ''}${dragging ? ' is-dragging' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onWheel={handleWheel}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- interactive full-viewport viewer */}
            <img
              ref={imgRef}
              src={src}
              alt={alt}
              className="dh-lightbox-img"
              draggable={false}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`
              }}
            />
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
