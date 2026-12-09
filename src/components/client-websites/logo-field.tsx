"use client";
import { useId, useRef, useState } from "react";
import { ImageIcon, LoaderCircle, Upload, X } from "lucide-react";
import { uploadClientLogoAction } from "@/lib/actions/client-logo-actions";
import { CLIENT_LOGO_MAX_INPUT, CLIENT_LOGO_TYPES } from "@/lib/client-websites/logo-policy";

export function ClientLogoField({value,businessName,onChange,onUploadingChange,disabled=false}: {
  value:string; businessName:string; onChange:(url:string)=>void;
  onUploadingChange:(uploading:boolean)=>void; disabled?:boolean;
}) {
  const input = useRef<HTMLInputElement>(null), help = useId();
  const [uploading,setUploading] = useState(false), [error,setError] = useState("");
  async function choose(file: File | undefined) {
    if (!file || uploading || disabled) return;
    setError("");
    if (!(CLIENT_LOGO_TYPES as readonly string[]).includes(file.type) || file.size < 12 || file.size > CLIENT_LOGO_MAX_INPUT) {
      setError("Choose a PNG, JPEG or WebP logo up to 3 MB."); return;
    }
    setUploading(true); onUploadingChange(true);
    try {
      const data = new FormData(); data.set("file",file);
      const result = await uploadClientLogoAction(data);
      if (result.ok) onChange(result.url);
      else setError(result.error);
    } catch { setError("Logo upload could not be completed. Please try again."); }
    finally { setUploading(false); onUploadingChange(false); }
  }
  return <div className="min-w-0 space-y-3 sm:col-span-2">
    <p className="text-sm font-medium">Business logo (optional)</p>
    <div className="flex min-w-0 flex-wrap items-center gap-4">
      <div className="flex h-20 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-2">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- public uploaded or existing logo; preserve its aspect ratio.
          <img src={value} alt={`${businessName || "Client"} logo`} className="max-h-full max-w-full object-contain" referrerPolicy="no-referrer"/>
        ) : <ImageIcon className="size-7 text-slate-400" aria-hidden="true"/>}
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled || uploading} aria-describedby={help} onClick={()=>input.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-paper px-3 py-2 text-sm font-semibold disabled:opacity-50">
            {uploading ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true"/> : <Upload size={16} aria-hidden="true"/>}
            {uploading ? "Uploading logo…" : value ? "Replace logo" : "Upload logo"}
          </button>
          {value && <button type="button" disabled={disabled || uploading} onClick={()=>{setError("");onChange("");}} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"><X size={16} aria-hidden="true"/>Remove logo</button>}
        </div>
        <p id={help} className="max-w-md text-xs leading-5 text-ink-muted">PNG, JPEG or WebP, up to 3 MB. The whole logo and transparency are preserved. Upload a logo you have permission to use.</p>
      </div>
      <input ref={input} type="file" aria-label="Choose logo file" accept={CLIENT_LOGO_TYPES.join(",")} disabled={disabled || uploading} className="hidden" onChange={event=>{void choose(event.target.files?.[0]);event.target.value="";}}/>
    </div>
    {uploading && <p role="status" className="text-xs text-info">Uploading logo. Wait for it to finish before saving the website.</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <details><summary className="cursor-pointer text-xs font-medium text-primary-strong">Use an existing logo URL</summary><label className="mt-3 block text-sm">Logo image URL (optional)<input type="url" maxLength={2000} value={value} disabled={disabled || uploading} onChange={event=>{setError("");onChange(event.target.value);}} placeholder="https://yourbusiness.com/logo.png" className="mt-2 block w-full rounded-lg border border-border bg-paper px-3 py-3 text-sm text-ink disabled:opacity-50"/></label></details>
  </div>;
}
