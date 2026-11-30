import { parseQuickCapture } from '@recallstack/shared';
import { Command } from 'cmdk';
import { CornerDownLeft, FilePlus2, Search, Terminal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRecall } from '../context/RecallContext.js';
import { gsap, useGSAP } from '../lib/motion.js';

/**
 * Unified 3-second Quick Capture modal:
 * - Desktop: Ctrl+K / Cmd+K Command Palette (cmdk)
 * - Mobile / Android: Thumbs-friendly Bottom Sheet triggered by Floating Action Button
 */
export function CommandPalette() {
  const { captureOpen, setCaptureOpen, captureQuickHint, navigate } = useRecall();
  const [input, setInput] = useState('> hint ');
  const [saving, setSaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    const clean = input.trim();
    if (!clean || clean === '> hint' || clean === '>') return null;
    return parseQuickCapture(clean);
  }, [input]);

  useGSAP(
    () => {
      if (!captureOpen || !panelRef.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.14, ease: 'power2.out' },
      );
    },
    { dependencies: [captureOpen] },
  );

  useEffect(() => {
    if (!captureOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [captureOpen]);

  if (!captureOpen) return null;

  const handleSave = async () => {
    const clean = input.trim();
    if (!clean || clean === '> hint' || saving) return;
    setSaving(true);
    try {
      await captureQuickHint(clean);
      setInput('> hint ');
      setCaptureOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-start sm:pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick capture command palette"
      onClick={() => setCaptureOpen(false)}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-t-xl border border-hairline bg-surface pb-safe sm:rounded-lg"
      >
        <Command
          shouldFilter={false}
          className="flex flex-col"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setCaptureOpen(false);
            }
          }}
        >
          <div className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
            <Terminal className="h-4 w-4 shrink-0 text-accent" />
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSave();
                }
              }}
              placeholder="> hint git: undo commit keep staged -> git reset --soft HEAD~1"
              aria-label="Quick hint input"
              className="w-full bg-transparent font-mono text-sm text-ink placeholder:text-ink-muted focus:outline-hidden"
            />
            <button
              type="button"
              onClick={() => setCaptureOpen(false)}
              aria-label="Close capture palette"
              className="rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Live parse preview */}
          <div className="border-b border-hairline bg-canvas/60 px-4 py-3">
            {preview ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded border border-accent/40 bg-accent/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-accent">
                    {preview.type.toUpperCase()}
                  </span>
                  <span className="font-medium text-ink">{preview.title}</span>
                </div>
                {preview.codeSnippet && (
                  <div className="rounded border border-hairline bg-surface px-2.5 py-1.5 font-mono text-xs text-tech">
                    {preview.codeSnippet}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {preview.tags.length > 0 ? (
                    preview.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-hairline bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-tech"
                      >
                        #{tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-ink-muted">
                      Tip: prefix `tag:` or add `#tag` for auto-tagging
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="font-mono text-xs text-ink-muted">
                Syntax: <span className="text-ink">&gt; hint docker: prune volumes -&gt; docker volume prune -f</span>
              </p>
            )}
          </div>

          <Command.List className="max-h-60 overflow-y-auto p-2 text-sm">
            <Command.Item
              onSelect={() => void handleSave()}
              className="flex cursor-pointer items-center justify-between rounded-md px-3 py-2.5 text-ink aria-selected:bg-elevated"
            >
              <span className="flex items-center gap-2">
                <CornerDownLeft className="h-4 w-4 text-accent" />
                <span>Save Quick Hint instantly</span>
              </span>
              <kbd className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">
                Enter
              </kbd>
            </Command.Item>

            <Command.Item
              onSelect={() => {
                setCaptureOpen(false);
                navigate({ page: 'note', noteId: 'new' });
              }}
              className="flex cursor-pointer items-center justify-between rounded-md px-3 py-2.5 text-ink-secondary aria-selected:bg-elevated aria-selected:text-ink"
            >
              <span className="flex items-center gap-2">
                <FilePlus2 className="h-4 w-4 text-tech" />
                <span>Open Full Deep Note Editor</span>
              </span>
              <span className="font-mono text-[11px] text-ink-muted">Markdown + Code</span>
            </Command.Item>

            <Command.Item
              onSelect={() => {
                setCaptureOpen(false);
                navigate({ page: 'search' });
              }}
              className="flex cursor-pointer items-center justify-between rounded-md px-3 py-2.5 text-ink-secondary aria-selected:bg-elevated aria-selected:text-ink"
            >
              <span className="flex items-center gap-2">
                <Search className="h-4 w-4 text-ink-muted" />
                <span>Jump to Hybrid Search</span>
              </span>
              <span className="font-mono text-[11px] text-ink-muted">FTS + Vector</span>
            </Command.Item>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
