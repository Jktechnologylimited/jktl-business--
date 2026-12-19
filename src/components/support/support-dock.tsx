"use client";
import { useProductCapabilities } from "@/components/features/product-capabilities";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { OPEN_SUPPORT_ASSISTANT } from "./support-navigation";
import { useBusinessStore } from "@/lib/store";
import {
  reviewHomeAction,
  reviewPromptAction,
} from "@/lib/actions/review-actions";
type Assistant = typeof import("./ask-ai-chat").default;
export function SupportDock() {
  const { aiAssistant } = useProductCapabilities();
  const mode = useBusinessStore((s) => s.mode);
  const [invite, setInvite] = useState(false);
  const [open, setOpen] = useState(false);
  const [Chat, setChat] = useState<Assistant | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const loadingRef = useRef(false);
  const activeRef = useRef(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const close = useCallback(() => { setOpen(false); (returnFocus.current?.isConnected ? returnFocus.current : trigger.current)?.focus(); }, []);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [open, close]);
  const loadChat = useCallback(async () => {
    if (!aiAssistant || Chat || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true); setLoadError(false);
    try {
      const assistantModule = await import("./ask-ai-chat");
      if (activeRef.current) setChat(() => assistantModule.default);
    } catch {
      if (activeRef.current) setLoadError(true);
    } finally {
      loadingRef.current = false;
      if (activeRef.current) setLoading(false);
    }
  }, [Chat, aiAssistant]);
  useEffect(() => {
    if (!aiAssistant) return;
    const show = (event: Event) => {
      const origin = (event as CustomEvent<{ returnFocus?: HTMLElement }>).detail?.returnFocus;
      returnFocus.current = origin instanceof HTMLElement ? origin : trigger.current;
      setOpen(true);
      void loadChat();
    };
    window.addEventListener(OPEN_SUPPORT_ASSISTANT, show);
    return () => window.removeEventListener(OPEN_SUPPORT_ASSISTANT, show);
  }, [loadChat, aiAssistant]);
  useEffect(() => {
    if (mode !== "live") return;
    let active = true;
    void reviewHomeAction()
      .then((r) => {
        if (active && r.eligible) {
          setInvite(true);
          void reviewPromptAction().catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode]);
  return (
    <aside className="fixed right-4 z-30 flex max-w-[calc(100vw-32px)] flex-col items-end gap-3 print:hidden" style={{bottom:"calc(5rem + env(safe-area-inset-bottom))"}}>
      {invite && !open && (
        <div className="w-72 max-w-full rounded-2xl border border-border-strong bg-paper p-4 shadow-lg">
          <h2 className="text-sm font-semibold">
            How is JKTL working for you?
          </h2>
          <p className="my-2 text-xs leading-6 text-ink-muted">
            Your website or domain journey can help us improve. Honest feedback
            is welcome.
          </p>
          <div className="flex gap-4 text-xs">
            <Link
              onClick={() => setInvite(false)}
              className="text-primary underline"
              href="/business/help#feedback"
            >
              Share feedback
            </Link>
            <button
              onClick={() => {
                setInvite(false);
                void reviewPromptAction(true).catch(() => {});
              }}
            >
              Later
            </button>
          </div>
        </div>
      )}
      {aiAssistant && Chat && <Chat open={open} mode={mode} onClose={close} />}
      {aiAssistant && open && loading && <p role="status" className="rounded-xl border border-border bg-paper p-4 text-sm">Opening JKTL AI…</p>}
      {aiAssistant && open && loadError && <div role="alert" className="w-80 max-w-full rounded-xl border border-border bg-paper p-4 text-sm text-ink"><p>JKTL AI couldn’t load. Check your connection or use the existing help options.</p><div className="mt-3 flex flex-wrap gap-3 text-xs"><button type="button" onClick={()=>void loadChat()} className="text-blue-600 underline">Retry loading chat</button><Link href="/help" className="text-blue-600 underline">Knowledge base</Link><Link href="/business/help" className="text-blue-600 underline">Help &amp; support</Link><a href="https://wa.me/2347036580994" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">WhatsApp</a></div></div>}
      {aiAssistant ? <button ref={trigger} type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => { if (open) close(); else { returnFocus.current = trigger.current; setOpen(true); void loadChat(); } }} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-[#060e2a] px-5 py-3 text-sm font-semibold text-white shadow-lg">Ask AI</button> : <Link href="/business/help" className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-strong bg-[#060e2a] px-5 py-3 text-sm font-semibold text-white shadow-lg">Help &amp; support</Link>}
    </aside>
  );
}
