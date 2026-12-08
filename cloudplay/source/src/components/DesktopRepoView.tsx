import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderGit2, Terminal } from 'lucide-react';
import { CLOUDPLAY_REPO_FILES, downloadCloudPlayRepoZip } from '../repo/tauriRepoBundle';

export function DesktopRepoView() {
  const [selectedPath, setSelectedPath] = useState(
    CLOUDPLAY_REPO_FILES[6]?.path ?? CLOUDPLAY_REPO_FILES[0]?.path ?? ''
  );
  const [downloading, setDownloading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedFile =
    CLOUDPLAY_REPO_FILES.find((f) => f.path === selectedPath) ?? CLOUDPLAY_REPO_FILES[0] ?? null;

  if (!selectedFile) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-base font-display font-semibold text-[#F3F4F6]">
            CloudPlay Desktop Runtime
          </h2>
          <p className="text-xs text-[#9CA3AF]">
            You are running inside the installed CloudPlay desktop app. Source repository browsing is only needed in the web preview.
          </p>
        </div>
      </div>
    );
  }

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadCloudPlayRepoZip();
    } finally {
      setDownloading(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const windowsRustCmd = `winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"`;

  const gitBootstrapCmd = `unzip cloudplay-v0.7.0-tauri-repo.zip
git init && git add . && git commit -m "FAZER / CloudPlay v0.7.0 desktop app"
gh repo create cloudplay-desktop --public --source=. --push
git tag v0.7.0 && git push origin v0.7.0`;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Action Header */}
      <div className="px-8 py-6 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl font-display font-semibold tracking-tight text-[#F3F4F6]">
            CloudPlay Tauri 2.0 + Rust Desktop Repository
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Complete self-contained Windows &amp; macOS build repository with full React UI, Rust loopback streaming proxy, OS keyring vault, valid app icons, <code className="text-[#D1D5DB]">cloudplay-import</code> crate, and GitHub Actions installer workflow.
          </p>
        </div>

        <button
          type="button"
          disabled={downloading}
          onClick={() => void handleDownload()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Packaging ZIP…' : 'Download Full Repo (.zip)'}</span>
        </button>
      </div>

      {/* Main Explorer Split */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* File Tree Sidebar */}
        <div className="w-80 shrink-0 border-r border-white/[0.07] bg-[#101216] overflow-y-auto p-4 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#9CA3AF] mb-2.5 px-2">
              <FolderGit2 className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Repository Files ({CLOUDPLAY_REPO_FILES.length} + full src/)</span>
            </div>
            <ul className="space-y-0.5">
              {CLOUDPLAY_REPO_FILES.map((file) => {
                const active = file.path === selectedFile.path;
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-mono transition-colors flex items-center gap-2 ${
                        active
                          ? 'bg-[#1C2029] text-[#F3F4F6]'
                          : 'text-[#9CA3AF] hover:bg-white/[0.03] hover:text-[#E5E7EB]'
                      }`}
                    >
                      <FileCode2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[#E08E45]' : 'text-[#6B7280]'
                        }`}
                      />
                      <span className="truncate">{file.path}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Windows Rust Prerequisite */}
          <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                <Terminal className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Windows Rust Prerequisite</span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(windowsRustCmd, 'rust')}
                className="text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] inline-flex items-center gap-1"
              >
                {copiedKey === 'rust' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'rust' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono text-[#9CA3AF] overflow-x-auto leading-relaxed">
              {windowsRustCmd}
            </pre>
            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              Reopen terminal after installing Rust so <code className="text-[#9CA3AF]">cargo</code> is in PATH, or run <code className="text-[#9CA3AF]">npm run dev</code> immediately without Rust.
            </p>
          </div>

          {/* Publish to GitHub quick command */}
          <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                <Terminal className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Cloud Build via GitHub</span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(gitBootstrapCmd, 'git')}
                className="text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] inline-flex items-center gap-1"
              >
                {copiedKey === 'git' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'git' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono text-[#9CA3AF] overflow-x-auto leading-relaxed">
              {gitBootstrapCmd}
            </pre>
            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              Pushing tag <code className="text-[#9CA3AF]">v0.4.0</code> triggers GitHub Actions to compile native Windows <code className="text-[#9CA3AF]">.msi/.exe</code> and macOS <code className="text-[#9CA3AF]">.dmg</code> installers with zero local Rust setup.
            </p>
          </div>
        </div>

        {/* Code Preview Pane */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#0B0C0E] overflow-hidden">
          <div className="px-6 py-3 border-b border-white/[0.07] flex items-center justify-between gap-4 bg-[#0E1014] shrink-0">
            <div className="min-w-0">
              <div className="text-xs font-mono text-[#F3F4F6] truncate">
                {selectedFile.path}
              </div>
              <div className="text-xs text-[#6B7280] truncate mt-0.5">
                {selectedFile.summary}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(selectedFile.content, selectedFile.path)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#171A21] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === selectedFile.path ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy File</span>
                </>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-auto p-6">
            <pre className="font-mono text-xs leading-6 text-[#D1D5DB] whitespace-pre">
              {selectedFile.content}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
