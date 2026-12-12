'use client';
// Translates the interface into the chosen language on every screen, instantly and offline.
// lib/ui-strings.json maps each English UI string (and "{0}"-style templates) to Telugu + Hindi.
// Only interface text is touched: user content (chat messages, typed input, names) is left alone,
// and switching back to English restores the original text exactly.
import { useEffect } from 'react';
import { useStore } from '@/lib/store';

type Dict = Record<string, [string, string]>;
const SKIP = 'script,style,textarea,input,select,code,[contenteditable],[data-no-tx],.k-bubble,.k-heard,.k-mic-live-text';
const ATTRS = ['placeholder', 'aria-label', 'title'] as const;

function compile(dict: Dict, idx: number) {
  const exact = new Map<string, string>();
  const tpls: { re: RegExp; out: string }[] = [];
  for (const [en, v] of Object.entries(dict)) {
    const k = en.trim(), tr = v[idx]?.trim();
    if (!k || !tr) continue;
    if (/\{\d\}/.test(k)) {
      const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\d)\\?\}/g, '(?<p$1>.+?)') + '$', 's');
      tpls.push({ re, out: tr });
    } else exact.set(k, tr);
  }
  tpls.sort((a, b) => b.re.source.length - a.re.source.length); // most specific first
  return (text: string): string | null => {
    const core = text.trim();
    if (!core || !/[A-Za-z]{2}/.test(core)) return null;
    const lead = text.slice(0, text.indexOf(core)), trail = text.slice(text.indexOf(core) + core.length);
    const hit = exact.get(core);
    if (hit) return lead + hit + trail;
    for (const t of tpls) {
      const m = t.re.exec(core);
      if (m?.groups) return lead + t.out.replace(/\{(\d)\}/g, (_, n) => exact.get(m.groups![`p${n}`]?.trim() ?? '') ?? m.groups![`p${n}`] ?? '') + trail;
    }
    // Composed labels: "Cooking · Cleaning", "Mon, Wed, Fri", "₹4,000 – ₹5,000 /month", "Mon, 2 Nov, 2026".
    // Translate each known piece; names, numbers and amounts stay as they are. Never word-by-word inside sentences.
    const parts = core.split(/(\s*·\s*|\s+[–-]\s+|,\s*|\s*\+\s*)/);
    let changed = false;
    const piece = (p: string): string => {
      const k = p.trim();
      if (!k) return p;
      const hit = exact.get(k);
      if (hit) { changed = true; return p.replace(k, hit); }
      const unit = /^(.*?)\s*(\/(?:month|day|hour|visit))$/.exec(k);                 // "₹5,000 /month"
      if (unit && exact.get(unit[2])) { changed = true; return p.replace(k, (unit[1] ? piece(unit[1]) + ' ' : '') + exact.get(unit[2])); }
      const date = /^(\d{1,2}) ([A-Z][a-z]{2})(?: \d{4})?$|^([A-Z][a-z]{2}) (\d{1,2}|\d{4})$/.exec(k); // "2 Nov", "2 Nov 2026", "Nov 2026"
      if (date) { const mon = date[2] ?? date[3], tm = exact.get(mon); if (tm) { changed = true; return p.replace(mon, tm); } }
      const count = /^(\d+) ([a-z][a-z ]+?)s?$/.exec(k);                                   // "1 review", "3 days"
      if (count) { const w = exact.get(count[2]) ?? exact.get(count[2] + 's'); if (w) { changed = true; return p.replace(k, `${count[1]} ${w}`); } }
      return p;
    };
    if (parts.length > 1 || /\/(month|day|hour|visit)$/.test(core) || /^\d/.test(core)) {
      const out = parts.map((p, i) => (i % 2 ? p : piece(p))).join('');
      if (changed) return lead + out + trail;
    }
    return null;
  };
}

// Original English per node/attribute, and the translation we last wrote (so React updates are noticed).
const orig = new WeakMap<Node, string>(), wrote = new WeakMap<Node, string>();
const origAttr = new WeakMap<Element, Record<string, string>>(), wroteAttr = new WeakMap<Element, Record<string, string>>();

export function AutoTranslate() {
  const { lang } = useStore();
  useEffect(() => {
    let cancelled = false, obs: MutationObserver | null = null, raf = 0;
    const restoreAll = () => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const o = orig.get(n); if (o !== undefined && n.nodeValue === wrote.get(n)) n.nodeValue = o; orig.delete(n); wrote.delete(n); }
      document.querySelectorAll('[placeholder],[aria-label],[title]').forEach((el) => {
        const o = origAttr.get(el), wr = wroteAttr.get(el);
        if (o && wr) for (const a of ATTRS) if (o[a] !== undefined && el.getAttribute(a) === wr[a]) el.setAttribute(a, o[a]);
        origAttr.delete(el); wroteAttr.delete(el);
      });
    };
    restoreAll(); // always start from the English originals (also for Telugu → Hindi switches)
    if (lang === 'en') return;
    import('@/lib/ui-strings.json').then((mod) => {
      if (cancelled) return;
      const tr = compile((mod.default ?? mod) as unknown as Dict, lang === 'te' ? 0 : 1);
      const doText = (n: Node) => {
        const v = n.nodeValue ?? '';
        if (v === wrote.get(n)) return;              // our own translation
        const p = n.parentElement;
        if (!p || p.closest(SKIP)) return;
        const out = tr(v);
        if (out && out !== v) { orig.set(n, v); wrote.set(n, out); n.nodeValue = out; }
      };
      const doEl = (el: Element) => {
        if (el.closest('script,style,[data-no-tx]')) return;
        for (const a of ATTRS) {
          const v = el.getAttribute(a);
          if (!v || v === wroteAttr.get(el)?.[a]) continue;
          const out = tr(v);
          if (out && out !== v) {
            origAttr.set(el, { ...origAttr.get(el), [a]: v });
            wroteAttr.set(el, { ...wroteAttr.get(el), [a]: out });
            el.setAttribute(a, out);
          }
        }
      };
      const sweep = (root: Node) => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) doText(n);
        if (root instanceof Element) { doEl(root); root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(doEl); }
      };
      const pending = new Set<Node>();
      const flush = () => {
        raf = 0; obs?.disconnect();
        pending.forEach((n) => (n.nodeType === Node.TEXT_NODE ? doText(n) : n.isConnected && sweep(n)));
        pending.clear();
        obs?.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
      };
      obs = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'characterData') pending.add(m.target);
          else if (m.type === 'attributes') pending.add(m.target);
          else m.addedNodes.forEach((n) => pending.add(n));
        }
        if (!raf) raf = requestAnimationFrame(flush);
      });
      sweep(document.body);
      obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    });
    return () => { cancelled = true; obs?.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [lang]);
  return null;
}
