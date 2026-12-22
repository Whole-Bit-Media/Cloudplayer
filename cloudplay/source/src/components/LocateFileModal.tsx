import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileAudio,
  FileImage,
  FileVideo,
  FolderOpen,
  FolderSearch,
  HardDrive,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import { LocalFileLocationInfo, ReadOnlyFileHandle } from '../sources/providers';
import { Track } from '../sources/types';
import {
  getFileManagerInfo,
  isRunningInTauri,
  revealLocalPathInFileManager,
} from '../utils/tauriWindow';

interface LocateFileModalProps {
  open: boolean;
  track: Track | null;
  location: LocalFileLocationInfo | null;
  onClose: () => void;
  onSaveAbsolutePath: (trackId: string, absolutePath: string) => void;
  onRelinkFile: (trackId: string, file: File, handle?: ReadOnlyFileHandle) => Promise<void>;
  onDownloadCopy?: (track: Track) => Promise<void>;
  onNotify?: (message: string, tone?: 'info' | 'warning' | 'error') => void;
}

const FORMAT_ACCEPT_MAP: Record<'music' | 'video' | 'image', { description: string; accept: Record<string, string[]> }> = {
  music: {
    description: 'Local Audio Files',
    accept: {
      'audio/*': [
        '.mp3',
        '.flac',
        '.wav',
        '.ogg',
        '.opus',
        '.m4a',
        '.aac',
        '.aiff',
        '.alac',
        '.wma',
        '.oga',
      ],
    },
  },
  video: {
    description: 'Local Video Files',
    accept: {
      'video/*': [
        '.mp4',
        '.m4v',
        '.mov',
        '.mkv',
        '.webm',
        '.ogv',
        '.avi',
        '.wmv',
        '.flv',
        '.mpg',
        '.mpeg',
        '.m2ts',
        '.mts',
        '.ts',
        '.3gp',
      ],
    },
  },
  image: {
    description: 'Local Image Files',
    accept: {
      'image/*': [
        '.jpg',
        '.jpeg',
        '.png',
        '.webp',
        '.gif',
        '.bmp',
        '.svg',
        '.avif',
        '.tif',
        '.tiff',
        '.heic',
        '.heif',
      ],
    },
  },
};

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatModifiedDate(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function buildOsRevealCommand(
  platform: 'mac' | 'windows' | 'linux',
  pathValue: string
): string {
  const safePath = pathValue.replace(/["\r\n]/g, '').trim();
  if (platform === 'mac') {
    return `open -R "${safePath}"`;
  }
  if (platform === 'linux') {
    const dir = safePath.includes('/') ? safePath.slice(0, safePath.lastIndexOf('/')) || safePath : safePath;
    return `xdg-open "${dir}"`;
  }
  const winPath = safePath.replace(/\//g, '\\');
  return `explorer /select,"${winPath}"`;
}

export function LocateFileModal({
  open,
  track,
  location,
  onClose,
  onSaveAbsolutePath,
  onRelinkFile,
  onDownloadCopy,
  onNotify,
}: LocateFileModalProps) {
  const fm = useMemo(() => getFileManagerInfo(), []);
  const inTauri = isRunningInTauri();
  const [diskPathInput, setDiskPathInput] = useState('');
  const [revealing, setRevealing] = useState(false);
  const [relinking, setRelinking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !location) return;
    setDiskPathInput(location.absolutePath || '');
    setStatusError(null);
    setCopiedKey(null);
  }, [open, location]);

  if (!open || !track || !location) return null;

  const displayPath =
    diskPathInput.trim() ||
    location.absolutePath ||
    location.relativePath ||
    location.fileName;

  const osCommand = buildOsRevealCommand(fm.platform, displayPath);

  const MediaIcon =
    location.mediaKind === 'image'
      ? FileImage
      : location.mediaKind === 'video'
        ? FileVideo
        : FileAudio;

  const mediaTypeLabel =
    location.mediaKind === 'image'
      ? 'Image'
      : location.mediaKind === 'video'
        ? 'Video'
        : 'Audio';

  const storageLabel =
    location.storageKind === 'native-path'
      ? 'Native Disk Path'
      : location.storageKind === 'directory-handle'
        ? `Linked Folder (${location.rootFolderName || 'Folder'})`
        : location.storageKind === 'file-handle'
          ? 'Linked File Handle'
          : location.storageKind === 'file-upload'
            ? 'Imported Local File'
            : 'Saved Track Reference';

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.(`Copied ${label}`, 'info');
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      setStatusError('Clipboard permission was unavailable in this browser.');
    }
  };

  const handleRevealNative = async () => {
    const candidate = diskPathInput.trim() || location.absolutePath || '';
    if (!candidate) {
      setStatusError(
        `Paste the full disk path (e.g. ${
          fm.platform === 'mac'
            ? `/Users/you/Music/${location.fileName}`
            : `C:\\Users\\you\\Music\\${location.fileName}`
        }) to open ${fm.shortName} directly.`
      );
      return;
    }

    setStatusError(null);
    setRevealing(true);
    try {
      if (candidate !== (location.absolutePath || '')) {
        onSaveAbsolutePath(track.id, candidate);
      }
      const res = await revealLocalPathInFileManager(candidate);
      if (res.revealed) {
        onNotify?.(`Opened in ${fm.shortName}`, 'info');
      } else if (res.unsupportedRuntime) {
        setStatusError(
          `Saved path! Web browsers block launching ${fm.shortName} directly — copy the ${fm.shortName} command below or open the CloudPlay Desktop app.`
        );
      } else {
        setStatusError(res.error || `Could not open ${fm.shortName} for that path.`);
      }
    } finally {
      setRevealing(false);
    }
  };

  const handleBrowseDrive = async () => {
    setStatusError(null);
    const winWithPicker = window as Window & {
      showOpenFilePicker?: (opts?: {
        multiple?: boolean;
        types?: Array<{ description: string; accept: Record<string, string[]> }>;
        excludeAcceptAllOption?: boolean;
      }) => Promise<ReadOnlyFileHandle[]>;
    };

    if (typeof winWithPicker.showOpenFilePicker === 'function') {
      setRelinking(true);
      try {
        const primaryType = FORMAT_ACCEPT_MAP[location.mediaKind];
        const allMediaTypes = [
          primaryType,
          ...Object.entries(FORMAT_ACCEPT_MAP)
            .filter(([k]) => k !== location.mediaKind)
            .map(([, v]) => v),
        ];
        const picked = await winWithPicker.showOpenFilePicker({
          multiple: false,
          types: allMediaTypes,
          excludeAcceptAllOption: false,
        });
        const handle = picked?.[0];
        if (handle) {
          const file = await handle.getFile();
          await onRelinkFile(track.id, file, handle);
          onNotify?.(`Located and linked "${file.name}" on drive`, 'info');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setStatusError('Could not open the system file picker.');
      } finally {
        setRelinking(false);
      }
      return;
    }

    fallbackInputRef.current?.click();
  };

  const handleFallbackFileChange = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setRelinking(true);
    setStatusError(null);
    try {
      await onRelinkFile(track.id, file);
      onNotify?.(`Located and linked "${file.name}" on drive`, 'info');
    } catch {
      setStatusError('Could not link the selected file.');
    } finally {
      setRelinking(false);
      if (fallbackInputRef.current) fallbackInputRef.current.value = '';
    }
  };

  const handleDownload = async () => {
    if (!onDownloadCopy) return;
    setDownloading(true);
    setStatusError(null);
    try {
      await onDownloadCopy(track);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to save a local copy.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[180] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-[#12151C] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E08E45]/15 border border-[#E08E45]/30 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-[#E08E45]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                {fm.actionLabel} · Local File
              </h2>
              <p className="text-[11px] text-[#9CA3AF] truncate">
                {track.title} — {track.artist}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Format & Metadata Summary */}
          <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <MediaIcon className="w-4 h-4 text-[#E08E45] shrink-0" />
                <div className="min-w-0">
                  <div className="font-mono text-xs text-[#F3F4F6] font-semibold break-all">
                    {location.fileName}
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                    {mediaTypeLabel} · {location.formatLabel}
                    {location.mimeType ? ` (${location.mimeType})` : ''}
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#E08E45]/15 border border-[#E08E45]/30 text-[#F5CFA0] font-mono text-[10px] font-semibold uppercase shrink-0">
                .{location.extension.toLowerCase()}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
              <div>
                <div className="text-[#6B7280]">Size</div>
                <div className="text-[#D1D5DB] font-mono mt-0.5">
                  {formatFileSize(location.fileSize)}
                </div>
              </div>
              <div>
                <div className="text-[#6B7280]">Modified</div>
                <div className="text-[#D1D5DB] mt-0.5">
                  {formatModifiedDate(location.lastModified)}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="text-[#6B7280]">Storage</div>
                <div className="text-[#D1D5DB] mt-0.5 truncate" title={storageLabel}>
                  {storageLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Stored Relative / Folder Path */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#D1D5DB]">
                Recorded Drive / Folder Path
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(location.fileName, 'filename', 'filename')}
                  className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white"
                >
                  {copiedKey === 'filename' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy Name</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(displayPath, 'path', 'file path')}
                  className="inline-flex items-center gap-1 text-[11px] text-[#E08E45] hover:text-[#F5CFA0]"
                >
                  {copiedKey === 'path' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy Path</span>
                </button>
              </div>
            </div>
            <div className="rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 font-mono text-[11px] text-[#E5E7EB] break-all select-all">
              {location.absolutePath || location.relativePath || location.fileName}
            </div>
            {location.folderPath && (
              <div className="text-[11px] text-[#9CA3AF]">
                Folder: <span className="font-mono text-[#CBD5E1]">{location.folderPath}</span>
              </div>
            )}
          </div>

          {/* Native Full Path & Direct Explorer / Finder Launch */}
          <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#F3F4F6] inline-flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Direct {fm.shortName} Path</span>
              </span>
              <span className="text-[10px] text-[#9CA3AF]">
                {inTauri ? 'Desktop Native Ready' : 'Web Browser Sandbox'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={diskPathInput}
                onChange={(e) => setDiskPathInput(e.target.value)}
                placeholder={
                  fm.platform === 'mac'
                    ? `/Users/you/Music/${location.relativePath || location.fileName}`
                    : `C:\\Users\\you\\Music\\${(location.relativePath || location.fileName).replace(/\//g, '\\')}`
                }
                className="flex-1 min-w-0 rounded-lg bg-[#090B10] border border-white/12 px-3 py-2 font-mono text-[11px] text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
              />
              <button
                type="button"
                disabled={revealing}
                onClick={() => void handleRevealNative()}
                className="px-3.5 py-2 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{revealing ? 'Opening…' : fm.actionLabel}</span>
              </button>
            </div>

            {!inTauri && (
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span className="inline-flex items-center gap-1">
                    <Terminal className="w-3 h-3 text-[#E08E45]" />
                    <span>
                      {fm.platform === 'mac'
                        ? 'macOS Terminal / Spotlight Command'
                        : fm.platform === 'linux'
                          ? 'Linux Shell Command'
                          : 'Windows Run (Win+R) / Command'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(osCommand, 'cmd', `${fm.shortName} command`)}
                    className="inline-flex items-center gap-1 text-[#E08E45] hover:text-[#F5CFA0]"
                  >
                    {copiedKey === 'cmd' ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'cmd' ? 'Copied' : 'Copy Command'}</span>
                  </button>
                </div>
                <pre className="rounded-lg bg-[#090B10] border border-white/[0.07] px-2.5 py-2 font-mono text-[11px] text-[#CBD5E1] overflow-x-auto select-all">
                  {osCommand}
                </pre>
              </div>
            )}
          </div>

          {statusError && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
              {statusError}
            </div>
          )}

          {/* Browser / Drive Actions (Relocate across any audio/video/image format or Save Copy) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={relinking}
                onClick={() => void handleBrowseDrive()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A202C] border border-white/12 text-[#E5E7EB] hover:bg-[#232A3A] hover:text-white transition-colors font-medium"
              >
                {relinking ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#E08E45]" />
                ) : (
                  <FolderSearch className="w-3.5 h-3.5 text-[#E08E45]" />
                )}
                <span>Browse / Re-Locate on Drive…</span>
              </button>

              {onDownloadCopy && (location.hasActiveFile || location.hasActiveHandle) && (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownload()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171A21] border border-white/10 text-[#CBD5E1] hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>{downloading ? 'Saving…' : 'Save Copy'}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.05]"
            >
              Done
            </button>
          </div>

          <input
            ref={fallbackInputRef}
            type="file"
            accept="audio/*,video/*,image/*,.mp3,.flac,.wav,.ogg,.opus,.m4a,.aac,.aiff,.alac,.wma,.mp4,.m4v,.mov,.mkv,.webm,.avi,.wmv,.jpg,.jpeg,.png,.webp,.gif,.heic"
            className="hidden"
            onChange={(e) => void handleFallbackFileChange(e.target.files)}
          />
        </div>
      </div>
    </div>
  );
}
