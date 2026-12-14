import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Compass,
  Database,
  Flame,
  Gamepad2,
  Layers,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Shuffle,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { IAudioEngine } from '../audio/types';
import {
  classifyForMixProxy,
  classifyMultiuserText,
  createLightspeedListenerBuffers,
  DATAPAN_DOMAINS,
  datapanDistance,
  DatapanDomain,
  DatapanPipelineMode,
  detectIsStemOrBeat,
  getDatapanDomain,
  loadStoredDatapanRecords,
  ProxyClassification,
  saveStoredDatapanRecords,
  StoredStemProxyRecord,
} from '../audio/mixProxyDatapan';
import {
  BlendEvaluation,
  BlendSlotEntry,
  canonicalBridgeKey,
  checkChallengeSatisfied,
  evaluateLiveTransition,
  evaluateMixBlend,
  generateBlendChallenge,
  getRankForXp,
  loadMixProxyGameState,
  MixProxyGameState,
  saveMixProxyGameState,
} from '../audio/mixProxyGame';
import { JamRoomDoc, PublicProfileDoc } from '../social/types';
import { Track } from '../sources/types';

interface MixProxyDatapanViewProps {
  audio: IAudioEngine;
  catalog: Track[];
  currentTrack: Track | null;
  publicProfiles: PublicProfileDoc[];
  jams: JamRoomDoc[];
  myUid?: string;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onPlayPlaylistTracks: (tracks: Track[]) => void;
  onSelectJam: (jamId: string) => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

const CHART_REFERENCE_URL = '/assets/aistudio/eco_80b3bf62.png';

/** Maps normalized Datapan coordinates (-1..1) onto the 560x560 SVG sphere (center 280,280, radius 232). */
function toSvgXY(x: number, y: number): { cx: number; cy: number } {
  const cx = 280 + x * 212;
  const cy = 280 - y * 212;
  return { cx, cy };
}

/** Flat-top hexagon SVG path centered at (cx, cy) matching the user's chart hexagons. */
function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#F9FAFB';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#0B0C0E' : '#F9FAFB';
}

export function MixProxyDatapanView({
  audio,
  catalog,
  currentTrack,
  publicProfiles,
  jams,
  myUid,
  onPlayTrack,
  onPlayPlaylistTracks,
  onSelectJam,
  onOpenProxyRoom,
  onNotify,
}: MixProxyDatapanViewProps) {
  const [pipelineMode, setPipelineMode] = useState<DatapanPipelineMode | 'game'>('game');
  const [listenerActive, setListenerActive] = useState(true);
  const [showOriginalChart, setShowOriginalChart] = useState(false);
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const [diffusionRadius, setDiffusionRadius] = useState(0.58);
  const [storedRecords, setStoredRecords] = useState<Record<string, StoredStemProxyRecord>>(() =>
    loadStoredDatapanRecords()
  );
  const [liveClass, setLiveClass] = useState<ProxyClassification | null>(() =>
    currentTrack ? classifyForMixProxy({ track: currentTrack }) : null
  );
  const [liveTrail, setLiveTrail] = useState<Array<{ x: number; y: number }>>([]);
  const [batchStats, setBatchStats] = useState<{ count: number; totalMs: number } | null>(null);
  const [chartImgBroken, setChartImgBroken] = useState(false);

  // Gamified Blend State (persisted)
  const [gameState, setGameState] = useState<MixProxyGameState>(() => loadMixProxyGameState());
  const [blendSlots, setBlendSlots] = useState<
    [BlendSlotEntry | null, BlendSlotEntry | null, BlendSlotEntry | null]
  >([null, null, null]);
  const [activeSlotIdx, setActiveSlotIdx] = useState<0 | 1 | 2>(0);
  const [lastBlendResult, setLastBlendResult] = useState<BlendEvaluation | null>(null);
  const lastScoredTrackRef = useRef<{ id: string; cls: ProxyClassification } | null>(null);

  const commitGameState = (updater: (prev: MixProxyGameState) => MixProxyGameState) => {
    setGameState((prev) => {
      const next = updater(prev);
      saveMixProxyGameState(next);
      return next;
    });
  };

  const listenerRef = useRef<ReturnType<typeof createLightspeedListenerBuffers> | null>(null);
  if (!listenerRef.current) {
    listenerRef.current = createLightspeedListenerBuffers(audio);
  }

  // Audio-only pool (exclude still images)
  const audioCatalog = useMemo(
    () => catalog.filter((t) => t.mediaKind !== 'image'),
    [catalog]
  );

  // Live Jev-like lightspeed listener loop (~12Hz smooth sampling directly from WebAudio FFT)
  useEffect(() => {
    if (!listenerActive) return;

    const tick = () => {
      const locked = currentTrack ? storedRecords[currentTrack.id]?.lockedOriginId : undefined;
      const result = listenerRef.current?.sample(currentTrack, locked);
      if (!result) return;
      setLiveClass(result);
      setLiveTrail((prev) => {
        const last = prev[prev.length - 1];
        if (last && Math.hypot(last.x - result.x, last.y - result.y) < 0.008) {
          return prev;
        }
        return [...prev.slice(-17), { x: result.x, y: result.y }];
      });
    };

    tick();
    const timer = window.setInterval(tick, 90);
    return () => window.clearInterval(timer);
  }, [listenerActive, currentTrack, storedRecords]);

  // Automatic Live Playback Gamification: score transitions & chart domains as tracks change
  useEffect(() => {
    if (!currentTrack) return;
    if (lastScoredTrackRef.current?.id === currentTrack.id) return;

    const locked = storedRecords[currentTrack.id]?.lockedOriginId;
    const cls = classifyForMixProxy({ track: currentTrack, lockedOriginId: locked });
    const prev = lastScoredTrackRef.current;
    lastScoredTrackRef.current = { id: currentTrack.id, cls };

    commitGameState((g) => {
      const nextCharted = new Set(g.chartedDomainIds);
      for (const d of cls.domains) nextCharted.add(d.domainId);

      if (!prev) {
        return {
          ...g,
          chartedDomainIds: Array.from(nextCharted),
        };
      }

      const evalTx = evaluateLiveTransition(prev.cls, cls, g.streak);
      const nextStreak = evalTx.keepStreak ? g.streak + 1 : 1;
      const nextBridges = new Set(g.discoveredBridges);
      if (evalTx.bridgeKey) nextBridges.add(evalTx.bridgeKey);

      const challengeHit = checkChallengeSatisfied(g.activeChallenge, cls.primary.domainId, [
        prev.cls.primary.domainId,
        ...cls.domains.map((d) => d.domainId),
      ]);
      const bonusXp = challengeHit ? g.activeChallenge.xpBonus : 0;

      const ev = {
        id: `tx-${Date.now()}`,
        label: challengeHit
          ? `${evalTx.label} + Contract Complete!`
          : evalTx.label,
        points: evalTx.points + bonusXp,
        timestamp: Date.now(),
      };

      return {
        ...g,
        xp: g.xp + evalTx.points + bonusXp,
        totalScore: g.totalScore + evalTx.points + bonusXp,
        streak: nextStreak,
        bestStreak: Math.max(g.bestStreak, nextStreak),
        challengesCompleted: g.challengesCompleted + (challengeHit ? 1 : 0),
        activeChallenge: challengeHit
          ? generateBlendChallenge(Date.now() + g.challengesCompleted * 31, g.activeChallenge.id)
          : g.activeChallenge,
        chartedDomainIds: Array.from(nextCharted),
        discoveredBridges: Array.from(nextBridges),
        recentEvents: [ev, ...g.recentEvents].slice(0, 10),
      };
    });
  }, [currentTrack?.id]);

  // Fast lookup of every catalog track's gravitational classification (stored record or instant compute)
  const indexedTracks = useMemo(() => {
    return audioCatalog.map((track) => {
      const saved = storedRecords[track.id];
      const classification = saved
        ? saved.classification
        : classifyForMixProxy({ track });
      return {
        track,
        classification,
        stored: Boolean(saved),
        lockedOriginId: saved?.lockedOriginId,
      };
    });
  }, [audioCatalog, storedRecords]);

  // Multiuser Proxy Rooms & Live Jams plotted into the same dimensional space
  const multiuserNodes = useMemo(() => {
    const nodes: Array<{
      id: string;
      kind: 'user' | 'jam';
      label: string;
      subtitle: string;
      x: number;
      y: number;
      originColor: string;
      originLabel: string;
      profile?: PublicProfileDoc;
      jam?: JamRoomDoc;
    }> = [];

    for (const prof of publicProfiles) {
      const hint =
        prof.nowPlayingTitle || prof.musicPreference || prof.proxyArea || 'House';
      const cls = classifyMultiuserText(hint, prof.uid);
      nodes.push({
        id: `user:${prof.uid}`,
        kind: 'user',
        label: prof.uid === myUid ? `${prof.displayName} (You)` : prof.displayName,
        subtitle: prof.nowPlayingTitle
          ? `Playing ${prof.nowPlayingTitle}`
          : prof.musicPreference || 'Proxy Listener',
        x: cls.x,
        y: cls.y,
        originColor: cls.primary.color,
        originLabel: cls.primary.label,
        profile: prof,
      });
    }

    for (const jam of jams) {
      const hint = `${jam.genre || ''} ${jam.title} ${jam.activeTrackTitle || ''} ${jam.mentality || ''}`.trim() || 'House';
      const cls = classifyMultiuserText(hint, jam.id);
      const count = Math.max(1, jam.participantTokens?.length || jam.speakerUids?.length || 1);
      nodes.push({
        id: `jam:${jam.id}`,
        kind: 'jam',
        label: jam.title,
        subtitle: `${jam.genre || 'Mix'} · ${count} listening`,
        x: cls.x,
        y: cls.y,
        originColor: cls.primary.color,
        originLabel: cls.primary.label,
        jam,
      });
    }

    return nodes;
  }, [publicProfiles, jams, myUid]);

  // Active focal coordinate: clicked domain hexagon OR live Jev listener position OR House center
  const selectedDomain: DatapanDomain | null = selectedDomainId
    ? getDatapanDomain(selectedDomainId) ?? null
    : null;

  const focusCoord = useMemo(() => {
    if (selectedDomain) return { x: selectedDomain.x, y: selectedDomain.y };
    if (liveClass) return { x: liveClass.x, y: liveClass.y };
    return { x: -0.14, y: -0.18 };
  }, [selectedDomain, liveClass]);

  // Tracks orbiting the active focal point within diffusionRadius (or matching selected domain)
  const nearbyTracks = useMemo(() => {
    const scored = indexedTracks.map((entry) => {
      const dist = datapanDistance(entry.classification, focusCoord);
      const hasSelectedDomain = selectedDomainId
        ? entry.classification.domains.some((d) => d.domainId === selectedDomainId)
        : false;
      return {
        ...entry,
        dist,
        hasSelectedDomain,
      };
    });

    const filtered = selectedDomainId
      ? scored.filter((e) => e.hasSelectedDomain || e.dist <= diffusionRadius)
      : scored.filter((e) => e.dist <= diffusionRadius);

    return filtered
      .sort((a, b) => {
        if (selectedDomainId && a.hasSelectedDomain !== b.hasSelectedDomain) {
          return a.hasSelectedDomain ? -1 : 1;
        }
        return a.dist - b.dist;
      })
      .slice(0, 36);
  }, [indexedTracks, focusCoord, diffusionRadius, selectedDomainId]);

  const handleStampCurrentTrack = (overrideOriginId?: string) => {
    if (!currentTrack) {
      onNotify('Play or select a track or stem first to stamp into the Datapan database.', 'warning');
      return;
    }
    const locked = overrideOriginId ?? storedRecords[currentTrack.id]?.lockedOriginId;
    const cls =
      listenerRef.current?.sample(currentTrack, locked) ??
      classifyForMixProxy({ track: currentTrack, lockedOriginId: locked });

    const nextRecord: StoredStemProxyRecord = {
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      format: currentTrack.format,
      isStemOrBeat: detectIsStemOrBeat(currentTrack),
      classification: cls,
      lockedOriginId: locked,
      updatedAt: Date.now(),
    };
    const nextMap = { ...storedRecords, [currentTrack.id]: nextRecord };
    setStoredRecords(nextMap);
    saveStoredDatapanRecords(nextMap);
    setLiveClass(cls);
    commitGameState((g) => {
      const nextCharted = new Set(g.chartedDomainIds);
      for (const d of cls.domains) nextCharted.add(d.domainId);
      const nextBridges = new Set(g.discoveredBridges);
      for (const d of cls.domains.slice(1)) {
        nextBridges.add(canonicalBridgeKey(cls.primary.domainId, d.domainId));
      }
      const ev = {
        id: `stamp-${Date.now()}`,
        label: `Stamped Origin: ${cls.primary.label}`,
        points: 85,
        timestamp: Date.now(),
      };
      return {
        ...g,
        xp: g.xp + 85,
        totalScore: g.totalScore + 85,
        chartedDomainIds: Array.from(nextCharted),
        discoveredBridges: Array.from(nextBridges),
        recentEvents: [ev, ...g.recentEvents].slice(0, 10),
      };
    });
    onNotify(
      `Stamped "${currentTrack.title}" → Origin: ${cls.primary.label} (+85 XP · ${cls.computeMs.toFixed(2)}ms)`
    );
  };

  const handleBatchClassifyLibrary = () => {
    if (audioCatalog.length === 0) {
      onNotify('No audio tracks or stems in your library yet.', 'warning');
      return;
    }
    const t0 = performance.now();
    const nextMap: Record<string, StoredStemProxyRecord> = { ...storedRecords };
    for (const track of audioCatalog) {
      const existing = nextMap[track.id];
      const cls = classifyForMixProxy({
        track,
        lockedOriginId: existing?.lockedOriginId,
      });
      nextMap[track.id] = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        format: track.format,
        isStemOrBeat: detectIsStemOrBeat(track),
        classification: cls,
        lockedOriginId: existing?.lockedOriginId,
        updatedAt: Date.now(),
      };
    }
    const totalMs = Math.max(0.1, Number((performance.now() - t0).toFixed(2)));
    setStoredRecords(nextMap);
    saveStoredDatapanRecords(nextMap);
    setBatchStats({ count: audioCatalog.length, totalMs });
    onNotify(
      `Indexed ${audioCatalog.length} tracks & stems into ≤ 3 Datapan domains in ${totalMs} ms`
    );
  };

  const handlePlayGravitationalMix = () => {
    const mixList = nearbyTracks.map((n) => n.track);
    if (mixList.length === 0) {
      onNotify('Widen the diffusion radius or choose another domain to find nearby tracks.', 'warning');
      return;
    }
    onPlayPlaylistTracks(mixList);
    onNotify(
      selectedDomain
        ? `Playing ${selectedDomain.label} Mix Proxy (${mixList.length} gravitationally matched tracks)`
        : `Playing Proxy Diffusion Mix (${mixList.length} tracks within radius ${diffusionRadius.toFixed(2)})`
    );
  };

  // Blend Game Deck Actions
  const assignDomainToBlendSlot = (
    domainId: string,
    slotOverride?: 0 | 1 | 2,
    track?: Track,
    classification?: ProxyClassification
  ) => {
    const targetIdx = slotOverride ?? activeSlotIdx;
    let resolvedTrack = track;
    let resolvedCls = classification;
    if (!resolvedTrack) {
      const candidate = indexedTracks.find(
        (e) =>
          e.classification.primary.domainId === domainId ||
          e.classification.domains.some((d) => d.domainId === domainId)
      );
      if (candidate) {
        resolvedTrack = candidate.track;
        resolvedCls = candidate.classification;
      }
    }

    setBlendSlots((prev) => {
      const next: [BlendSlotEntry | null, BlendSlotEntry | null, BlendSlotEntry | null] = [
        prev[0],
        prev[1],
        prev[2],
      ];
      next[targetIdx] = {
        slotIndex: targetIdx,
        role: targetIdx === 0 ? 'origin' : 'catalyst',
        domainId,
        track: resolvedTrack,
        classification: resolvedCls,
      };
      return next;
    });
    setActiveSlotIdx(((targetIdx + 1) % 3) as 0 | 1 | 2);
  };

  const handleAutoDraftBlend = (targetChallenge = false) => {
    const ch = gameState.activeChallenge;
    const pool = [...DATAPAN_DOMAINS];
    const originDomId =
      targetChallenge && ch.requiredOriginId
        ? ch.requiredOriginId
        : targetChallenge && ch.targetDomainIds[0]
          ? ch.targetDomainIds[0]
          : liveClass?.primary.domainId || pool[Math.floor(Math.random() * pool.length)].id;

    const secondDomId =
      targetChallenge && ch.targetDomainIds.find((id) => id !== originDomId)
        ? ch.targetDomainIds.find((id) => id !== originDomId)!
        : pool.filter((d) => d.id !== originDomId)[
            Math.floor(Math.random() * Math.max(1, pool.length - 1))
          ].id;

    const remaining = pool.filter((d) => d.id !== originDomId && d.id !== secondDomId);
    const thirdDomId = remaining[Math.floor(Math.random() * Math.max(1, remaining.length))].id;

    const pickedIds: [string, string, string] = [originDomId, secondDomId, thirdDomId];
    const usedTrackIds = new Set<string>();

    const drafted = pickedIds.map((domId, idx) => {
      const match =
        indexedTracks.find(
          (e) => !usedTrackIds.has(e.track.id) && e.classification.primary.domainId === domId
        ) ||
        indexedTracks.find(
          (e) =>
            !usedTrackIds.has(e.track.id) &&
            e.classification.domains.some((d) => d.domainId === domId)
        );
      if (match) usedTrackIds.add(match.track.id);
      return {
        slotIndex: idx as 0 | 1 | 2,
        role: idx === 0 ? ('origin' as const) : ('catalyst' as const),
        domainId: domId,
        track: match?.track,
        classification: match?.classification,
      };
    }) as [BlendSlotEntry, BlendSlotEntry, BlendSlotEntry];

    setBlendSlots(drafted);
    setActiveSlotIdx(0);
    setLastBlendResult(null);
    onNotify(
      targetChallenge
        ? `Drafted 3-domain contract blend: ${pickedIds.map((id) => getDatapanDomain(id)?.label || id).join(' + ')}`
        : `Auto-drafted 3-domain Catalyst Blend`
    );
  };

  const liveBlendPreview = useMemo(
    () => evaluateMixBlend(blendSlots, gameState.streak),
    [blendSlots, gameState.streak]
  );

  const handleIgniteBlend = () => {
    const evalResult = evaluateMixBlend(blendSlots, gameState.streak);
    if (!evalResult) {
      onNotify('Load at least Slot 1 (Strong Origin) and Slot 2 (Catalyst) to ignite a blend.', 'warning');
      return;
    }

    const filled = blendSlots.filter((s): s is BlendSlotEntry => s !== null);
    const originId = (blendSlots[0] ?? filled[0]).domainId;
    const allIds = filled.map((s) => s.domainId);
    const challengeHit = checkChallengeSatisfied(gameState.activeChallenge, originId, allIds);
    const challengeXp = challengeHit ? gameState.activeChallenge.xpBonus : 0;
    const totalXp = evalResult.xpReward + challengeXp;

    setLastBlendResult(evalResult);

    commitGameState((g) => {
      const nextCharted = new Set(g.chartedDomainIds);
      for (const id of allIds) nextCharted.add(id);

      const nextBridges = new Set(g.discoveredBridges);
      let newBridgesCount = 0;
      for (const [a, b] of evalResult.bridgePairs) {
        const key = canonicalBridgeKey(a, b);
        if (!nextBridges.has(key)) newBridgesCount += 1;
        nextBridges.add(key);
      }

      const discoveryBonus = newBridgesCount * 75;
      const nextStreak = evalResult.grade === 'C' ? 1 : g.streak + 1;
      const ev = {
        id: `blend-${Date.now()}`,
        label: challengeHit
          ? `Grade ${evalResult.grade} · ${evalResult.summary} + Contract!`
          : `Grade ${evalResult.grade} · ${evalResult.summary}`,
        points: totalXp + discoveryBonus,
        grade: evalResult.grade,
        timestamp: Date.now(),
      };

      return {
        ...g,
        xp: g.xp + totalXp + discoveryBonus,
        totalScore: g.totalScore + totalXp + discoveryBonus,
        streak: nextStreak,
        bestStreak: Math.max(g.bestStreak, nextStreak),
        blendsCompleted: g.blendsCompleted + 1,
        challengesCompleted: g.challengesCompleted + (challengeHit ? 1 : 0),
        bestBlendScore: Math.max(g.bestBlendScore, evalResult.overallScore),
        chartedDomainIds: Array.from(nextCharted),
        discoveredBridges: Array.from(nextBridges),
        activeChallenge: challengeHit
          ? generateBlendChallenge(Date.now() + g.blendsCompleted * 19, g.activeChallenge.id)
          : g.activeChallenge,
        recentEvents: [ev, ...g.recentEvents].slice(0, 10),
      };
    });

    const playableTracks = filled
      .map((s) => s.track)
      .filter((t): t is Track => Boolean(t));
    if (playableTracks.length > 0) {
      onPlayPlaylistTracks(playableTracks);
    }

    onNotify(
      challengeHit
        ? `Blend Ignited (Grade ${evalResult.grade} · ${evalResult.overallScore}%) — Contract Cleared! +${totalXp} XP`
        : `Blend Ignited (Grade ${evalResult.grade} · ${evalResult.overallScore}%) — +${totalXp} XP`
    );
  };

  const handleDomainHexClick = (dom: DatapanDomain) => {
    setSelectedDomainId((prev) => (prev === dom.id ? null : dom.id));
    if (pipelineMode === 'game') {
      assignDomainToBlendSlot(dom.id);
    }
  };

  const rankInfo = useMemo(() => getRankForXp(gameState.xp), [gameState.xp]);

  // SVG Constellation points for the 3-Slot Blend Deck
  const blendConstellation = useMemo(() => {
    const pts = blendSlots
      .map((slot) => {
        if (!slot) return null;
        const dom = getDatapanDomain(slot.domainId);
        if (!dom) return null;
        return {
          slotIndex: slot.slotIndex,
          role: slot.role,
          domain: dom,
          ...toSvgXY(dom.x, dom.y),
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
    return pts;
  }, [blendSlots]);

  // Experimentation Catalyst Arcs connecting live Strong Origin to its 2nd & 3rd domains
  const catalystArcs = useMemo(() => {
    if (!liveClass || liveClass.domains.length < 2) return [];
    const originDomain = getDatapanDomain(liveClass.primary.domainId);
    if (!originDomain) return [];
    const p0 = toSvgXY(originDomain.x, originDomain.y);
    return liveClass.domains.slice(1).flatMap((d) => {
      const target = getDatapanDomain(d.domainId);
      if (!target) return [];
      const p1 = toSvgXY(target.x, target.y);
      const mx = (p0.cx + p1.cx) / 2;
      const my = (p0.cy + p1.cy) / 2 - 26;
      return [
        {
          id: `${originDomain.id}-${target.id}`,
          path: `M ${p0.cx.toFixed(1)} ${p0.cy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p1.cx.toFixed(1)} ${p1.cy.toFixed(1)}`,
          color: target.color,
          weight: d.weight,
        },
      ];
    });
  }, [liveClass]);

  const storedCount = Object.keys(storedRecords).length;
  const activeStemProfile = liveClass?.stemProfile;
  const livePosSvg = liveClass ? toSvgXY(liveClass.x, liveClass.y) : null;
  const focusPosSvg = toSvgXY(focusCoord.x, focusCoord.y);

  return (
    <div className="space-y-5">
      {/* Top Instrument Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <div>
          <h1 className="text-lg sm:text-xl font-display font-semibold text-[#F3F4F6] tracking-tight">
            Mix Proxy · Musical Gravitation Datapan
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] mt-0.5">
            <span>Ambience ↔ Contemporary</span>
            <span aria-hidden="true">·</span>
            <span>Psychedelic ↔ Conventional</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#D1D5DB]">
              {DATAPAN_DOMAINS.length} domains / max 3 per stem
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Pipeline Mode Segmented Control */}
          <div className="inline-flex items-center bg-[#111318] border border-white/[0.08] rounded-lg p-0.5 text-xs">
            {(
              [
                ['game', 'Blend Game'],
                ['playback', 'Playback'],
                ['diffusion', 'Diffusion'],
                ['storage', 'Storage'],
                ['disassembly', 'Disassembly'],
              ] as Array<[DatapanPipelineMode | 'game', string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPipelineMode(mode)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  pipelineMode === mode
                    ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setListenerActive((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              listenerActive
                ? 'bg-[#111318] border-[#E08E45]/50 text-[#F3F4F6]'
                : 'bg-[#111318] border-white/[0.08] text-[#9CA3AF] hover:text-white'
            }`}
            title="Toggle real-time Jev-like lightspeed audio classification"
          >
            <Zap className={`w-3.5 h-3.5 ${listenerActive ? 'text-[#E08E45]' : 'text-[#6B7280]'}`} />
            <span>{listenerActive ? 'Listener Active' : 'Listener Paused'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOriginalChart((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
              showOriginalChart
                ? 'bg-[#181B22] border-[#E08E45]/60 text-[#E08E45]'
                : 'bg-[#111318] border-white/[0.08] text-[#D1D5DB] hover:text-white'
            }`}
          >
            {showOriginalChart ? 'Interactive Map' : 'Reference Chart'}
          </button>
        </div>
      </div>

      {/* Gamified Blend Telemetry HUD & Active Catalyst Contract */}
      <div className="rounded-xl bg-[#111318] border border-white/[0.08] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex items-center gap-2.5 min-w-[190px]">
            <Award className="w-4 h-4 text-[#E08E45] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-display font-semibold text-[#F3F4F6] whitespace-nowrap">
                  Lv.{rankInfo.level} {rankInfo.title}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#E08E45]">
                  {gameState.xp.toLocaleString()} XP
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#0B0C0E] overflow-hidden mt-1">
                <div
                  className="h-full rounded-full bg-[#E08E45] transition-all duration-300"
                  style={{ width: `${Math.max(4, rankInfo.progressPct)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs border-l border-white/[0.07] pl-4">
            <div>
              <div className="text-[10px] text-[#9CA3AF]">Streak</div>
              <div className="font-mono font-semibold tabular-nums text-[#F3F4F6] inline-flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#E08E45]" />
                <span>×{Math.max(1, gameState.streak)}</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#9CA3AF]">Charted</div>
              <div className="font-mono font-semibold tabular-nums text-[#F3F4F6]">
                {gameState.chartedDomainIds.length} / {DATAPAN_DOMAINS.length}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#9CA3AF]">Bridges</div>
              <div className="font-mono font-semibold tabular-nums text-[#F3F4F6]">
                {gameState.discoveredBridges.length}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#9CA3AF]">Best Blend</div>
              <div className="font-mono font-semibold tabular-nums text-[#F3F4F6]">
                {gameState.bestBlendScore > 0 ? `${gameState.bestBlendScore}%` : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Active Blend Challenge Contract */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <Target className="w-4 h-4 text-[#FDE68A] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#F3F4F6] truncate">
                {gameState.activeChallenge.title}
                <span className="ml-2 font-mono text-[11px] tabular-nums text-[#E08E45]">
                  +{gameState.activeChallenge.xpBonus} XP
                </span>
              </div>
              <div className="text-[11px] text-[#9CA3AF] truncate">
                {gameState.activeChallenge.description}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPipelineMode('game');
                handleAutoDraftBlend(true);
              }}
              className="px-2.5 py-1.5 rounded-md bg-[#E08E45] text-[#0B0C0E] text-[11px] font-semibold hover:bg-[#EB9F59] whitespace-nowrap"
            >
              Draft Contract
            </button>
            <button
              type="button"
              onClick={() => {
                commitGameState((g) => ({
                  ...g,
                  activeChallenge: generateBlendChallenge(Date.now(), g.activeChallenge.id),
                }));
              }}
              className="p-1.5 rounded-md bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
              title="New Blend Challenge"
              aria-label="New Blend Challenge"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Asymmetric Split Console: Left Parameter & 3-Domain Column + Main Dimensional Datapan Viewport */}
      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-5 items-start">
        {/* LEFT COLUMN: Jev-Like Lightspeed Listener & Strict 3-Domain Readout */}
        <div className="space-y-4">
          {/* Active Lightspeed Classification Panel */}
          <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="w-4 h-4 text-[#E08E45] shrink-0" />
                <h2 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                  Lightspeed Classifier
                </h2>
              </div>
              {liveClass && (
                <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF] whitespace-nowrap">
                  {liveClass.computeMs.toFixed(2)} ms
                </span>
              )}
            </div>

            <div className="text-xs text-[#9CA3AF] truncate">
              {currentTrack ? (
                <>
                  <span className="text-[#F3F4F6] font-medium">{currentTrack.title}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{currentTrack.artist}</span>
                </>
              ) : (
                <span>Play any song, stem, or beat to track live gravitational coordinates.</span>
              )}
            </div>

            {/* Strict <= 3 Domains Assignment (Strong Origin + Secondary + Catalyst) */}
            {liveClass ? (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>Assigned Domains ({liveClass.domains.length} / 3 max)</span>
                  <span className="font-mono tabular-nums text-[#D1D5DB]">
                    X {liveClass.x >= 0 ? '+' : ''}{liveClass.x.toFixed(2)} · Y {liveClass.y >= 0 ? '+' : ''}{liveClass.y.toFixed(2)}
                  </span>
                </div>

                <div className="space-y-2">
                  {liveClass.domains.map((dom) => {
                    const pct = Math.round(dom.weight * 100);
                    return (
                      <button
                        key={dom.domainId}
                        type="button"
                        onClick={() =>
                          setSelectedDomainId((prev) => (prev === dom.domainId ? null : dom.domainId))
                        }
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/20"
                              style={{ backgroundColor: dom.color }}
                            />
                            <span className="font-medium text-[#F3F4F6] group-hover:text-[#E08E45] transition-colors truncate">
                              {dom.label}
                            </span>
                            <span className="text-[11px] text-[#9CA3AF]">
                              {dom.role === 'origin'
                                ? 'Strong Origin'
                                : dom.role === 'secondary'
                                  ? 'Secondary'
                                  : 'Catalyst Bridge'}
                            </span>
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#F3F4F6] shrink-0">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#0B0C0E] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-150"
                            style={{
                              width: `${Math.max(4, pct)}%`,
                              backgroundColor: dom.color === '#0D1333' ? '#3B82F6' : dom.color,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Experimentation Catalyst & Rhythmic Equator Readout */}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-[11px] text-[#9CA3AF]">Experimentation Catalyst</div>
                    <div className="text-base font-mono font-semibold tabular-nums text-[#F3F4F6]">
                      {Math.round(liveClass.experimentationIndex * 100)}
                      <span className="text-xs text-[#9CA3AF] ml-1">%</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9CA3AF]">Equator Drift</div>
                    <div className="text-base font-mono font-semibold tabular-nums text-[#F3F4F6]">
                      {liveClass.equatorOffset >= 0 ? '+' : ''}
                      {liveClass.equatorOffset.toFixed(2)}
                      <span className="text-[11px] text-[#9CA3AF] ml-1">
                        {Math.abs(liveClass.equatorOffset) < 0.14
                          ? 'On Line'
                          : liveClass.equatorOffset > 0
                            ? 'Contemp'
                            : 'Ambient'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Lock / Override Strong Origin + Stamp to Database */}
                {currentTrack && (
                  <div className="pt-2 border-t border-white/[0.06] flex items-center gap-2">
                    <select
                      value={storedRecords[currentTrack.id]?.lockedOriginId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || undefined;
                        handleStampCurrentTrack(val);
                      }}
                      aria-label="Lock Strong Origin domain"
                      className="flex-1 min-w-0 rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                    >
                      <option value="">Auto Origin ({liveClass.primary.label})</option>
                      {DATAPAN_DOMAINS.map((d) => (
                        <option key={d.id} value={d.id}>
                          Lock Origin: {d.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleStampCurrentTrack()}
                      className="px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59] whitespace-nowrap shrink-0"
                    >
                      Save Stem
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#6B7280]">
                Waiting for audio signal or selected track.
              </p>
            )}
          </section>

          {/* Mode-Specific Operational Panel */}
          {pipelineMode === 'game' && (
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Gamepad2 className="w-4 h-4 text-[#E08E45] shrink-0" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    3-Domain Catalyst Blend Deck
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAutoDraftBlend(false)}
                    className="px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white"
                    title="Auto-draft 3 domains or tracks from your library"
                  >
                    Auto-Draft
                  </button>
                  {blendSlots.some(Boolean) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBlendSlots([null, null, null]);
                        setActiveSlotIdx(0);
                        setLastBlendResult(null);
                      }}
                      className="p-1 rounded bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
                      title="Clear Blend Deck"
                      aria-label="Clear Blend Deck"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-[#9CA3AF]">
                Select a slot below, then click any hexagon on the Datapan (or <strong className="text-[#D1D5DB]">+ Slot</strong> on any track) to craft a 3-domain blend anchored by 1 Strong Origin.
              </p>

              {/* 3 Blend Slots (Max 3 Domains: 1 Strong Origin + 2 Catalysts) */}
              <div className="space-y-2">
                {([0, 1, 2] as const).map((idx) => {
                  const slot = blendSlots[idx];
                  const dom = slot ? getDatapanDomain(slot.domainId) : null;
                  const isActive = activeSlotIdx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlotIdx(idx)}
                      className={`w-full rounded-lg px-3 py-2 text-left border transition-colors flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-[#181B22] border-[#E08E45]/70'
                          : 'bg-[#0B0C0E] border-white/[0.07] hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-[#E08E45] w-4 shrink-0">
                          {idx + 1}
                        </span>
                        {dom ? (
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: dom.color }}
                          />
                        ) : (
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0 border border-dashed border-white/25" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#F3F4F6] truncate">
                            {dom ? dom.label : idx === 0 ? 'Pick Strong Origin…' : 'Pick Catalyst Domain…'}
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] truncate">
                            {slot?.track
                              ? `${slot.track.title} · ${slot.track.artist}`
                              : idx === 0
                                ? 'Strong Origin (Main Anchor)'
                                : `Catalyst Bridge ${idx}`}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">
                        {idx === 0 ? 'MAIN' : 'CAT'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Live Blend Evaluation Preview */}
              {liveBlendPreview && (
                <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[#9CA3AF]">{liveBlendPreview.summary}</div>
                      <div className="text-sm font-mono font-semibold tabular-nums text-[#F3F4F6]">
                        Blend Rating {liveBlendPreview.overallScore}% · Grade{' '}
                        <span className="text-[#E08E45]">{liveBlendPreview.grade}</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#E08E45]">
                      +{liveBlendPreview.xpReward} XP
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    {(
                      [
                        ['Gravity', liveBlendPreview.gravityCohesion],
                        ['Catalyst', liveBlendPreview.catalystSpark],
                        ['Speed Sync', liveBlendPreview.speedSync],
                        ['Stem Balance', liveBlendPreview.stemBalance],
                      ] as Array<[string, number]>
                    ).map(([metric, val]) => (
                      <div key={metric} className="space-y-0.5">
                        <div className="flex justify-between text-[#9CA3AF]">
                          <span>{metric}</span>
                          <span className="font-mono tabular-nums text-[#D1D5DB]">{val}%</span>
                        </div>
                        <div className="h-1 rounded-full bg-[#181B22] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E08E45]"
                            style={{ width: `${val}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleIgniteBlend}
                disabled={!liveBlendPreview}
                className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  liveBlendPreview
                    ? 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
                    : 'bg-[#181B22] text-[#6B7280] cursor-not-allowed'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {lastBlendResult
                    ? `Ignite Again (Last: Grade ${lastBlendResult.grade})`
                    : 'Ignite Gravitational Blend'}
                </span>
              </button>

              {/* Recent Game Score Feed */}
              {gameState.recentEvents.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                    Recent Blend Log
                  </div>
                  {gameState.recentEvents.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-[#D1D5DB] truncate">{ev.label}</span>
                      <span className="font-mono tabular-nums text-[#E08E45] shrink-0">
                        +{ev.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {pipelineMode === 'disassembly' && activeStemProfile && (
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#E08E45]" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                    4-Band Stem Disassembly
                  </h3>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF]">
                  {activeStemProfile.spectralCentroidHz} Hz ·{' '}
                  {activeStemProfile.estimatedBpm ? `${Math.round(activeStemProfile.estimatedBpm)} BPM` : 'Free'}
                </span>
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    ['Sub & Bassline (20–160 Hz)', activeStemProfile.subBass, '#0D7D3E'],
                    ['Rhythm & Perc (160–700 Hz)', activeStemProfile.rhythmPerc, '#F21600'],
                    ['Harmonic & Vocal (0.7–3.2 kHz)', activeStemProfile.harmonicMid, '#FFBC00'],
                    ['Air & Psyche Texture (3.2–16 kHz)', activeStemProfile.airTexture, '#FF003B'],
                  ] as Array<[string, number, string]>
                ).map(([label, val, col]) => (
                  <div key={label}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-[#D1D5DB]">{label}</span>
                      <span className="font-mono tabular-nums text-[#F3F4F6]">
                        {Math.round(val * 100)}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#0B0C0E] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-150"
                        style={{ width: `${Math.min(100, Math.round(val * 165))}%`, backgroundColor: col }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.06] text-xs">
                <div>
                  <span className="text-[#9CA3AF] block text-[11px]">Spectral Flatness</span>
                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                    {(activeStemProfile.spectralFlatness * 100).toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="text-[#9CA3AF] block text-[11px]">Rhythmic Flux</span>
                  <span className="font-mono tabular-nums text-[#F3F4F6]">
                    {(activeStemProfile.spectralFlux * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            </section>
          )}

          {pipelineMode === 'storage' && (
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#E08E45]" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                    3-Domain Stem Database
                  </h3>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#9CA3AF]">
                  {storedCount} indexed
                </span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Stamp every track, stem, or beat with its Strong Origin plus up to 2 bridge domains for instant Mix Proxy retrieval.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleBatchClassifyLibrary}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59] transition-colors whitespace-nowrap"
                >
                  Index Library ({audioCatalog.length})
                </button>
                {storedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStoredRecords({});
                      saveStoredDatapanRecords({});
                      setBatchStats(null);
                      onNotify('Cleared local Datapan stem index.');
                    }}
                    className="p-2 rounded-lg bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
                    title="Clear stored Datapan index"
                    aria-label="Clear stored Datapan index"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {batchStats && (
                <div className="text-[11px] font-mono tabular-nums text-[#D1D5DB]">
                  Last run: {batchStats.count} items classified in {batchStats.totalMs} ms (
                  {(batchStats.totalMs / Math.max(1, batchStats.count)).toFixed(3)} ms/track)
                </div>
              )}
            </section>
          )}

          {(pipelineMode === 'playback' || pipelineMode === 'diffusion') && (
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#E08E45]" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                    Gravitational Diffusion
                  </h3>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#E08E45]">
                  r = {diffusionRadius.toFixed(2)}
                </span>
              </div>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>Tight Origin</span>
                  <span>Wide Experimental Blend</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.25}
                  step={0.05}
                  value={diffusionRadius}
                  onChange={(e) => setDiffusionRadius(Number(e.target.value))}
                  className="w-full accent-[#E08E45]"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePlayGravitationalMix}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play Proxy Mix ({nearbyTracks.length})</span>
                </button>
                {selectedDomain && (
                  <button
                    type="button"
                    onClick={() => setSelectedDomainId(null)}
                    className="px-3 py-2 rounded-lg bg-[#181B22] border border-white/10 text-xs text-[#D1D5DB] hover:text-white whitespace-nowrap"
                  >
                    Follow Live
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Color-Keyed 19-Domain Legend (matches chart order) */}
          <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-[#F3F4F6]">Domain Color Key</span>
              <span className="text-[11px] text-[#9CA3AF]">
                {pipelineMode === 'game' ? `Click → Slot ${activeSlotIdx + 1}` : 'Click to gravitate'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {DATAPAN_DOMAINS.map((dom) => {
                const active = selectedDomainId === dom.id;
                const isLiveOrigin = liveClass?.primary.domainId === dom.id;
                const isTarget = gameState.activeChallenge.targetDomainIds.includes(dom.id);
                return (
                  <button
                    key={dom.id}
                    type="button"
                    onClick={() => handleDomainHexClick(dom)}
                    className={`flex items-center gap-2 px-2 py-1 rounded text-left text-xs transition-colors ${
                      active
                        ? 'bg-[#E08E45]/20 text-white font-semibold'
                        : isTarget
                          ? 'bg-[#FDE68A]/10 text-[#F3F4F6] hover:bg-[#FDE68A]/15'
                          : 'text-[#D1D5DB] hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0 border"
                      style={{
                        backgroundColor: dom.color,
                        borderColor: dom.strokeColor || 'rgba(255,255,255,0.22)',
                      }}
                    />
                    <span className="truncate">{dom.label}</span>
                    {isLiveOrigin ? (
                      <span className="ml-auto font-mono text-[10px] text-[#E08E45] shrink-0">
                        Main
                      </span>
                    ) : isTarget ? (
                      <span className="ml-auto font-mono text-[10px] text-[#FDE68A] shrink-0">
                        Goal
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* MAIN VIEWPORT: Interactive Musical Gravitation Datapan Sphere + Nearby Orbit Lists */}
        <div className="space-y-5 min-w-0">
          <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
                <Compass className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span className="text-[#F3F4F6] font-medium">
                  {selectedDomain
                    ? `Orbiting ${selectedDomain.label} (${selectedDomain.x >= 0 ? '+' : ''}${selectedDomain.x.toFixed(2)}, ${selectedDomain.y >= 0 ? '+' : ''}${selectedDomain.y.toFixed(2)})`
                    : liveClass
                      ? `Live Tracking · Origin: ${liveClass.primary.label}`
                      : 'Dimensional Sphere'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {multiuserNodes.length} multiuser nodes
                </span>
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Experimentation bridges distant domains across the Rhythmic Equator
              </div>
            </div>

            {showOriginalChart ? (
              <div className="w-full rounded-lg bg-[#0B0C0E] border border-white/[0.06] overflow-hidden flex items-center justify-center p-3">
                {!chartImgBroken ? (
                  <img
                    src={CHART_REFERENCE_URL}
                    alt="Original Musical Gravitation Datapan reference chart"
                    referrerPolicy="no-referrer"
                    onError={() => setChartImgBroken(true)}
                    className="max-h-[520px] w-auto object-contain rounded"
                  />
                ) : (
                  <div className="py-16 text-center text-xs text-[#9CA3AF]">
                    Original chart preview unavailable — switch back to Interactive Map.
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full rounded-lg bg-[#070A12] border border-white/[0.07] overflow-hidden relative flex items-center justify-center p-2 sm:p-4">
                <svg
                  viewBox="0 0 560 560"
                  className="w-full max-w-[560px] h-auto select-none cursor-crosshair"
                  role="img"
                  aria-label="Interactive Musical Gravitation Datapan dimensional sphere"
                >
                  <defs>
                    <radialGradient id="datapanSphereGrad" cx="46%" cy="42%" r="58%">
                      <stop offset="0%" stopColor="#1456D1" stopOpacity="0.95" />
                      <stop offset="68%" stopColor="#0D42B0" stopOpacity="0.92" />
                      <stop offset="100%" stopColor="#08286E" stopOpacity="0.96" />
                    </radialGradient>
                    <radialGradient id="diffusionRingGrad" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#E08E45" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#E08E45" stopOpacity="0.02" />
                    </radialGradient>
                  </defs>

                  {/* Outer coordinate guide rings */}
                  <circle
                    cx="280"
                    cy="280"
                    r="232"
                    fill="url(#datapanSphereGrad)"
                    stroke="#60A5FA"
                    strokeOpacity="0.45"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="280"
                    cy="280"
                    r="156"
                    fill="none"
                    stroke="rgba(255,255,255,0.10)"
                    strokeDasharray="3 5"
                  />
                  <circle
                    cx="280"
                    cy="280"
                    r="82"
                    fill="none"
                    stroke="rgba(255,255,255,0.10)"
                    strokeDasharray="3 5"
                  />

                  {/* Tilted Conceptual Axis: CONTEMPORARY (top) <-> AMBIENCE (bottom) */}
                  <line
                    x1="252"
                    y1="44"
                    x2="308"
                    y2="516"
                    stroke="#0B0C0E"
                    strokeWidth="2.4"
                    strokeDasharray="7 5"
                    strokeOpacity="0.88"
                  />

                  {/* Rhythmic Equator Line */}
                  <line
                    x1="56"
                    y1="336"
                    x2="504"
                    y2="220"
                    stroke="#0B0C0E"
                    strokeWidth="3"
                    strokeDasharray="48 18"
                    strokeOpacity="0.85"
                  />

                  {/* Axis Labels */}
                  <text
                    x="274"
                    y="28"
                    textAnchor="middle"
                    className="fill-[#F3F4F6] text-[13px] font-display font-bold tracking-wider"
                  >
                    CONTEMPORARY
                  </text>
                  <text
                    x="294"
                    y="546"
                    textAnchor="middle"
                    className="fill-[#F3F4F6] text-[13px] font-display font-bold tracking-wider"
                  >
                    AMBIENCE
                  </text>
                  <text
                    x="62"
                    y="122"
                    textAnchor="start"
                    className="fill-[#E5E7EB] text-[12px] font-display font-semibold tracking-wider"
                  >
                    PSYCHEDELIC
                  </text>
                  <text
                    x="498"
                    y="472"
                    textAnchor="end"
                    className="fill-[#E5E7EB] text-[12px] font-display font-semibold tracking-wider"
                  >
                    CONVENTIONAL
                  </text>
                  <text
                    x="474"
                    y="204"
                    textAnchor="end"
                    className="fill-[#FDE68A] text-[10px] font-mono font-semibold tracking-wider"
                  >
                    RHYTHMIC EQUATOR
                  </text>

                  {/* Diffusion Radius Ring around Active Focal Coordinate */}
                  <circle
                    cx={focusPosSvg.cx}
                    cy={focusPosSvg.cy}
                    r={Math.min(220, diffusionRadius * 212)}
                    fill="url(#diffusionRingGrad)"
                    stroke="#E08E45"
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                    strokeDasharray="4 4"
                  />

                  {/* Disco Bridge Twin (from chart's dual yellow hexagons) */}
                  {DATAPAN_DOMAINS.filter((d) => d.bridgeCoord).map((d) => {
                    const p1 = toSvgXY(d.x, d.y);
                    const p2 = toSvgXY(d.bridgeCoord!.x, d.bridgeCoord!.y);
                    return (
                      <g key={`${d.id}-bridge`}>
                        <line
                          x1={p1.cx}
                          y1={p1.cy}
                          x2={p2.cx}
                          y2={p2.cy}
                          stroke={d.color}
                          strokeOpacity="0.4"
                          strokeDasharray="3 4"
                          strokeWidth="1.2"
                        />
                        <polygon
                          points={hexPoints(p2.cx, p2.cy, 20)}
                          fill={d.color}
                          fillOpacity="0.78"
                          stroke="#0B0C0E"
                          strokeWidth="1.3"
                          className="cursor-pointer"
                          onClick={() => handleDomainHexClick(d)}
                        />
                        <text
                          x={p2.cx}
                          y={p2.cy + 3}
                          textAnchor="middle"
                          className="pointer-events-none text-[8px] font-mono font-bold"
                          fill={getContrastText(d.color)}
                        >
                          DISCO
                        </text>
                      </g>
                    );
                  })}

                  {/* Experimentation Catalyst Arcs (Origin -> 2nd / 3rd Domain) */}
                  {catalystArcs.map((arc) => (
                    <path
                      key={arc.id}
                      d={arc.path}
                      fill="none"
                      stroke="#FDE68A"
                      strokeWidth={1.6 + arc.weight * 2.2}
                      strokeOpacity="0.88"
                      strokeDasharray="5 3"
                    />
                  ))}

                  {/* 3-Slot Blend Deck Constellation Triangle */}
                  {blendConstellation.length >= 2 && (
                    <g className="pointer-events-none">
                      {blendConstellation.length === 3 && (
                        <polygon
                          points={blendConstellation
                            .map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`)
                            .join(' ')}
                          fill="#E08E45"
                          fillOpacity="0.16"
                          stroke="#E08E45"
                          strokeWidth="2.2"
                        />
                      )}
                      {blendConstellation.length === 2 && (
                        <line
                          x1={blendConstellation[0].cx}
                          y1={blendConstellation[0].cy}
                          x2={blendConstellation[1].cx}
                          y2={blendConstellation[1].cy}
                          stroke="#E08E45"
                          strokeWidth="2.4"
                        />
                      )}
                    </g>
                  )}

                  {/* 19 Color-Keyed Genre Hexagons */}
                  {DATAPAN_DOMAINS.map((dom) => {
                    const { cx, cy } = toSvgXY(dom.x, dom.y);
                    const isSelected = selectedDomainId === dom.id;
                    const assigned = liveClass?.domains.find((d) => d.domainId === dom.id);
                    const isChallengeTarget = gameState.activeChallenge.targetDomainIds.includes(
                      dom.id
                    );
                    const isCharted = gameState.chartedDomainIds.includes(dom.id);
                    const slotMatch = blendSlots.find((s) => s?.domainId === dom.id);
                    const r = isSelected ? 27 : assigned?.role === 'origin' ? 26 : 22;
                    return (
                      <g
                        key={dom.id}
                        className="cursor-pointer transition-transform duration-150"
                        onClick={() => handleDomainHexClick(dom)}
                      >
                        {isChallengeTarget && (
                          <polygon
                            points={hexPoints(cx, cy, r + 5)}
                            fill="none"
                            stroke="#FDE68A"
                            strokeWidth="1.8"
                            strokeDasharray="4 3"
                          />
                        )}
                        <polygon
                          points={hexPoints(cx, cy, r)}
                          fill={dom.color}
                          stroke={
                            isSelected || assigned?.role === 'origin' || slotMatch
                              ? '#FFFFFF'
                              : isCharted
                                ? '#E5E7EB'
                                : dom.strokeColor || '#0B0C0E'
                          }
                          strokeWidth={
                            isSelected || assigned?.role === 'origin' || slotMatch
                              ? 2.6
                              : isCharted
                                ? 1.8
                                : 1.4
                          }
                        />
                        <text
                          x={cx}
                          y={cy + 3}
                          textAnchor="middle"
                          fill={getContrastText(dom.color)}
                          className="pointer-events-none text-[8px] font-mono font-bold tracking-tight"
                        >
                          {dom.label.length > 9 ? dom.label.slice(0, 8) : dom.label}
                        </text>
                        {assigned && (
                          <text
                            x={cx}
                            y={cy + 13}
                            textAnchor="middle"
                            fill={getContrastText(dom.color)}
                            className="pointer-events-none text-[7px] font-mono tabular-nums opacity-90"
                          >
                            {Math.round(assigned.weight * 100)}%
                          </text>
                        )}
                        {slotMatch && (
                          <g className="pointer-events-none">
                            <circle
                              cx={cx + r - 3}
                              cy={cy - r + 5}
                              r="7"
                              fill="#E08E45"
                              stroke="#0B0C0E"
                              strokeWidth="1.4"
                            />
                            <text
                              x={cx + r - 3}
                              y={cy - r + 8}
                              textAnchor="middle"
                              fill="#0B0C0E"
                              className="text-[8px] font-mono font-bold"
                            >
                              {slotMatch.slotIndex + 1}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Multiuser Proxy Nodes (Live Users & Jam Rooms in Dimensional Space) */}
                  {multiuserNodes.map((node) => {
                    const { cx, cy } = toSvgXY(node.x, node.y);
                    return (
                      <g
                        key={node.id}
                        className="cursor-pointer"
                        onClick={() => {
                          if (node.jam) {
                            onSelectJam(node.jam.id);
                            onNotify(`Entered Jam "${node.jam.title}" (${node.originLabel} orbit)`);
                          } else if (node.profile) {
                            onOpenProxyRoom(node.profile);
                          }
                        }}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={node.kind === 'jam' ? 8 : 6}
                          fill={node.kind === 'jam' ? '#E08E45' : '#38BDF8'}
                          stroke="#0B0C0E"
                          strokeWidth="1.5"
                        />
                        <title>
                          {node.label} — {node.subtitle} ({node.originLabel})
                        </title>
                      </g>
                    );
                  })}

                  {/* Live Jev Listener Drift Trail */}
                  {liveTrail.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#FFFFFF"
                      strokeOpacity="0.65"
                      strokeWidth="1.5"
                      points={liveTrail
                        .map((pt) => {
                          const p = toSvgXY(pt.x, pt.y);
                          return `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`;
                        })
                        .join(' ')}
                    />
                  )}

                  {/* Live Listener Crosshair Reticle */}
                  {livePosSvg && (
                    <g className="pointer-events-none">
                      <circle
                        cx={livePosSvg.cx}
                        cy={livePosSvg.cy}
                        r="11"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <line
                        x1={livePosSvg.cx - 16}
                        y1={livePosSvg.cy}
                        x2={livePosSvg.cx + 16}
                        y2={livePosSvg.cy}
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                      <line
                        x1={livePosSvg.cx}
                        y1={livePosSvg.cy - 16}
                        x2={livePosSvg.cx}
                        y2={livePosSvg.cy + 16}
                        stroke="#FFFFFF"
                        strokeWidth="1.2"
                      />
                      <circle cx={livePosSvg.cx} cy={livePosSvg.cy} r="3" fill="#E08E45" />
                    </g>
                  )}
                </svg>
              </div>
            )}
          </section>

          {/* Bottom Split: Nearby Gravitational Tracks/Stems + Active Multiuser Orbits */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Nearby Tracks & Stems in This Gravitational Zone */}
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#E08E45] shrink-0" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    {selectedDomain
                      ? `${selectedDomain.label} Gravitational Orbit`
                      : 'Nearby Mix Proxy Tracks'}
                  </h3>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#9CA3AF] shrink-0">
                  {nearbyTracks.length}
                </span>
              </div>

              {nearbyTracks.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-6 text-center">
                  No tracks inside this radius yet — widen Diffusion or add songs to your Library.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                  {nearbyTracks.slice(0, 18).map(({ track, classification, dist }) => (
                    <div
                      key={track.id}
                      className="py-2 flex items-center justify-between gap-3 group"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrack(
                            track,
                            nearbyTracks.map((n) => n.track)
                          )
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="text-xs font-medium text-[#F3F4F6] group-hover:text-[#E08E45] truncate transition-colors">
                          {track.title}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] truncate">
                          {track.artist}
                          <span className="mx-1 text-[#4B5563]" aria-hidden="true">·</span>
                          {classification.domains
                            .map((d) => `${d.label} ${Math.round(d.weight * 100)}%`)
                            .join(' / ')}
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPipelineMode('game');
                            assignDomainToBlendSlot(
                              classification.primary.domainId,
                              undefined,
                              track,
                              classification
                            );
                          }}
                          className="px-2 py-0.5 rounded bg-[#181B22] border border-white/10 text-[10px] text-[#D1D5DB] hover:text-white hover:border-[#E08E45] inline-flex items-center gap-1"
                          title={`Load into Blend Slot ${activeSlotIdx + 1}`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Slot {activeSlotIdx + 1}</span>
                        </button>
                        <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
                          Δ{dist.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Multiuser Proxy Rooms & Jams Positioned by Musical Gravity */}
            <section className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Users className="w-4 h-4 text-[#E08E45] shrink-0" />
                  <h3 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    Multiuser Proxy Orbits
                  </h3>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#9CA3AF] shrink-0">
                  {multiuserNodes.length} active
                </span>
              </div>

              {multiuserNodes.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#6B7280] space-y-2">
                  <Radio className="w-5 h-5 mx-auto text-[#4B5563]" />
                  <p>
                    Online listeners and live Jams automatically cluster here by their current musical coordinates.
                  </p>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                  {multiuserNodes
                    .slice()
                    .sort(
                      (a, b) =>
                        datapanDistance(a, focusCoord) - datapanDistance(b, focusCoord)
                    )
                    .map((node) => {
                      const d = datapanDistance(node, focusCoord);
                      return (
                        <div
                          key={node.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: node.originColor }}
                              />
                              <span className="text-xs font-medium text-[#F3F4F6] truncate">
                                {node.label}
                              </span>
                              <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">
                                {node.kind === 'jam' ? 'Jam' : 'Room'}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#9CA3AF] truncate pl-4">
                              {node.subtitle} · {node.originLabel}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              commitGameState((g) => ({
                                ...g,
                                xp: g.xp + 180,
                                totalScore: g.totalScore + 180,
                                recentEvents: [
                                  {
                                    id: `orbit-${Date.now()}`,
                                    label: `Multiuser Orbit Link: ${node.label}`,
                                    points: 180,
                                    timestamp: Date.now(),
                                  },
                                  ...g.recentEvents,
                                ].slice(0, 10),
                              }));
                              if (node.jam) {
                                onSelectJam(node.jam.id);
                              } else if (node.profile) {
                                onOpenProxyRoom(node.profile);
                              }
                            }}
                            className="px-2.5 py-1 rounded-md bg-[#181B22] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-white hover:border-[#E08E45] whitespace-nowrap shrink-0"
                          >
                            {node.kind === 'jam' ? 'Join' : 'Peek'} · Δ{d.toFixed(2)}
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
