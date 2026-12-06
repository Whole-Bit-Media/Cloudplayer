import { useRef, useState } from 'react';
import { Check, FileUp, FolderOpen, Link2, Plug, Plus, Radio, Server } from 'lucide-react';
import {
  parseAndMatchPlaylist,
  PlaylistImportResult,
  SAMPLE_M3U_CONTENT,
} from '../importer/playlistParser';
import { MusicSourceProvider, Track } from '../sources/types';

interface SourcesAndImporterViewProps {
  providers: MusicSourceProvider[];
  catalog: Track[];
  onConnectProvider: (providerId: string, config?: Record<string, string>) => Promise<boolean>;
  onDisconnectProvider: (providerId: string) => void;
  onAddFiles: (files: FileList) => void;
  onSaveImportedPlaylist: (name: string, tracks: Track[]) => void;
  onOpenRepoTab: () => void;
}

export function SourcesAndImporterView({
  providers,
  catalog,
  onConnectProvider,
  onDisconnectProvider,
  onAddFiles,
  onSaveImportedPlaylist,
  onOpenRepoTab,
}: SourcesAndImporterViewProps) {
  const [expandedConfigId, setExpandedConfigId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);

  // Playlist Importer state
  const [importResult, setImportResult] = useState<PlaylistImportResult | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteName, setPasteName] = useState('Imported Mix.m3u8');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFilesRef = useRef<HTMLInputElement | null>(null);

  const handleFieldChange = (providerId: string, key: string, value: string) => {
    setFormValues((prev) => ({
      ...prev,
      [providerId]: { ...(prev[providerId] ?? {}), [key]: value },
    }));
  };

  const handleConnectSubmit = async (provider: MusicSourceProvider) => {
    setConnectingId(provider.descriptor.id);
    setConnectError(null);
    const ok = await onConnectProvider(
      provider.descriptor.id,
      formValues[provider.descriptor.id]
    );
    setConnectingId(null);
    if (ok) {
      setExpandedConfigId(null);
    } else {
      setConnectError(
        `Could not connect to ${provider.descriptor.name}. Verify URL, CORS headers, or credentials.`
      );
    }
  };

  const handleImportFile = async (file: File) => {
    const content = await file.text();
    const res = parseAndMatchPlaylist(file.name, content, catalog);
    setImportResult(res);
  };

  const handleRunPasteImport = () => {
    if (!pasteText.trim()) return;
    const res = parseAndMatchPlaylist(pasteName || 'Pasted Playlist.m3u8', pasteText, catalog);
    setImportResult(res);
  };

  const handleLoadSample = () => {
    setPasteName('Studio Reference Mix.m3u8');
    setPasteText(SAMPLE_M3U_CONTENT);
    const res = parseAndMatchPlaylist('Studio Reference Mix.m3u8', SAMPLE_M3U_CONTENT, catalog);
    setImportResult(res);
  };

  const liveProviders = providers.filter((p) => !p.descriptor.desktopProxyRequired);
  const desktopProxyProviders = providers.filter((p) => p.descriptor.desktopProxyRequired);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-8 py-7">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Section 1: Live Web & Self-Hosted Sources */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-4">
            <div>
              <h1 className="text-2xl font-display font-semibold tracking-tight text-[#F3F4F6]">
                Music Sources &amp; Cloud Connectors
              </h1>
              <p className="text-sm text-[#9CA3AF] mt-1">
                Every source implements the decoupled <code className="text-[#D1D5DB]">MusicSourceProvider</code> interface for unified search, cross-source fallback, and equal-power crossfade.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors cursor-pointer whitespace-nowrap">
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Add Local Audio</span>
              <input
                ref={audioFilesRef}
                type="file"
                accept="audio/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onAddFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>

          {connectError && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/25 px-4 py-2.5 text-xs text-red-300">
              {connectError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveProviders.map((provider) => {
              const { descriptor } = provider;
              const state = provider.authState();
              const isConnected = state === 'connected';
              const isExpanded = expandedConfigId === descriptor.id;
              const count = catalog.filter((t) => t.sourceId === descriptor.id).length;

              return (
                <div
                  key={descriptor.id}
                  className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-display font-semibold text-[#F3F4F6]">
                          {descriptor.name}
                        </h3>
                        <div className="text-xs text-[#6B7280] mt-0.5">
                          {descriptor.protocol}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className={isConnected ? 'text-emerald-400' : 'text-[#9CA3AF]'}>
                            {isConnected ? `Connected (${count} tracks)` : 'Not connected'}
                          </span>
                        </div>
                      </div>

                      {descriptor.id === 'local' || descriptor.id === 'studio' ? (
                        <span className="text-xs font-mono text-[#9CA3AF]">Active</span>
                      ) : isConnected ? (
                        <button
                          type="button"
                          onClick={() => onDisconnectProvider(descriptor.id)}
                          className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#1B1F27] text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap"
                        >
                          Disconnect
                        </button>
                      ) : descriptor.configFields ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedConfigId(isExpanded ? null : descriptor.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
                        >
                          <Plug className="w-3.5 h-3.5 text-[#E08E45]" />
                          <span>Configure</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleConnectSubmit(provider)}
                          className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
                        >
                          Connect
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      {descriptor.description}
                    </p>

                    <div className="text-xs text-[#6B7280] pt-1">
                      {descriptor.capabilities.join(' · ')}
                    </div>
                  </div>

                  {isExpanded && descriptor.configFields && (
                    <div className="pt-3 border-t border-white/[0.07] space-y-3">
                      {descriptor.configFields.map((field) => (
                        <label key={field.key} className="block space-y-1">
                          <span className="text-xs text-[#9CA3AF]">{field.label}</span>
                          <input
                            type={field.secret ? 'password' : 'text'}
                            placeholder={field.placeholder}
                            value={formValues[descriptor.id]?.[field.key] ?? ''}
                            onChange={(e) =>
                              handleFieldChange(descriptor.id, field.key, e.target.value)
                            }
                            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                          />
                        </label>
                      ))}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedConfigId(null)}
                          className="px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={connectingId === descriptor.id}
                          onClick={() => void handleConnectSubmit(provider)}
                          className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
                        >
                          {connectingId === descriptor.id ? 'Connecting…' : 'Connect Source'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 2: Additional Cloud & Self-Hosted Services (Rust Loopback Proxy) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#F3F4F6]">
                Desktop Loopback Proxy Services
              </h2>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Includes the handoff targets (Google Drive, SoundCloud) plus expanded providers (Plex, Dropbox, OneDrive/WebDAV, Internet Archive, Qobuz/TIDAL) wired via <code className="text-[#D1D5DB]">127.0.0.1</code> OAuth proxy &amp; OS <code className="text-[#D1D5DB]">keyring</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenRepoTab}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A21] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
            >
              <Server className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Inspect Rust Loopback Code</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {desktopProxyProviders.map((provider) => {
              const { descriptor } = provider;
              const state = provider.authState();
              const isConnected = state === 'connected';
              const isExpanded = expandedConfigId === descriptor.id;
              const count = catalog.filter((t) => t.sourceId === descriptor.id).length;

              return (
                <div
                  key={descriptor.id}
                  className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                          {descriptor.name}
                        </h3>
                        <div className="text-[11px] font-mono text-[#E08E45] mt-0.5">
                          {isConnected ? (
                            <span className="text-emerald-400">
                              Connected{count > 0 ? ` (${count} tracks)` : ''}
                            </span>
                          ) : (
                            descriptor.protocol
                          )}
                        </div>
                      </div>

                      {isConnected ? (
                        <button
                          type="button"
                          onClick={() => onDisconnectProvider(descriptor.id)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#1B1F27] text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          Disconnect
                        </button>
                      ) : descriptor.configFields ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedConfigId(isExpanded ? null : descriptor.id)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#1C2029] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Plug className="w-3 h-3 text-[#E08E45]" />
                          <span>Configure</span>
                        </button>
                      ) : (
                        <Radio className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                      )}
                    </div>

                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      {descriptor.description}
                    </p>
                    <div className="text-[11px] text-[#6B7280] pt-1">
                      {descriptor.capabilities.join(' · ')}
                    </div>
                  </div>

                  {isExpanded && descriptor.configFields && (
                    <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                      {descriptor.configFields.map((field) => (
                        <label key={field.key} className="block space-y-1">
                          <span className="text-[11px] text-[#9CA3AF]">{field.label}</span>
                          <input
                            type={field.secret ? 'password' : 'text'}
                            placeholder={field.placeholder}
                            value={formValues[descriptor.id]?.[field.key] ?? ''}
                            onChange={(e) =>
                              handleFieldChange(descriptor.id, field.key, e.target.value)
                            }
                            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                          />
                        </label>
                      ))}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setExpandedConfigId(null)}
                          className="px-2.5 py-1 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={connectingId === descriptor.id}
                          onClick={() => void handleConnectSubmit(provider)}
                          className="px-3 py-1 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
                        >
                          {connectingId === descriptor.id ? 'Connecting…' : 'Connect'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 3: Playlist Importer & Cross-Source Track Matcher */}
        <section className="space-y-4">
          <div className="border-b border-white/[0.07] pb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#F3F4F6]">
                Playlist Importer &amp; Track Matcher
              </h2>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Parses M3U/M3U8, iTunes XML, Windows Media WPL, RealPlayer RAM/RMP, Podcast OPML, and SoundCloud JSON using NFD Unicode folding and version-word matching.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadSample}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#171A21] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap"
              >
                Load Sample M3U8
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Import Playlist File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".m3u,.m3u8,.xml,.wpl,.ram,.rmp,.opml,.json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportFile(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#D1D5DB]">
                  Paste M3U / XML / WPL / JSON
                </span>
                <input
                  type="text"
                  value={pasteName}
                  onChange={(e) => setPasteName(e.target.value)}
                  className="w-48 rounded-md bg-[#0B0C0E] border border-white/10 px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                  aria-label="Playlist filename"
                />
              </div>
              <textarea
                rows={7}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="#EXTM3U&#10;#EXTINF:210,Artist - Song Title (2024 Remaster)&#10;/path/to/song.flac"
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 p-3 font-mono text-xs text-[#D1D5DB] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleRunPasteImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#1E222B] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Parse &amp; Match Against Library</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
              {!importResult ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 text-xs text-[#6B7280] space-y-2">
                  <p>Upload a playlist file or click &ldquo;Load Sample M3U8&rdquo; to preview cross-source track matching.</p>
                  <p className="font-mono text-[11px] text-[#4B5563]">
                    Preserves live / remix / acoustic tags · Folds NFD accents
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                      <div>
                        <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                          {importResult.playlistName}
                        </div>
                        <div className="text-xs text-[#9CA3AF] font-mono tabular-nums mt-0.5">
                          {importResult.format.toUpperCase()} · {importResult.matchedCount} / {importResult.entries.length} matched
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={importResult.matchedCount === 0}
                        onClick={() => {
                          const tracks = importResult.matchedRows
                            .map((r) => r.matchedTrack)
                            .filter((t): t is Track => t !== null);
                          onSaveImportedPlaylist(importResult.playlistName, tracks);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Save Playlist</span>
                      </button>
                    </div>

                    <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.05] text-xs">
                      {importResult.matchedRows.map((row, idx) => (
                        <div key={idx} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[#F3F4F6] truncate">
                              {row.entry.rawTitle}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate font-mono">
                              {row.entry.rawArtist || 'Unknown'} · key: {row.entry.matchKey}
                            </div>
                          </div>
                          {row.matchedTrack ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0 whitespace-nowrap">
                              <Check className="w-3.5 h-3.5" />
                              <span>{row.matchedTrack.sourceName}</span>
                            </span>
                          ) : (
                            <span className="text-[#6B7280] shrink-0 whitespace-nowrap">
                              Unmatched
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
