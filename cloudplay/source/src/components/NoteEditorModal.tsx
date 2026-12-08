import { useEffect, useState } from 'react';
import { StickyNote, Trash2, X } from 'lucide-react';
import { LibraryNoteEntry, LibraryNoteTargetType } from '../storage/stores';

export interface NoteEditorTarget {
  key: string;
  targetType: LibraryNoteTargetType;
  targetId: string;
  title: string;
  subtitle: string;
  artistName?: string;
  albumName?: string;
  sourceName?: string;
}

interface NoteEditorModalProps {
  target: NoteEditorTarget | null;
  existingNote?: LibraryNoteEntry;
  onSave: (target: NoteEditorTarget, body: string) => void;
  onDelete: (key: string) => void;
  onClose: () => void;
}

export function NoteEditorModal({
  target,
  existingNote,
  onSave,
  onDelete,
  onClose,
}: NoteEditorModalProps) {
  const [body, setBody] = useState('');

  useEffect(() => {
    if (target) {
      setBody(existingNote?.body ?? '');
    }
  }, [target, existingNote?.body]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  const typeLabel =
    target.targetType === 'artist'
      ? 'Artist Note'
      : target.targetType === 'album'
        ? 'Album Note'
        : 'Track Note';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#111318] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3 bg-[#14171F]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#E08E45] font-medium">
              <StickyNote className="w-3.5 h-3.5 shrink-0" />
              <span>{typeLabel}</span>
              {target.sourceName && (
                <>
                  <span className="text-[#4B5563]" aria-hidden="true">·</span>
                  <span className="text-[#9CA3AF] truncate">{target.sourceName}</span>
                </>
              )}
            </div>
            <h2 className="text-base font-display font-semibold text-[#F3F4F6] truncate mt-1">
              {target.title}
            </h2>
            {target.subtitle && (
              <p className="text-xs text-[#9CA3AF] truncate mt-0.5">{target.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Close notes"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <textarea
            rows={6}
            autoFocus
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write listening notes, mix cues, BPM/key, sample timestamps, or why you saved this…"
            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 p-3 text-sm text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] leading-relaxed resize-y"
          />

          {existingNote?.updatedAt && (
            <div className="text-[11px] font-mono text-[#6B7280]">
              Last updated {new Date(existingNote.updatedAt).toLocaleString()}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#0D0F13] flex items-center justify-between gap-3">
          <div>
            {existingNote && (
              <button
                type="button"
                onClick={() => {
                  onDelete(target.key);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Note</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(target, body);
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
            >
              Save Note
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
