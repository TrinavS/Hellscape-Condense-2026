"use client";

import { useEffect, useRef } from "react";
import type { Driver } from "../lib/types";
import { statusTone } from "../lib/utils";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

export function DriverDetailsDrawer({ driver, onClose }: { driver: Driver; onClose: () => void }) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeHandler.current(); return; }
      if (event.key === "Tab") {
        const focusable = drawerRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) { event.preventDefault(); return; }
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus?.focus(); };
  }, []);

  return <div className="drawer-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="driver-drawer-title" ref={drawerRef}>
      <header className="vehicle-drawer-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-line" />DRIVER DETAILS</span>
          <h2 id="driver-drawer-title">{driver.name}</h2>
          <p>{driver.id} · {driver.contact}</p>
        </div>
        <button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Close driver details"><Icon name="close" /></button>
      </header>
      <div className="vehicle-drawer-content">
        <section className="vehicle-detail-card">
          <div className="vehicle-detail-top">
            <span className="vehicle-cell-icon"><Icon name="users" size={19} /></span>
            <span><strong>{driver.name}</strong><small>{driver.licence}</small></span>
            <Badge tone={statusTone(driver.status)}>{driver.status}</Badge>
          </div>
          <dl>
            <div><dt>Contact</dt><dd>{driver.contact}</dd></div>
            <div><dt>Experience</dt><dd>{driver.experience} years</dd></div>
            <div><dt>Licence</dt><dd>{driver.licence}</dd></div>
            <div><dt>Fatigue</dt><dd><Badge tone={statusTone(driver.fatigue)}>{driver.fatigue}</Badge></dd></div>
            <div><dt>Status</dt><dd><Badge tone={statusTone(driver.status)}>{driver.status}</Badge></dd></div>
          </dl>
        </section>
      </div>
      <footer className="vehicle-drawer-footer"><span>Driver data shown from this workspace.</span><button className="button-secondary" type="button" onClick={onClose}>Done</button></footer>
    </section>
  </div>;
}
