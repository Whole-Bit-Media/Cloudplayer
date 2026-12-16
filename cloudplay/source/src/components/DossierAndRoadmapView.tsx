import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  FileText,
  Film,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { generateDossierMarkdown } from '../docs/dossierContent';
import { LooseBrandName } from '../social/types';
import { BrandEmblem } from './BrandEmblem';

interface DossierAndRoadmapViewProps {
  brandName: LooseBrandName;
  onSelectBrand: (name: LooseBrandName) => void;
}

const SHIPPED_GROUPS = [
  {
    title: 'Multi-Source Media Studio & Loop Engine',
    items: [
      'Dual-deck equal-power crossfade, Loop controls (Off / All / One, auto-disabled in Jams) & 10-band EQ',
      'Zero-copy local media import (Audio, Video, Images) with native video viewer & dedicated Images tab',
      'Multi-account switching (FAZE:Username\'s Tracks) + direct Send to FAZE @username drops',
      'AI Style Atlas inspired studio themes (8 palettes) + transparent Chameleon On-Top / Behind desktop fixture',
    ],
  },
  {
    title: 'Real-Time Social Jams & Messaging',
    items: [
      'Solo Rehearsals ("Haunted House" journal) vs. Live & Scheduled Firebase Jams (Pool Party / Hot Tub / Hot Mic)',
      'Song-attached Messaging, nested Sub Talks, and Unreal-style scrolling overlay over the visualizer',
      'Audition snippet preview button, Whispr open-mic requests, MC Announcer intros, and Presence lights',
      'Worms discovery pool (tracking toward 100-vote Virus Stations) & Ghost Train session archives',
    ],
  },
  {
    title: 'Hybrid AI Child & Party Safety',
    items: [
      'Blocks real and coded/spelled-out home addresses, zip codes, and phone numbers before posting',
      'Enforces per-Jam Party Lists (age rating, flirt level, videos-only, message length limit)',
      '5-minute non-speaker request cooldown with "Hey, mix me in?" host approval workflow',
      'Server-side Gemini moderation paired with instant zero-latency offline local guards',
    ],
  },
  {
    title: 'Parti Drop-Blind Room & Open-Source VRM 1.0 Avatars',
    items: [
      'Resizable half-screen drop-blind Parti reveal keeping the lower music player live and clickable underneath',
      'Native @pixiv/three-vrm (MIT) support for uploading .vrm (1.0/0.x), .glb/.gltf, and .png/.webp 2.5D character sheets directly from the customizer or stage drag-and-drop',
      'Built-in House Pack with MToon Cel, Noir Silhouette & Designer Matte styles, spring-bone hair/scarf physics, and understated listening-lounge audio-IK',
      'Non-intrusive speech Word Balloons that appear only when you or a Listener comments, plus clickable avatar Nameplates revealing owner identity, format, bio & EQ rig',
    ],
  },
  {
    title: 'Low-Key Group 3D Starting Point',
    items: [
      'Furnishable 3D Proxy Room saved per user profile (sofa, monitors, synth desk, vinyl rack, lamps, wall art)',
      'Panoramic outside terrace displaying active users as cover-art collage silhouettes you can click to peek',
      'Chilled Voxel-Tetris Endless Runner + 5 interactive orbitable math/chaos 3D journey tunnels',
      'Acoustic DSP + live FFT track classifier with Randomize / In Order toggle & Allowed Track Types filter',
    ],
  },
];

const ROADMAP_PHASES = [
  {
    phase: 'Phase 1',
    title: 'Multi-Space UI Paradigm: Jams · Worms · Virus · Trains · Houses + Exit-Solo Auto-Connect',
    status: 'Next Up',
    detail:
      'Break social spaces into dedicated tabs (working codenames: Jams, Worms, Virus, Trains, Houses) so exiting Solo mode automatically triggers connecting actions—presence sync, serendipity radar, and neighbor visibility—while freeing up workspace navigation.',
  },
  {
    phase: 'Phase 2',
    title: 'Open-Source VRM Ecosystem, Crowd Optimization & Zero-Fee Lip-Sync',
    status: 'Planned',
    detail:
      'Adopt CharacterStudio-style one-click VRM mesh/atlas merging (single draw call per avatar) for crowded multi-user Parti rooms, add MIT browser viseme lip-sync for MC Announcer and MBTI Listeners, support multi-user word balloons + ownership inspection across Firestore Jams, and graduate 100-upvote Worm buckets into live Virus stations.',
  },
  {
    phase: 'Phase 3',
    title: 'Auto Beat-Match, Co-Vibrations, Paid Cross-Site Mixing & Phaser Rotator',
    status: 'Planned',
    detail:
      'Shared BPM clock synchronization across Jam listeners, OAuth priority mixing for Bandcamp/SoundCloud/major catalogs, slow/fast co-vibration tempo transitions, live DJ handoffs, and optional WebGL Gaussian Head (LAM) featured DJ/MC spotlights.',
  },
  {
    phase: 'Phase 4',
    title: 'Full Ghost Train Audio Replay & H3-30 Highlight Reels',
    status: 'Planned',
    detail:
      'Time-synced audio + conversation playback for archived Ghost Train sessions, solo Haunted House recordings, and continuous multimodal video safety monitoring.',
  },
  {
    phase: 'Phase 5 (Extra)',
    title: 'Optional Rhythm-Synced Visualizers & Vibe-Coded Mini-Games',
    status: 'Future Extra',
    detail:
      'Intentionally kept as a secondary extra after the low-key 3D social room matures: collaborative room themes, curated Blender/MPFB2 House Pack outfits, and an optional creator SDK for rhythm mini-games.',
  },
];

export function DossierAndRoadmapView({
  brandName,
  onSelectBrand,
}: DossierAndRoadmapViewProps) {
  const [copied, setCopied] = useState(false);

  const handleDownloadMarkdown = () => {
    const md = generateDossierMarkdown(brandName);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${brandName.toLowerCase()}-dossier-and-roadmap.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generateDossierMarkdown(brandName));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-8 py-7">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Executive Header */}
        <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-mono text-[#E08E45]">
                <BrandEmblem className="w-6 h-4 text-[#E08E45]" />
                <span>OFFICIAL GITHUB &amp; INVESTOR DOSSIER · v0.9.0</span>
              </div>
              <h1 className="text-2xl font-display font-semibold tracking-tight text-[#F3F4F6]">
                {brandName} — Social Music Studio, Safety-First Jams &amp; Low-Key 3D Proxy Rooms
              </h1>
              <p className="text-sm text-[#9CA3AF] leading-relaxed">
                A real multi-source music player evolved into a live social listening &amp; song-attached messaging platform—built for solo Rehearsals, group Jams, independent artist commerce, and a calm 3D room starting point.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyMarkdown()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied MD' : 'Copy Markdown'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Dossier (.md)</span>
              </button>
            </div>
          </div>

          {/* Loose Brand Exploration Strip */}
          <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#9CA3AF]">
              Loose Brand Exploration (switches header &amp; exported dossier):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['FAZER', 'Parti', 'Playa', 'KAI', 'Mello', 'Particle', 'CloudPlay'] as LooseBrandName[]).map(
                (name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => onSelectBrand(name)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      brandName === name
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-[#171A21] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {name}
                  </button>
                )
              )}
            </div>
          </div>
        </section>

        {/* Value Proposition Grid */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-2">
            <Sparkles className="w-4 h-4 text-[#E08E45]" />
            <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
              Discovery &amp; Direct Commerce
            </h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Hear tracks straight from other collectors&apos; libraries, surface &ldquo;we both heard the same song today&rdquo; matches, and attach live NEW / On Sale purchase or merch links to any song or hosted room.
            </p>
          </div>
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
              AI Child &amp; Party Safeguards
            </h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Blocks real or coded home street addresses, zip codes, and unsafe personal requests in real time—paired with granular host Party Lists and 5-minute speaker cooldowns.
            </p>
          </div>
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
              Low-Key 3D Starting Point
            </h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Starts grounded—furnishable 3D Proxy Rooms, customizable avatars, and outside cover-art silhouette visitors—leaving heavy rhythm gaming cleanly as an optional future extra.
            </p>
          </div>
        </section>

        {/* Shipped Capabilities Matrix */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-lg font-display font-semibold text-[#F3F4F6]">
              Working Today (v0.9.0 Shipped Scope)
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SHIPPED_GROUPS.map((group) => (
              <div
                key={group.title}
                className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3"
              >
                <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">{group.title}</h3>
                <ul className="space-y-2 text-xs text-[#9CA3AF]">
                  {group.items.map((item) => (
                    <li key={item} className="flex items-start gap-2 leading-relaxed">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E08E45] mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Investor & GitHub Roadmap */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
            <Rocket className="w-4 h-4 text-[#E08E45]" />
            <h2 className="text-lg font-display font-semibold text-[#F3F4F6]">
              Roadmap &amp; Partner Wishlist (GitHub / Investors)
            </h2>
          </div>
          <div className="space-y-3">
            {ROADMAP_PHASES.map((row) => (
              <div
                key={row.phase}
                className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#E08E45]">{row.phase}</span>
                    <span className="text-sm font-display font-semibold text-[#F3F4F6]">
                      {row.title}
                    </span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">{row.detail}</p>
                </div>
                <span className="text-[11px] font-mono text-[#9CA3AF] bg-[#171A21] border border-white/[0.07] px-2.5 py-1 rounded shrink-0 self-start sm:self-center">
                  {row.status}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Outreach & GitHub Video Guide */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-display font-semibold text-[#F3F4F6]">
              <Compass className="w-4 h-4 text-[#E08E45]" />
              <span>Outreach Targets</span>
            </div>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              <strong className="text-[#D1D5DB]">Online Streaming Services:</strong> Expand beyond open APIs (Jellyfin, Navidrome, Audius, Internet Archive) into licensed OAuth playback &amp; affiliate album purchases (Bandcamp, SoundCloud, Qobuz).
            </p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              <strong className="text-[#D1D5DB]">Independent Artists:</strong> Give musicians hosted listening rooms with live NEW / On Sale tags, direct merch links, and song-attached fan Sub Talks.
            </p>
          </div>

          <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-display font-semibold text-[#F3F4F6]">
              <Film className="w-4 h-4 text-[#E08E45]" />
              <span>GitHub Companion Video Plan</span>
            </div>
            <ol className="space-y-1.5 text-xs text-[#9CA3AF] list-decimal list-inside leading-relaxed">
              <li>Unified local + cloud library, Artist → Album drill-down &amp; web artist photos (45s)</li>
              <li>Live Jam creation, Audition snippet cut, AI address-blocking &amp; Sub Talks (60s)</li>
              <li>Furnishing the 3D Proxy Room, customizing avatar &amp; clicking cover-art silhouettes (45s)</li>
              <li>Visualizer &amp; 10-Band EQ split console + Chameleon desktop transparency (45s)</li>
            </ol>
            <div className="pt-1 flex items-center gap-1.5 text-[11px] font-mono text-[#6B7280]">
              <FileText className="w-3.5 h-3.5" />
              <span>Included as DOSSIER_AND_ROADMAP.md in the exported GitHub repo</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
