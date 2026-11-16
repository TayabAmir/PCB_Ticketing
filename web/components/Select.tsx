"use client";
import { ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

export interface Option { value: string; label: string; hint?: string; icon?: ReactNode }

/**
 * Searchable dropdown (combobox). Type to narrow the list, arrow keys to move, Enter to pick, Esc to close.
 * Short lists (5 or fewer) skip the search box and behave like a normal menu.
 */
export default function Select({ options, value, onChange, placeholder = "Select…", ariaLabel, disabled, searchable, width, className = "" }: {
  options: Option[]; value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel: string;
  disabled?: boolean; searchable?: boolean; width?: number | string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const canSearch = searchable ?? options.length > 5;
  const selected = options.find((o) => o.value === value);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(s)) : options;
  }, [q, options]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const openWith = (text = "") => { setQ(text); setActive(text ? 0 : Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active, open]);

  const pick = (o: Option) => { onChange(o.value); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    const typed = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); openWith(); }
      else if (typed && canSearch) { e.preventDefault(); openWith(e.key); }
      return;
    }
    if (typed && canSearch && e.target !== input.current) { e.preventDefault(); setQ((x) => x + e.key); setActive(0); input.current?.focus(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[active]) pick(shown[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "Tab") setOpen(false);
  };

  const mark = (text: string) => {
    const s = q.trim(); const i = s ? text.toLowerCase().indexOf(s.toLowerCase()) : -1;
    return i < 0 ? text : <>{text.slice(0, i)}<mark>{text.slice(i, i + s.length)}</mark>{text.slice(i + s.length)}</>;
  };

  return (
    <div ref={root} className={`sel ${open ? "open" : ""} ${className}`} style={{ width }} onKeyDown={onKey}>
      <button type="button" className="sel-btn" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-label={`${ariaLabel}: ${selected?.label ?? placeholder}`} disabled={disabled} onClick={() => (open ? setOpen(false) : openWith())}>
        {selected?.icon}
        <span className={`sel-val ${selected ? "" : "ph"}`}>{selected?.label ?? placeholder}</span>
        <svg className="sel-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="sel-pop">
          {canSearch && (
            <div className="sel-search">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input ref={input} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Type to search" aria-label={`Search ${ariaLabel.toLowerCase()}`}
                role="combobox" aria-expanded aria-controls={`${id}-list`} aria-activedescendant={shown[active] ? `${id}-${active}` : undefined} autoComplete="off" />
            </div>)}
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={ariaLabel} className="sel-list">
            {shown.length === 0 && <li className="sel-empty">No match for “{q}”</li>}
            {shown.map((o, i) => (
              <li key={o.value || "_all"} id={`${id}-${i}`} data-i={i} role="option" aria-selected={o.value === value}
                className={`sel-opt ${i === active ? "act" : ""} ${o.value === value ? "on" : ""}`}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
                {o.icon}<span className="sel-lbl">{mark(o.label)}</span>{o.hint && <span className="sel-hint">{o.hint}</span>}
                {o.value === value && <svg className="sel-tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>}
              </li>))}
          </ul>
        </div>)}
    </div>
  );
}
