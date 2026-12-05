import JSZip from 'jszip';

export interface RepoFileEntry {
  path: string;
  language: 'rust' | 'typescript' | 'json' | 'toml' | 'yaml' | 'markdown' | 'bash';
  summary: string;
  content: string;
}

export const CLOUDPLAY_REPO_FILES: RepoFileEntry[] = [
  {
    path: 'README.md',
    language: 'markdown',
    summary: 'Running inside the exported CloudPlay Tauri 2.0 desktop repository',
    content: '# CloudPlay Desktop Repository\n\nYou are running inside the local CloudPlay Tauri 2.0 desktop codebase.\nUse `npm run tauri build` to package a Windows (.msi/.exe) or macOS (.dmg) installer.',
  },
];

export async function downloadCloudPlayRepoZip(): Promise<void> {
  const zip = new JSZip();
  zip.file('README.txt', 'You already have the full CloudPlay Tauri 2.0 repository checked out locally.');
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cloudplay-local-readme.zip';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
