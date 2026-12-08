export function generateDossierMarkdown(activeBrand = 'FAZER'): string {
  return `# ${activeBrand} (Working Identity: FAZER / Parti / CloudPlay)
## Official Product Dossier, Technical Architecture & Investor Roadmap

> **Brand Note (Loose Exploration Phase):** Currently exploring **FAZER** (paired with a horizontal key featuring a stylized gun-grip handle) alongside **Parti** (classic tilted Roman key) and shortlist candidates (*Playa, KAI, Mello, Particle, Radi, ONI, Spice, Coolio, Paati, IPARTI, Melon, KiloGram*). The live app supports instant loose brand switching in Settings.

---

## 1. Executive Pitch & Market Thesis

Music streaming solved catalog access, but killed **shared discovery** and **collection ownership**. People still keep decades of local MP3/FLAC archives, YouTube playlists, Bandcamp purchases, and self-hosted libraries—yet listening has become isolated.

**${activeBrand}** bridges the gap between a serious multi-source desktop/web music studio and a **real-time social listening & messaging layer on steroids**:

- **Hear songs you've never heard** straight out of someone else's collection, with instant **NEW / On Sale** purchase links and album showcase tags.
- **Sell your own album, music, or creative product** cleanly inside your hosted rooms via non-intrusive Creator Showcase slots.
- **Safety-First Social Listening**: Built-in hybrid local + AI child safeguards that automatically block real or coded home addresses, personal meetups, threats, and spam while letting hosts dial in exact **Party List** rules (Family, Friends, Work, Play, Age Rating, Flirt Level, Request Cooldowns).
- **Schedule Pool Parties, Hot Tubs, Hot Mics & Deep-Work Sessions**—or stay completely solo in private **Rehearsals** with timestamped **Haunted House** solo journals and community **Stations**.
- **Serendipity Engine**: *"Uh… we both heard the same song at the same time today"* matching across active listeners.
- **Low-Key Group 3D Starting Point**: Instead of overwhelming users with heavy gaming gimmicks, we start with a calm, tasteful 3D listening space—a **furnishable personal Proxy Room**, customizable listening **Avatars**, and panoramic glass windows where other active listeners appear outside as **silhouettes textured with a collage of their current/queued cover art**.

---

## 2. Shipped Now (v0.8.0 Live Prototype & Desktop Build)

### Core Media Studio & Multi-Source Library
- **Dual-Deck Equal-Power Crossfade, Loop Controls (Off / Loop All / Loop One) & 10-Band Parametric EQ**: Unified with the 3D visual stage; Loop controls automatically lock off during live Jams while staying available across Videos Only, Music, Genres, Playlists, and Images slideshows.
- **Zero-Copy Multi-Format Media Import**: Local audio, video (MP4/MOV/MKV/WebM/AVI/WMV/FLV/MPG/TS/3GP), and images with IndexedDB handle persistence, duplicate fingerprinting, native \`<video>\` playback in a floating/full-stage dock, and a dedicated **Images** gallery tab.
- **Multi-Account Identity Switching (\`FAZE:Username's Tracks\`)**: Sign into multiple Google or local FAZE profiles with instant switching and direct **Send to FAZE \`@username\`** drops across tracks, videos, images, artists, albums, and playlists.
- **Artist → Album → Track Drill-Down & Native Like Sync**: Web/uploaded Artist Photos (\`S\` / \`M\` / \`L\` / \`XL\`), personal Notes on tracks/albums/artists, and bidirectional Like sync back to native sources while keeping Favorites universal.
- **AI Style Atlas Theme Engine & Native Chameleon Transparent Fixture**: 8 curated studio themes inspired by Futurepedia's AI Style Atlas plus a true transparent desktop Chameleon mode with **On Top of Windows** vs. **Behind Windows** layering and compact HUD mode.

### Real-Time Social Layer (Firebase Auth + Firestore)
- **Solo Rehearsals ("Haunted House" Journal)** vs. **Live & Scheduled Jams** (\`Pool Party\`, \`Hot Tub\`, \`Hot Mic\`, \`Work\`, \`Family\`).
- **Party Lists & Cooldown Controls**: Age gate (\`All\` / \`13+\` / \`18+\`), \`Videos Only\`, mentality, genre, flirt level, energy level, message length cap, and 5-minute non-speaker request cooldown with **"Hey, mix me in?"** host speaker promotion.
- **Song-Attached Messaging & Nested Sub Talks**: Chat directly on any queued track, branch into Sub Talks about *why* a track matters, and mirror live messages as an **Unreal-style translucent scroll overlay** over the 3D visualizer.
- **Auditions & Whispr**: Configurable 10–15s snippet preview button before queuing, plus **Whispr** open-mic voice/text request parsing.
- **MC Announcer & Presence Lights**: Live status lights (\`Here\` / \`Busy\` / \`Gone\` / \`AI Bot\`) and optional sound-on spoken arrival intros.
- **Worms Pool & Ghost Train Archives**: Submit songs into the community **Worms** pool (upvoting toward 100-vote **Virus** station status) and archive completed Jams as **Ghost Trains** with conversations preserved intact.

### Hybrid AI Child & Party Safety Engine
- **Instant Local Shield + Server-Side Gemini Moderation**: Intercepts real and coded/spelled-out home street addresses, zip codes, phone numbers, relationship-danger signals, threats, spam, and party-rule violations before messages hit the room.

### Low-Key 3D Spatial Starting Point (Three.js)
- **Furnishable 3D Proxy Room**: Place, recolor, and save studio furniture (sofa, monitors, synth desk, vinyl rack, lamp, rug, plant, wall art), customize your avatar silhouette/monolith/prisma/classic look, and click outside **cover-art silhouette visitors** to inspect their active track and peek into their room.
- **Voxel-Tetris Endless Runner**: Chilled, ambient audio-reactive avatar cruising over shifting tetromino terrain blocks.
- **5 Interactive Orbitable Math & Chaos Journey Tunnels**: Hyperbolic Space, Apophysis IFS, Organic Gyroid Maze, 3rd-Person Knots, and Spirograph Vortex.

---

## 3. Investor & Engineering Roadmap (Post-v0.8.0)

| Horizon | Milestone | Key Capabilities & Technical Requirements |
| :--- | :--- | :--- |
| **Phase 1: New Multi-Space Social UI Paradigm** | **Dedicated Space Tabs (\`Jams · Worms · Virus · Trains · Houses\`) + Auto-Connect on Exit Solo** | Evolve social navigation into first-class spaces (*working codenames: Jams, Worms, Virus, Trains, Houses*) so toggling out of Solo mode automatically fires connecting actions (presence broadcast, same-song serendipity radar, Worm/Virus sync, and Proxy House neighbor visibility) while freeing up primary workspace tabs. |
| **Phase 2: Deeper Discovery, Themes & Pools** | **100+ Virus Auto-Stations, Expanded Style Atlas Theme Packs & Paid Cross-Site Priority Mixing** | Automatic community station spawning once a Worm bucket exceeds 100 unique upvotes; expandable user-authored themes inspired by the AI Style Atlas (typography, shaders, backdrop textures); OAuth partnerships with Spotify/Apple Music/Bandcamp/SoundCloud so paid-tier libraries mix first when appropriate. |
| **Phase 3: Live Audio Sync & Co-Vibrations** | **Auto Beat-Match, Phaser/Fader Rotator Schema & Live DJs** | Server-synchronized BPM clock, phase-aligned cross-user transitions, slow/fast co-vibration tempo matching, and seamless switching between live DJ decks and Dance Cam feeds. |
| **Phase 4: Archival Media & Social Video** | **Full Haunted House Audio Captures, Ghost Train Replay & Live H3-30 Feature Clips** | Synchronized audio + chat timeline playback for archived Rehearsals and Ghost Train sessions; short-form highlight video reels with continuous multimodal video safety monitoring. |
| **Phase 5: Extra — Interactive Rhythm Sandbox** | **Low-Key Proxy Interactions → Optional Vibe-Coded Rhythm Mini-Games** | *(Positioned intentionally as an "extra" after core social 3D stabilizes)*: Expanded multi-user room visits, collaborative furniture/theme packs, and an eventual creator SDK for submitting lightweight rhythm-synced visualizers and mini-games. |

---

## 4. Outreach Strategy

1. **Independent Artists & Labels**: Offer zero-friction room hosting with live **NEW / On Sale** purchase & merch banners during playback, letting artists premiere albums in furnished 3D listening rooms with direct fan Sub Talks.
2. **Streaming & Self-Hosted Platforms**: Partner with open ecosystems (Jellyfin, Navidrome, Audius, Internet Archive) immediately while pursuing official OAuth/affiliate catalog integrations with Bandcamp, SoundCloud, Qobuz, and major streaming providers.

---

## 5. GitHub Video Demo Companion Checklist

When publishing this dossier alongside user walkthrough videos on GitHub, record 4 tight 45–60 second clips:
1. **Clip 1 — Unified Library & Zero-Copy Import**: Adding multiple local tracks/folders, browsing Artist → Album drill-down, and fetching web artist photos.
2. **Clip 2 — Live Jam, Auditions & AI Safety**: Opening a Family/Friends Jam, firing an Audition snippet, demonstrating live address-blocking safety protection, and posting a song-attached Sub Talk visible in the Unreal-style visualizer scroll.
3. **Clip 3 — Low-Key 3D Proxy Room & Avatars**: Furnishing the 3D listening room, customizing the avatar, and clicking an outside cover-art silhouette visitor to peek into their room.
4. **Clip 4 — Unified Visualizer, 10-Band EQ & Chameleon Mode**: Morphing 3D math tunnels + Voxel Runner with live EQ coupling and toggling Chameleon Transparency for unobtrusive desktop listening.
`;
}
