"use client";
/* eslint-disable @next/next/no-img-element -- customer media and local upload previews use dynamic hosted image URLs. */

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, Upload, X } from "lucide-react";
import { listWebsiteImagesAction, uploadWebsiteImageAction } from "@/lib/actions/website-media-actions";
import type { WebsiteDocument } from "@/lib/website-templates";
import { MAX_WEBSITE_IMAGE_BYTES, WEBSITE_IMAGE_OUTPUT_DIMENSION, type WebsiteImage } from "@/lib/website-media/model";

type ImageActions = {
  upload: typeof uploadWebsiteImageAction;
  list: typeof listWebsiteImagesAction;
};
type ImageScope = {
  siteId: string;
  enabled: boolean;
  legacyEditing: boolean;
  guidance: string;
  actions: ImageActions;
  pending: (id: string, active: boolean) => void;
};
const defaultActions = { upload: uploadWebsiteImageAction, list: listWebsiteImagesAction };
const ImageContext = createContext<ImageScope>({ siteId: "", enabled: false, legacyEditing: true, guidance: "Device uploads are available in the business owner’s editor. Existing managed-draft image addresses remain editable here.", actions: defaultActions, pending: () => {} });

/** A scope is supplied only by an editor for the signed-in business's website. */
export function WebsiteImageProvider({ siteId = "primary", mode, children, onPendingChange, actions = defaultActions }: {
  siteId?: string;
  mode: string;
  children: ReactNode;
  onPendingChange?: (pending: boolean) => void;
  actions?: ImageActions;
}) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const pending = useCallback((id: string, active: boolean) => {
    setPendingIds(current => {
      if (current.has(id) === active) return current;
      const next = new Set(current);
      if (active) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  useEffect(() => { onPendingChange?.(pendingIds.size > 0); }, [pendingIds, onPendingChange]);
  const scope = useMemo(() => ({ siteId, enabled: mode === "live", legacyEditing: false, guidance: "Sign in to your business account and open its website editor to upload and save photographs.", actions, pending }), [siteId, mode, actions, pending]);
  return <ImageContext.Provider key={`${siteId}:${mode}`} value={scope}>{children}</ImageContext.Provider>;
}

/** Update the image and its description together, preserving every other document field. */
export function withWebsiteImage(document: WebsiteDocument, next: WebsiteDocument, url: string, alt: string): WebsiteDocument {
  const metadata = { ...document.imageMetadata, ...(url ? { [url]: { alt } } : {}) };
  const { imageMetadata: previousMetadata, ...content } = next;
  void previousMetadata;
  const serialized = JSON.stringify(content);
  return { ...next, imageMetadata: Object.fromEntries(Object.entries(metadata).filter(([src]) => serialized.includes(JSON.stringify(src)))) };
}

type Crop = { ratio: string; x: number; y: number; zoom: number };
const initialCrop: Crop = { ratio: "original", x: 50, y: 50, zoom: 1 };
function drawCrop(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop) {
  const ratio = crop.ratio === "original" ? image.naturalWidth / image.naturalHeight : Number(crop.ratio);
  let width = image.naturalWidth;
  let height = image.naturalHeight;
  if (width / height > ratio) width = height * ratio; else height = width / ratio;
  width /= crop.zoom;
  height /= crop.zoom;
  const scale = Math.min(1, WEBSITE_IMAGE_OUTPUT_DIMENSION / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw Error("Image editing is unavailable in this browser.");
  context.drawImage(image, (image.naturalWidth - width) * crop.x / 100, (image.naturalHeight - height) * crop.y / 100, width, height, 0, 0, canvas.width, canvas.height);
}

/** Hosted URLs remain an internal document detail; customers choose photographs from a device or their library. */
export function ImageUploadField({ label, value, alt = "", onChange, square = false, descriptionLabel = "Image description (alternative text)" }: {
  label: string;
  value: string;
  alt?: string;
  onChange: (url: string, alt: string) => void;
  square?: boolean;
  descriptionLabel?: string;
}) {
  const scope = useContext(ImageContext);
  const { pending } = scope;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; }, [onChange]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const objectUrl = useRef<string | null>(null);
  const selection = useRef(0);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>({ ...initialCrop, ratio: square ? "1" : "original" });
  const [draftDescription, setDescription] = useState<string | null>(null);
  const description = draftDescription ?? alt;
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [library, setLibrary] = useState<WebsiteImage[] | null>(null);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  useEffect(() => {
    pending(id, Boolean(image) || reading || busy);
    return () => pending(id, false);
  }, [id, pending, image, reading, busy]);
  useEffect(() => () => { selection.current++; if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);
  useEffect(() => {
    if (!image || !canvas.current) return;
    const frame = requestAnimationFrame(() => {
      if (!canvas.current) return;
      try { drawCrop(canvas.current, image, crop); } catch (e) { setError(e instanceof Error ? e.message : "Unable to preview this image."); }
    });
    return () => cancelAnimationFrame(frame);
  }, [image, crop]);

  function cancel() {
    selection.current++;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setImage(null);
    setReading(false);
    setDescription(null);
    setError("");
  }
  async function choose(file?: File) {
    if (!file || !scope.enabled || busy) return;
    setError("");
    if (!/^(image\/(jpeg|png|webp))$/.test(file.type)) {
      setError("Choose a JPG, PNG or WebP image. Export HEIC photos as JPG first.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) { setError("Choose an image under 20MB."); return; }
    const current = ++selection.current;
    setReading(true);
    const url = URL.createObjectURL(file);
    const next = new window.Image();
    next.onload = () => {
      if (current !== selection.current) { URL.revokeObjectURL(url); return; }
      setReading(false);
      if (!next.naturalWidth || !next.naturalHeight || next.naturalWidth * next.naturalHeight > 80_000_000) {
        URL.revokeObjectURL(url);
        setError("Choose a photograph smaller than 80 megapixels.");
        return;
      }
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = url;
      setImage(next);
      setCrop({ ...initialCrop, ratio: square ? "1" : "original" });
      setShowLibrary(false);
    };
    next.onerror = () => {
      URL.revokeObjectURL(url);
      if (current === selection.current) { setReading(false); setError("This image could not be read. Try a JPG, PNG or WebP photograph."); }
    };
    next.src = url;
  }
  async function upload() {
    if (!scope.enabled || !image || !canvas.current || busy) return;
    const current = selection.current;
    setBusy(true);
    setError("");
    try {
      drawCrop(canvas.current, image, crop);
      let blob: Blob | null = null;
      for (const quality of [0.88, 0.78, 0.68]) {
        blob = await new Promise<Blob | null>(resolve => canvas.current!.toBlob(resolve, "image/webp", quality));
        if (blob && blob.size <= MAX_WEBSITE_IMAGE_BYTES) break;
      }
      if (!blob || blob.size > MAX_WEBSITE_IMAGE_BYTES) throw Error("This photograph is still too large. Crop it more or choose a smaller image.");
      const form = new FormData();
      form.set("file", new File([blob], "website-image.webp", { type: blob.type }));
      form.set("siteId", scope.siteId);
      form.set("alt", description.trim());
      const result = await scope.actions.upload(form);
      if (!result.ok) throw Error(result.error);
      if (current !== selection.current) return;
      change.current(result.data.url, description.trim());
      setLibrary(current => current ? [result.data, ...current] : null);
      cancel();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to upload this photograph. Please try again."); }
    finally { setBusy(false); }
  }
  async function openLibrary() {
    if (!scope.enabled) return;
    setShowLibrary(current => !current);
    if (library || loadingLibrary) return;
    setLoadingLibrary(true);
    setError("");
    try {
      const result = await scope.actions.list(scope.siteId);
      if (!result.ok) throw Error(result.error);
      setLibrary(result.data);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load your photographs."); }
    finally { setLoadingLibrary(false); }
  }
  const locked = busy || reading;
  return <fieldset className="min-w-0 space-y-3 rounded-xl border border-border bg-paper p-3" aria-describedby={`${id}-help`} aria-busy={locked}>
    <legend className="px-1 text-sm font-medium">{label}</legend>
    <div className={`rounded-lg border-2 border-dashed p-2 ${dragging ? "border-primary bg-surface" : "border-border"}`}
      onDragOver={event => { event.preventDefault(); if (scope.enabled && !locked) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files[0]); }}>
      {image ? <canvas ref={canvas} role="img" aria-label={`Preview of ${label}`} className="mx-auto max-h-64 max-w-full rounded-lg" /> :
        <button type="button" disabled={!scope.enabled || locked} onClick={() => input.current?.click()}
          aria-label={value ? `Replace ${label}` : `Upload ${label}`} className="flex min-h-28 w-full items-center justify-center overflow-hidden rounded-lg bg-surface disabled:cursor-default">
          {value ? <img src={value} alt={description || label} className={`${square ? "max-h-40 object-contain" : "max-h-48 object-contain"} max-w-full`} /> : <ImagePlus className="size-9 text-ink-muted" aria-hidden="true" />}
        </button>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!scope.enabled || locked}
        aria-label={`Choose ${label}`} onChange={event => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={!scope.enabled || locked} onClick={() => input.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm disabled:opacity-50">
          {locked ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />} {value || image ? "Replace image" : "Upload Image"}
        </button>
        {scope.enabled && <button type="button" onClick={() => void openLibrary()} disabled={locked || Boolean(image)} className="min-h-11 rounded-lg border border-border px-3 text-sm disabled:opacity-50">Choose uploaded image</button>}
        {value && !image && <button type="button" disabled={locked} onClick={() => onChange("", "")} className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-danger"><X className="size-4" aria-hidden="true" /> Remove</button>}
      </div>
    </div>
    <p id={`${id}-help`} className="text-xs text-ink-muted">{scope.enabled ? "JPG, PNG or WebP, up to 20MB. Photos are resized before upload. You can also drag a photo here. Save your website to publish the change." : scope.guidance}</p>
    {/* Existing managed/support draft forms have their own save authorization.
        Preserve their URL editing without granting customer-tenant upload rights. */}
    {scope.legacyEditing && <label className="block text-sm">Managed image address
      <input type="url" value={value} maxLength={2000} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface p-2"
        onChange={event => onChange(event.target.value, alt)} />
    </label>}
    {(value || image) && <label className="block text-sm">{descriptionLabel}
      <input value={description} maxLength={200} disabled={busy} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface p-2"
        onChange={event => setDescription(event.target.value)} onBlur={() => { if (!image && description !== alt) { onChange(value, description.trim()); setDescription(null); } }} />
    </label>}
    {image && <div className="space-y-3 rounded-lg bg-surface p-3">
      <label className="block text-sm">Crop shape
        <select aria-label="Crop shape" value={crop.ratio} disabled={busy} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-paper p-2" onChange={event => setCrop(current => ({ ...current, ratio: event.target.value }))}>
          <option value="original">Original proportions</option><option value="1">Square</option><option value={String(16 / 9)}>Wide banner</option><option value={String(4 / 3)}>Landscape</option><option value={String(3 / 4)}>Portrait</option>
        </select>
      </label>
      {([ ["x", "Horizontal position", 0, 100, 1], ["y", "Vertical position", 0, 100, 1], ["zoom", "Zoom", 1, 3, 0.05] ] as const).map(([key, title, min, max, step]) => <label key={key} className="block text-sm">{title}<input type="range" aria-label={title} className="mt-2 block min-h-8 w-full" min={min} max={max} step={step} value={crop[key]} disabled={busy} onChange={event => setCrop(current => ({ ...current, [key]: Number(event.target.value) }))} /></label>)}
      <div className="flex flex-wrap gap-3"><button type="button" onClick={() => void upload()} disabled={busy || !scope.enabled} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Uploading…" : "Use image"}</button><button type="button" onClick={cancel} disabled={busy} className="min-h-11 px-3 text-sm underline">Cancel</button></div>
      <p className="text-xs text-ink-muted">Review the crop, then choose Use image. Your website changes when you save it.</p>
    </div>}
    {showLibrary && <div className="space-y-2" aria-label="Your uploaded images">
      {loadingLibrary ? <p role="status" className="text-sm">Loading photographs…</p> : library?.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{library.map(asset => <button key={asset.id} type="button" aria-label={`Use ${asset.alt || "uploaded photograph"}`} className="min-w-0 rounded-lg border border-border p-2 text-left" onClick={() => { onChange(asset.url, asset.alt); setShowLibrary(false); }}><img src={asset.url} alt={asset.alt || "Uploaded photograph"} className="h-24 w-full rounded object-cover" /><span className="mt-1 block truncate text-xs">{asset.alt || "Use photograph"}</span></button>)}</div> : <p className="text-sm text-ink-muted">No uploaded photographs for this website yet.</p>}
    </div>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
  </fieldset>;
}
