"use client";
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Check,
  ExternalLink,
  Headset,
  LoaderCircle,
  Send,
  X,
} from "lucide-react";
import { usePathname } from "next/navigation";
import {
  TEMPLATE_CHAT_GREETING,
  TEMPLATE_CHAT_QUESTIONS,
  templateHelpReply,
  type TemplateHelpContext,
  type TemplateHelpLink,
} from "@/lib/template-help";
import { useReplyDelivery } from "./use-reply-delivery";
import { TemplateSupportRequest } from "./TemplateSupportRequest";
import styles from "./TemplateHelpChat.module.css";

type Message = {
  id: string;
  from: "bot" | "user";
  text: string;
  links?: TemplateHelpLink[];
  topic?: string;
};
export default function TemplateHelpChat({
  site = "main",
}: {
  site?: "main" | "business";
}) {
  const path = usePathname();
  return <Chat key={path} pathname={path} site={site} />;
}
function Chat({
  pathname,
  site,
}: {
  pathname: string;
  site: "main" | "business";
}) {
  const [open, setOpen] = useState(false),
    [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    { id: "greeting", from: "bot", text: TEMPLATE_CHAT_GREETING },
  ]);
  const [context, setContext] = useState<TemplateHelpContext | null>(null);
  const [checking, setChecking] = useState(false),
    [human, setHuman] = useState(false),
    [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const delivery = useReplyDelivery(open);
  const busy = checking || delivery.isTyping;
  const running = useRef(false),
    alive = useRef(true),
    panel = useRef<HTMLDivElement>(null),
    inputRef = useRef<HTMLInputElement>(null),
    launcher = useRef<HTMLButtonElement>(null),
    tail = useRef<HTMLDivElement>(null);
  const followTail = useRef(true),
    chat = useRef<HTMLDivElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    import("@/lib/template-help-catalogue")
      .then((module) => {
        if (!cancelled) setContext(module.templateHelpContext(pathname));
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Template details could not load. You can still ask for help or contact the team.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [open, pathname]);
  useEffect(() => {
    if (open && followTail.current)
      tail.current?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [open, messages, delivery.reply?.text, checking, human]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    function keyboard(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        launcher.current?.focus();
      }
      if (event.key !== "Tab") return;
      const elements = Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          "a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled])",
        ) || [],
      ).filter((node) => node.getClientRects().length);
      const first = elements[0],
        last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [open]);
  async function send(value = input) {
    const text = value.trim().slice(0, 1500);
    if (!text || running.current || busy) return;
    running.current = true;
    setChecking(true);
    setInput("");
    setError("");
    followTail.current = true;
    const previous = messages
      .filter((message) => message.from === "bot")
      .at(-1);
    const lastQuestion = messages
      .filter((message) => message.from === "user")
      .at(-1)?.text;
    setMessages((current) =>
      [
        ...current,
        { id: crypto.randomUUID(), from: "user" as const, text },
      ].slice(-80),
    );
    try {
      const catalogue = await import("@/lib/template-help-catalogue");
      const next = catalogue.templateHelpContext(pathname);
      const answer = templateHelpReply(text, {
        ...next,
        topic: previous?.topic,
        previousQuestion: lastQuestion,
      });
      if (!alive.current) return;
      setContext(next);
      const message: Message = {
        id: crypto.randomUUID(),
        from: "bot",
        text: answer.reply,
        links: answer.links,
        topic: answer.topic,
      };
      setMessages((current) => [...current, message].slice(-80));
      delivery.deliver({ id: message.id, body: message.text });
      if (answer.handoff) {
        setHuman(true);
        setQuestion(text);
      }
    } catch {
      if (alive.current) {
        setError(
          "I couldn’t load the guide. Please try again or request a person below.",
        );
        setHuman(true);
        setQuestion(text);
      }
    } finally {
      running.current = false;
      if (alive.current) setChecking(false);
    }
  }
  const state = checking
    ? "Checking the template guides"
    : delivery.isTyping
      ? "Typing reply"
      : human
        ? "Human help available"
        : "Ready";
  const completed = !busy;
  const mainOrigin = site === "main" ? "" : "https://jktl.com.ng";
  const footer = (
    <nav className={styles.support} aria-label="Support options">
      <a
        href="https://jktl.com.ng/resources/help-centre"
        target="_blank"
        rel="noopener noreferrer"
      >
        Read full guides
      </a>
      <button
        type="button"
        onClick={() => {
          delivery.finish();
          setHuman(true);
          setQuestion(
            messages.filter((m) => m.from === "user").at(-1)?.text ||
              "I need help with a free template.",
          );
        }}
      >
        Request a person
      </button>
      <a
        href={`https://wa.me/2347036580994?text=${encodeURIComponent("Hello JKTL, I need help with a website template. " + "https://jktl.com.ng" + pathname)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        WhatsApp the team
      </a>
    </nav>
  );
  return (
    <div className={styles.widget} data-template-help>
      <button
        ref={launcher}
        className={styles.launcher}
        type="button"
        aria-label={open ? "Close chat" : "Chat with President"}
        aria-expanded={open}
        aria-controls="template-help-panel"
        onClick={() => setOpen((current) => !current)}
      >
        {open ? (
          <X size={24} aria-hidden="true" />
        ) : (
          <>
            <Bot size={23} aria-hidden="true" />
            <span>Template help</span>
          </>
        )}
      </button>
      {open && (
        <section
          ref={panel}
          id="template-help-panel"
          role="dialog"
          aria-label="Free template help"
          className={styles.panel}
        >
          <header className={styles.header}>
            <Bot size={26} aria-hidden="true" />
            <div>
              <strong>President</strong>
              <span>JKTL template guide</span>
            </div>
            <button
              type="button"
              aria-label="Close template help"
              onClick={() => {
                setOpen(false);
                launcher.current?.focus();
              }}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div className={styles.state} role="status" aria-live="polite">
            {busy ? (
              <LoaderCircle
                size={14}
                className={styles.spin}
                aria-hidden="true"
              />
            ) : human ? (
              <Headset size={14} aria-hidden="true" />
            ) : (
              <Check size={14} aria-hidden="true" />
            )}
            {state}
            {delivery.isTyping && (
              <button type="button" onClick={delivery.finish}>
                Show full reply
              </button>
            )}
          </div>
          {context?.template && (
            <div className={styles.context} aria-label="Current template">
              <strong>{context.template.name}</strong>
              <span>
                {context.template.category} ·{" "}
                {context.template.pageType === "landing"
                  ? "Landing page"
                  : "Multi-page website"}
              </span>
            </div>
          )}
          <div
            ref={chat}
            className={styles.messages}
            data-chat-messages
            onScroll={() => {
              const node = chat.current;
              if (node)
                followTail.current =
                  node.scrollHeight - node.scrollTop - node.clientHeight < 80;
            }}
          >
            {messages.map((message) => {
              const typingThis =
                message.id === delivery.reply?.id && !delivery.reply.complete;
              return (
                <article
                  key={message.id}
                  className={message.from === "user" ? styles.user : styles.bot}
                  aria-label={
                    message.from === "user" ? "Your message" : "Guide reply"
                  }
                >
                  <p>{typingThis ? delivery.reply!.text : message.text}</p>
                  {!typingThis && message.links?.length ? (
                    <nav aria-label="Helpful links">
                      {message.links.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {link.label}
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ))}
                    </nav>
                  ) : null}
                </article>
              );
            })}
            {checking && (
              <p className={styles.checking}>
                Checking the published template guides…
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {human && completed && (
              <TemplateSupportRequest
                pathname={pathname}
                question={question}
                messages={messages.map(({ from, text }) => ({ from, text }))}
                endpoint={mainOrigin + "/api/contact"}
              />
            )}
            <span ref={tail} />
          </div>
          {!human && (
            <div className={styles.quick} aria-label="Suggested questions">
              {(messages.length < 3
                ? TEMPLATE_CHAT_QUESTIONS
                : [
                    "What pages are included?",
                    "How do I publish my free website?",
                    "Talk to a human",
                  ]
              ).map((text) => (
                <button
                  disabled={busy}
                  type="button"
                  key={text}
                  onClick={() => void send(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          <form
            className={styles.composer}
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <input
              ref={inputRef}
              aria-label="Ask about free templates"
              placeholder="Ask about this template…"
              maxLength={1500}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={busy || !input.trim()}
            >
              <Send size={18} aria-hidden="true" />
            </button>
          </form>
          {footer}
        </section>
      )}
    </div>
  );
}
