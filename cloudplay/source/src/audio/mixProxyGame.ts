import { Track } from '../sources/types';
import {
  DATAPAN_DOMAINS,
  datapanDistance,
  DatapanDomain,
  getDatapanDomain,
  ProxyClassification,
} from './mixProxyDatapan';

export type BlendGrade = 'S' | 'A' | 'B' | 'C';

export interface BlendSlotEntry {
  slotIndex: 0 | 1 | 2;
  role: 'origin' | 'catalyst';
  domainId: string;
  track?: Track;
  classification?: ProxyClassification;
}

export interface BlendEvaluation {
  overallScore: number; // 0..100
  grade: BlendGrade;
  gravityCohesion: number; // 0..100
  catalystSpark: number; // 0..100
  speedSync: number; // 0..100
  stemBalance: number; // 0..100
  equatorCrossed: boolean;
  axesBridged: number; // 0..2
  xpReward: number;
  summary: string;
  bridgePairs: Array<[string, string]>;
}

export type ChallengeKind = 'equator-cross' | 'origin-trio' | 'axis-bridge' | 'gravity-lock';

export interface BlendChallenge {
  id: string;
  kind: ChallengeKind;
  title: string;
  description: string;
  targetDomainIds: string[];
  requiredOriginId?: string;
  xpBonus: number;
}

export interface MixProxyGameEvent {
  id: string;
  label: string;
  points: number;
  grade?: BlendGrade;
  timestamp: number;
}

export interface MixProxyGameState {
  xp: number;
  totalScore: number;
  streak: number;
  bestStreak: number;
  blendsCompleted: number;
  challengesCompleted: number;
  bestBlendScore: number;
  chartedDomainIds: string[];
  discoveredBridges: string[]; // canonical "domainA::domainB"
  activeChallenge: BlendChallenge;
  recentEvents: MixProxyGameEvent[];
}

export interface RankTier {
  level: number;
  title: string;
  minXp: number;
  nextXp: number | null;
}

const GAME_STORAGE_KEY = 'cloudplay_mix_proxy_game_v1';

export const RANK_TIERS: RankTier[] = [
  { level: 1, title: 'Signal Scout', minXp: 0, nextXp: 400 },
  { level: 2, title: 'Equator Tuner', minXp: 400, nextXp: 1100 },
  { level: 3, title: 'Catalyst Mixer', minXp: 1100, nextXp: 2300 },
  { level: 4, title: 'Gravity Weaver', minXp: 2300, nextXp: 4200 },
  { level: 5, title: 'Datapan Architect', minXp: 4200, nextXp: 7000 },
  { level: 6, title: 'Lightspeed Alchemist', minXp: 7000, nextXp: null },
];

export function getRankForXp(xp: number): RankTier & { progressPct: number } {
  let current = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (xp >= tier.minXp) current = tier;
  }
  if (current.nextXp === null) {
    return { ...current, progressPct: 100 };
  }
  const span = Math.max(1, current.nextXp - current.minXp);
  const progressPct = Math.max(0, Math.min(100, Math.round(((xp - current.minXp) / span) * 100)));
  return { ...current, progressPct };
}

export function canonicalBridgeKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function isAboveEquator(d: DatapanDomain): boolean {
  const equatorY = 0.275 * d.x;
  return d.y >= equatorY;
}

function pickFrom<T>(arr: readonly T[], seed: number): T {
  const idx = Math.abs(Math.floor(seed)) % arr.length;
  return arr[idx];
}

export function generateBlendChallenge(seed = Date.now(), excludeId?: string): BlendChallenge {
  const above = DATAPAN_DOMAINS.filter(isAboveEquator);
  const below = DATAPAN_DOMAINS.filter((d) => !isAboveEquator(d));
  const psych = DATAPAN_DOMAINS.filter((d) => d.x < -0.15);
  const conv = DATAPAN_DOMAINS.filter((d) => d.x > 0.15);

  const kinds: ChallengeKind[] = ['equator-cross', 'origin-trio', 'axis-bridge', 'gravity-lock'];
  const kind = pickFrom(kinds, seed + (excludeId ? 3 : 0));

  if (kind === 'equator-cross') {
    const a = pickFrom(above, seed * 7 + 1);
    const b = pickFrom(below, seed * 13 + 5);
    return {
      id: `eq-${a.id}-${b.id}-${seed % 997}`,
      kind,
      title: `Equator Crossing: ${a.label} × ${b.label}`,
      description: `Blend ${a.label} (upper orbit) with ${b.label} (lower orbit) across the Rhythmic Equator.`,
      targetDomainIds: [a.id, b.id],
      xpBonus: 420,
    };
  }

  if (kind === 'origin-trio') {
    const origin = pickFrom(DATAPAN_DOMAINS, seed * 11 + 3);
    const catalysts = DATAPAN_DOMAINS.filter((d) => d.id !== origin.id);
    const c1 = pickFrom(catalysts, seed * 17 + 2);
    return {
      id: `trio-${origin.id}-${c1.id}-${seed % 997}`,
      kind,
      title: `Origin Alchemy: ${origin.label} + ${c1.label}`,
      description: `Lock ${origin.label} as Strong Origin (Slot 1) and spark a catalyst link with ${c1.label}.`,
      targetDomainIds: [origin.id, c1.id],
      requiredOriginId: origin.id,
      xpBonus: 480,
    };
  }

  if (kind === 'axis-bridge') {
    const p = pickFrom(psych, seed * 19 + 4);
    const c = pickFrom(conv, seed * 23 + 7);
    return {
      id: `axis-${p.id}-${c.id}-${seed % 997}`,
      kind,
      title: `Hemisphere Catalyst: ${p.label} ↔ ${c.label}`,
      description: `Unite Psychedelic (${p.label}) and Conventional (${c.label}) through experimentation.`,
      targetDomainIds: [p.id, c.id],
      xpBonus: 520,
    };
  }

  // gravity-lock
  const anchor = pickFrom(DATAPAN_DOMAINS, seed * 29 + 11);
  const neighbors = DATAPAN_DOMAINS.filter((d) => d.id !== anchor.id)
    .sort((a, b) => datapanDistance(a, anchor) - datapanDistance(b, anchor))
    .slice(0, 3);
  const partner = pickFrom(neighbors, seed * 5 + 1);
  return {
    id: `lock-${anchor.id}-${partner.id}-${seed % 997}`,
    kind,
    title: `Gravity Lock: ${anchor.label} · ${partner.label}`,
    description: `Form a tight gravitational cluster anchoring ${anchor.label} with neighbor ${partner.label}.`,
    targetDomainIds: [anchor.id, partner.id],
    requiredOriginId: anchor.id,
    xpBonus: 360,
  };
}

export function createInitialGameState(): MixProxyGameState {
  return {
    xp: 0,
    totalScore: 0,
    streak: 0,
    bestStreak: 0,
    blendsCompleted: 0,
    challengesCompleted: 0,
    bestBlendScore: 0,
    chartedDomainIds: [],
    discoveredBridges: [],
    activeChallenge: generateBlendChallenge(42),
    recentEvents: [],
  };
}

export function loadMixProxyGameState(): MixProxyGameState {
  try {
    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    if (!raw) return createInitialGameState();
    const parsed = JSON.parse(raw) as Partial<MixProxyGameState>;
    const base = createInitialGameState();
    return {
      ...base,
      ...parsed,
      chartedDomainIds: Array.isArray(parsed.chartedDomainIds) ? parsed.chartedDomainIds : [],
      discoveredBridges: Array.isArray(parsed.discoveredBridges) ? parsed.discoveredBridges : [],
      recentEvents: Array.isArray(parsed.recentEvents) ? parsed.recentEvents.slice(0, 12) : [],
      activeChallenge:
        parsed.activeChallenge && Array.isArray(parsed.activeChallenge.targetDomainIds)
          ? parsed.activeChallenge
          : base.activeChallenge,
    };
  } catch {
    return createInitialGameState();
  }
}

export function saveMixProxyGameState(state: MixProxyGameState): void {
  try {
    localStorage.setItem(GAME_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Evaluates a 2-to-3 slot Mix Proxy Blend (1 Strong Origin + 1..2 Catalyst Domains/Tracks)
 * across Gravity Cohesion, Speed Sync, Experimentation Catalyst Spark, and 4-Band Stem Balance.
 */
export function evaluateMixBlend(
  slots: Array<BlendSlotEntry | null>,
  streak: number
): BlendEvaluation | null {
  const filled = slots.filter((s): s is BlendSlotEntry => s !== null);
  if (filled.length < 2) return null;

  const originSlot = slots[0] ?? filled[0];
  const originDom = getDatapanDomain(originSlot.domainId);
  if (!originDom) return null;

  const resolvedDomains = filled
    .map((s) => getDatapanDomain(s.domainId))
    .filter((d): d is DatapanDomain => Boolean(d));
  if (resolvedDomains.length < 2) return null;

  const uniqueIds = Array.from(new Set(resolvedDomains.map((d) => d.id)));
  const catalysts = resolvedDomains.slice(1);

  // 1. Gravity Cohesion: optimal blend balances gravitational anchor without collapsing into identical clones
  const dists = catalysts.map((c) => datapanDistance(originDom, c));
  const avgDist = dists.reduce((a, b) => a + b, 0) / Math.max(1, dists.length);
  const gravityCohesion = Math.round(
    Math.max(38, Math.min(100, 100 - Math.abs(avgDist - 0.56) * 58))
  );

  // 2. Speed Sync: BPM alignment (including half-time / double-time harmonic ratios)
  const bpms = filled.map((s) => {
    const dom = getDatapanDomain(s.domainId);
    const liveBpm = s.classification?.stemProfile.estimatedBpm;
    if (liveBpm && liveBpm > 40) return liveBpm;
    return dom ? dom.bpmCenter : 120;
  });
  const baseBpm = bpms[0];
  const bpmCompatList = bpms.slice(1).map((b) => {
    const direct = Math.abs(b - baseBpm);
    const half = Math.abs(b * 2 - baseBpm);
    const dbl = Math.abs(b * 0.5 - baseBpm);
    const bestDiff = Math.min(direct, half, dbl);
    return Math.max(30, 100 - bestDiff * 1.55);
  });
  const speedSync = Math.round(
    bpmCompatList.reduce((a, b) => a + b, 0) / Math.max(1, bpmCompatList.length)
  );

  // 3. Experimentation Catalyst Spark: rewards bridging distinct categories, crossing equator, or spanning axes
  const equatorSides = new Set(resolvedDomains.map(isAboveEquator));
  const equatorCrossed = equatorSides.size > 1;
  const spansPsychConv =
    resolvedDomains.some((d) => d.x < -0.1) && resolvedDomains.some((d) => d.x > 0.1);
  const spansAmbCont =
    resolvedDomains.some((d) => d.y < -0.1) && resolvedDomains.some((d) => d.y > 0.1);
  const axesBridged = (spansPsychConv ? 1 : 0) + (spansAmbCont ? 1 : 0);

  const diversityBonus = uniqueIds.length === 3 ? 28 : uniqueIds.length === 2 ? 16 : 0;
  const sparkRaw =
    40 +
    diversityBonus +
    (equatorCrossed ? 18 : 0) +
    axesBridged * 10 +
    Math.min(14, avgDist * 14);
  const catalystSpark = Math.round(Math.max(25, Math.min(100, sparkRaw)));

  // 4. 4-Band Stem Balance: combining complementary sub/rhythm/mid/air profiles
  let sub = 0;
  let rhy = 0;
  let mid = 0;
  let air = 0;
  for (const s of filled) {
    const p = s.classification?.stemProfile ?? getDatapanDomain(s.domainId)?.acousticProfile;
    if (!p) continue;
    sub += p.subBass;
    rhy += p.rhythmPerc;
    mid += p.harmonicMid;
    air += p.airTexture;
  }
  const n = filled.length;
  const bands = [sub / n, rhy / n, mid / n, air / n];
  const meanBand = bands.reduce((a, b) => a + b, 0) / 4;
  const variance =
    bands.reduce((acc, v) => acc + (v - meanBand) * (v - meanBand), 0) / 4;
  const stemBalance = Math.round(Math.max(45, Math.min(100, 96 - Math.sqrt(variance) * 145)));

  const overallScore = Math.round(
    gravityCohesion * 0.27 +
      catalystSpark * 0.31 +
      speedSync * 0.22 +
      stemBalance * 0.2
  );

  const grade: BlendGrade =
    overallScore >= 86 ? 'S' : overallScore >= 74 ? 'A' : overallScore >= 60 ? 'B' : 'C';

  const multiplier = 1 + Math.min(7, streak) * 0.25;
  const baseXp =
    grade === 'S' ? 260 : grade === 'A' ? 190 : grade === 'B' ? 130 : 80;
  const xpReward = Math.round(
    (baseXp + (equatorCrossed ? 60 : 0) + (uniqueIds.length === 3 ? 45 : 0)) * multiplier
  );

  const bridgePairs: Array<[string, string]> = [];
  for (const cat of catalysts) {
    if (cat.id !== originDom.id) {
      bridgePairs.push([originDom.id, cat.id]);
    }
  }

  let summary = `${originDom.label} anchored blend`;
  if (equatorCrossed && axesBridged >= 1) {
    summary = `Catalyst Equator Bridge from ${originDom.label}`;
  } else if (uniqueIds.length === 3) {
    summary = `Full 3-Domain ${originDom.label} Fusion`;
  } else if (avgDist < 0.45) {
    summary = `Tight Gravitational Sync around ${originDom.label}`;
  }

  return {
    overallScore,
    grade,
    gravityCohesion,
    catalystSpark,
    speedSync,
    stemBalance,
    equatorCrossed,
    axesBridged,
    xpReward,
    summary,
    bridgePairs,
  };
}

/** Checks if a set of domains (with index 0 as Strong Origin) completes the active Blend Challenge. */
export function checkChallengeSatisfied(
  challenge: BlendChallenge,
  originDomainId: string,
  allDomainIds: string[]
): boolean {
  const present = new Set(allDomainIds);
  if (challenge.requiredOriginId && originDomainId !== challenge.requiredOriginId) {
    return false;
  }
  return challenge.targetDomainIds.every((id) => present.has(id));
}

/** Evaluates a live track-to-track transition for automatic playback gamification. */
export function evaluateLiveTransition(
  prev: ProxyClassification,
  next: ProxyClassification,
  streak: number
): { points: number; label: string; keepStreak: boolean; bridgeKey?: string } {
  const dist = datapanDistance(prev, next);
  const shared = prev.domains.some((d) =>
    next.domains.some((n) => n.domainId === d.domainId)
  );
  const prevOrigin = getDatapanDomain(prev.primary.domainId);
  const nextOrigin = getDatapanDomain(next.primary.domainId);
  const equatorCross =
    prevOrigin && nextOrigin ? isAboveEquator(prevOrigin) !== isAboveEquator(nextOrigin) : false;

  const mult = 1 + Math.min(7, streak) * 0.2;

  if (prev.primary.domainId !== next.primary.domainId && equatorCross) {
    return {
      points: Math.round(210 * mult),
      label: `Equator Catalyst: ${prev.primary.label} → ${next.primary.label}`,
      keepStreak: true,
      bridgeKey: canonicalBridgeKey(prev.primary.domainId, next.primary.domainId),
    };
  }

  if (shared || dist <= 0.62) {
    return {
      points: Math.round(125 * mult),
      label: `Gravity Sync: ${prev.primary.label} → ${next.primary.label}`,
      keepStreak: true,
      bridgeKey:
        prev.primary.domainId !== next.primary.domainId
          ? canonicalBridgeKey(prev.primary.domainId, next.primary.domainId)
          : undefined,
    };
  }

  if (next.experimentationIndex >= 0.45) {
    return {
      points: Math.round(150 * mult),
      label: `Experimental Leap → ${next.primary.label}`,
      keepStreak: true,
      bridgeKey: canonicalBridgeKey(prev.primary.domainId, next.primary.domainId),
    };
  }

  return {
    points: 45,
    label: `New Orbit: ${next.primary.label}`,
    keepStreak: false,
  };
}
