"use client";

import { useEffect, useRef, useState } from "react";
import { ShopChatbot } from "@/components/shop-chatbot";
import styles from "./shop-chatbot.module.css";

export function StoreChatWidget() {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); trigger.current?.focus(); }
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    function keys(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
      if (event.key !== "Tab") return;
      const controls = [...(panel.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]') ?? [])].filter(element => element.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", keys);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", keys); };
  }, [open]);
  return <>
    <button ref={trigger} className={styles.launcher} type="button" onClick={() => { setStarted(true); setOpen(true); }} aria-haspopup="dialog" aria-expanded={open} aria-controls="store-chat-dialog"><span aria-hidden="true">✦</span> Asistente de compras</button>
    {started ? <div className={styles.widgetLayer} hidden={!open}>
      <button className={styles.widgetBackdrop} type="button" tabIndex={-1} aria-label="Cerrar asistente de compras" onClick={close} />
      <div ref={panel} id="store-chat-dialog" className={styles.widgetPanel} role="dialog" aria-modal="true" aria-label="Asistente de compras de Suples Shop" tabIndex={-1}><ShopChatbot publicView onClose={close} /></div>
    </div> : null}
  </>;
}
