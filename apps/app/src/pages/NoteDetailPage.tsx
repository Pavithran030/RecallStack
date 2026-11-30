import { normalizeTags, type RecallItem } from '@recallstack/shared';
import { ArrowLeft, Edit3, Eye, Link2, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CodeBlock } from '../components/CodeBlock.js';
import { MarkdownView } from '../components/MarkdownView.js';
import { useRecall } from '../context/RecallContext.js';
import { apiClient } from '../lib/api-client.js';

/**
 * Compute tag-overlap related entries locally when offline or before server sync.
 */
function findLocalRelated(target: RecallItem, all: readonly RecallItem[]): RecallItem[] {
  const targetTags = new Set(target.tags);
  return all
    .filter((i) => i.id !== target.id && !i.deletedAt)
    .map((candidate) => {
      const overlap = candidate.tags.filter((t) => targetTags.has(t)).length;
      return { item: candidate, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.item.updatedAt.localeCompare(a.item.updatedAt))
    .slice(0, 5)
    .map((x) => x.item);
}

/**
 * Deep Note Viewer & Split Markdown Editor with Top-5 Auto-Related Items sidebar.
 */
export function NoteDetailPage() {
  const { items, route, user, navigate, createDeepNote, updateItem, deleteItem } = useRecall();
  const isNew = route.noteId === 'new';
  const existing = useMemo(
    () => (isNew ? null : items.find((i) => i.id === route.noteId) ?? null),
    [isNew, items, route.noteId],
  );

  const [editing, setEditing] = useState(isNew);
  const [previewSplit, setPreviewSplit] = useState(false);
  const [type, setType] = useState<'hint' | 'note'>(existing?.type ?? 'note');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [content, setContent] = useState(existing?.content ?? '');
  const [codeSnippet, setCodeSnippet] = useState(existing?.codeSnippet ?? '');
  const [language, setLanguage] = useState(existing?.language ?? 'typescript');
  const [tagsRaw, setTagsRaw] = useState(existing?.tags.join(', ') ?? '');
  const [relatedRemote, setRelatedRemote] = useState<RecallItem[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEditing(isNew);
    setType(existing?.type ?? 'note');
    setTitle(existing?.title ?? '');
    setContent(existing?.content ?? '');
    setCodeSnippet(existing?.codeSnippet ?? '');
    setLanguage(existing?.language ?? 'typescript');
    setTagsRaw(existing?.tags.join(', ') ?? '');
    setRelatedRemote(null);
  }, [existing, isNew]);

  useEffect(() => {
    if (!existing || !user || existing.id.startsWith('local-')) return;
    let active = true;
    void apiClient
      .getRelated(existing.id)
      .then((res) => {
        if (active) setRelatedRemote(res);
      })
      .catch(() => {
        // Local fallback remains active
      });
    return () => {
      active = false;
    };
  }, [existing, user]);

  const relatedItems = useMemo(() => {
    if (relatedRemote && relatedRemote.length > 0) return relatedRemote;
    if (!existing) return [];
    return findLocalRelated(existing, items);
  }, [existing, items, relatedRemote]);

  if (!isNew && !existing) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate({ page: 'vault' })}
          className="inline-flex items-center gap-1.5 text-xs text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Vault
        </button>
        <div className="rounded-md border border-hairline bg-surface p-8 text-center text-sm text-ink-secondary">
          Entry not found.
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim() || saving) return;
    setSaving(true);
    const parsedTags = normalizeTags(tagsRaw.split(/[,\s]+/));
    try {
      if (isNew) {
        const created = await createDeepNote({
          type,
          title: title.trim(),
          content: content.trim(),
          codeSnippet: codeSnippet.trim() || null,
          language: language.trim() || null,
          tags: parsedTags,
        });
        navigate({ page: 'note', noteId: created.id });
      } else if (existing) {
        await updateItem(existing.id, {
          type,
          title: title.trim(),
          content: content.trim(),
          codeSnippet: codeSnippet.trim() || null,
          language: language.trim() || null,
          tags: parsedTags,
        });
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    await deleteItem(existing.id);
    navigate({ page: 'vault' });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate({ page: 'vault' })}
          className="inline-flex min-h-9 items-center gap-1.5 text-xs text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Vault</span>
        </button>

        {!isNew && existing && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-hairline bg-surface px-3 py-1.5 text-xs text-ink hover:bg-elevated"
            >
              {editing ? <Eye className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
              <span>{editing ? 'View Rendered' : 'Edit Entry'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              aria-label="Delete item"
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-forgot/40 bg-forgot/10 px-3 py-1.5 text-xs text-forgot hover:bg-forgot/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Editor or Reader */}
        <div className="lg:col-span-2">
          {editing ? (
            <form
              onSubmit={(e) => void handleSave(e)}
              className="space-y-4 rounded-md border border-hairline bg-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  {(['note', 'hint'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setType(kind)}
                      className={`rounded border px-2.5 py-1 font-mono text-xs uppercase ${
                        type === kind
                          ? 'border-accent bg-accent/15 text-accent'
                          : 'border-hairline bg-canvas text-ink-secondary'
                      }`}
                    >
                      {kind}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewSplit((v) => !v)}
                  className="rounded border border-hairline px-2.5 py-1 text-xs text-ink-secondary hover:text-ink"
                >
                  {previewSplit ? 'Hide Markdown Preview' : 'Split Preview'}
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-secondary" htmlFor="note-title">
                  Title
                </label>
                <input
                  id="note-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. pgvector halfvec(768) memory reduction"
                  className="w-full rounded border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-secondary" htmlFor="note-tags">
                    Tags (comma or space separated)
                  </label>
                  <input
                    id="note-tags"
                    value={tagsRaw}
                    onChange={(e) => setTagsRaw(e.target.value)}
                    placeholder="postgres, neon, pgvector"
                    className="w-full rounded border border-hairline bg-canvas px-3 py-2 font-mono text-xs text-tech placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-secondary" htmlFor="note-lang">
                    Snippet Language
                  </label>
                  <input
                    id="note-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="sql, bash, typescript..."
                    className="w-full rounded border border-hairline bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
                  />
                </div>
              </div>

              <div className={`grid gap-4 ${previewSplit ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-secondary" htmlFor="note-content">
                    Markdown Explanation
                  </label>
                  <textarea
                    id="note-content"
                    required
                    rows={8}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write concise explanation, mental model, gotchas..."
                    className="w-full rounded border border-hairline bg-canvas p-3 font-mono text-xs leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
                  />
                </div>

                {previewSplit && (
                  <div className="rounded border border-hairline bg-canvas p-3">
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      Preview
                    </p>
                    <MarkdownView content={content || '_Nothing to preview yet_'} />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-secondary" htmlFor="note-code">
                  Code Snippet / CLI Command (optional)
                </label>
                <textarea
                  id="note-code"
                  rows={4}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="CREATE INDEX items_hnsw_idx ON items ..."
                  className="w-full rounded border border-hairline bg-canvas p-3 font-mono text-xs text-tech placeholder:text-ink-muted focus:border-accent focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-10 items-center gap-2 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : isNew ? 'Save Note' : 'Update Note'}</span>
                </button>
              </div>
            </form>
          ) : (
            existing && (
              <article className="space-y-5 rounded-md border border-hairline bg-surface p-6">
                <div className="space-y-2 border-b border-hairline pb-4">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink-muted">
                    <span className="uppercase text-accent">{existing.type}</span>
                    <span>·</span>
                    <span className="uppercase">{existing.masteryLevel}</span>
                    <span>·</span>
                    <span>v{existing.version}</span>
                  </div>
                  <h1 className="text-xl font-semibold tracking-tight text-ink">
                    {existing.title}
                  </h1>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {existing.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => navigate({ page: 'vault', filterTag: tag })}
                        className="rounded border border-hairline bg-elevated px-2 py-0.5 font-mono text-xs text-tech"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                </div>

                <MarkdownView content={existing.content} />

                {existing.codeSnippet && (
                  <CodeBlock code={existing.codeSnippet} language={existing.language} />
                )}
              </article>
            )
          )}
        </div>

        {/* Top-5 Auto-Related Sidebar */}
        <aside className="space-y-3">
          <div className="rounded-md border border-hairline bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Link2 className="h-3.5 w-3.5 text-tech" />
              <span>Related Notes (Top 5)</span>
            </div>
            <p className="mt-1 text-[11px] text-ink-muted">
              Matched via vector similarity &amp; shared technical tags.
            </p>

            <div className="mt-3 space-y-2">
              {relatedItems.length === 0 ? (
                <p className="rounded border border-hairline bg-canvas p-3 text-xs text-ink-muted">
                  No related items linked yet.
                </p>
              ) : (
                relatedItems.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => navigate({ page: 'note', noteId: rel.id })}
                    className="block w-full rounded border border-hairline bg-canvas p-2.5 text-left transition-colors hover:border-ink-muted"
                  >
                    <p className="text-xs font-medium text-ink">{rel.title}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {rel.tags.slice(0, 3).map((t) => (
                        <span key={t} className="font-mono text-[10px] text-tech">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
