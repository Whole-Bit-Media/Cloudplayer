import { SourceCategory, Track } from './types';

export interface SourceVisualMeta {
  shortLabel: string;
  originTag: string;
  dotColor: string;
  badgeClass: string;
}

const SOURCE_META_BY_ID: Record<string, SourceVisualMeta> = {
  local: {
    shortLabel: 'Local',
    originTag: 'Local Drive',
    dotColor: '#E08E45',
    badgeClass: 'bg-[#E08E45]/15 text-[#F5CFA0] border-[#E08E45]/35',
  },
  studio: {
    shortLabel: 'Studio',
    originTag: 'Built-In PCM',
    dotColor: '#A78BFA',
    badgeClass: 'bg-violet-500/15 text-violet-200 border-violet-400/35',
  },
  youtube: {
    shortLabel: 'YouTube',
    originTag: 'YouTube',
    dotColor: '#EF4444',
    badgeClass: 'bg-red-500/15 text-red-200 border-red-400/35',
  },
  soundcloud: {
    shortLabel: 'SoundCloud',
    originTag: 'SoundCloud',
    dotColor: '#FF5500',
    badgeClass: 'bg-[#FF5500]/15 text-[#FF9966] border-[#FF5500]/40',
  },
  'bandcamp-local': {
    shortLabel: 'Bandcamp',
    originTag: 'Bandcamp',
    dotColor: '#22D3EE',
    badgeClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
  },
  audius: {
    shortLabel: 'Audius',
    originTag: 'Live Cloud',
    dotColor: '#C084FC',
    badgeClass: 'bg-purple-500/15 text-purple-200 border-purple-400/35',
  },
  radio: {
    shortLabel: 'Radio',
    originTag: 'Live Radio',
    dotColor: '#10B981',
    badgeClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
  },
  'internet-archive': {
    shortLabel: 'Archive',
    originTag: 'Archive.org',
    dotColor: '#F59E0B',
    badgeClass: 'bg-amber-500/15 text-amber-200 border-amber-400/35',
  },
  podcasts: {
    shortLabel: 'Podcast',
    originTag: 'RSS Feed',
    dotColor: '#EC4899',
    badgeClass: 'bg-pink-500/15 text-pink-200 border-pink-400/35',
  },
  subsonic: {
    shortLabel: 'Navidrome',
    originTag: 'Self-Hosted',
    dotColor: '#38BDF8',
    badgeClass: 'bg-sky-500/15 text-sky-200 border-sky-400/35',
  },
  jellyfin: {
    shortLabel: 'Jellyfin',
    originTag: 'Self-Hosted',
    dotColor: '#818CF8',
    badgeClass: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/35',
  },
  plex: {
    shortLabel: 'Plex',
    originTag: 'Self-Hosted',
    dotColor: '#EAB308',
    badgeClass: 'bg-yellow-500/15 text-yellow-200 border-yellow-400/35',
  },
  gdrive: {
    shortLabel: 'Google Drive',
    originTag: 'Cloud Drive',
    dotColor: '#60A5FA',
    badgeClass: 'bg-blue-500/15 text-blue-200 border-blue-400/35',
  },
  dropbox: {
    shortLabel: 'Dropbox',
    originTag: 'Cloud Drive',
    dotColor: '#3B82F6',
    badgeClass: 'bg-blue-500/15 text-blue-200 border-blue-400/35',
  },
};

export function getSourceVisualMeta(
  sourceId?: string | null,
  sourceName?: string | null,
  category?: SourceCategory
): SourceVisualMeta {
  const id = (sourceId || '').trim().toLowerCase();
  const nameLower = (sourceName || '').trim().toLowerCase();

  if (id && SOURCE_META_BY_ID[id]) {
    return SOURCE_META_BY_ID[id];
  }
  if (nameLower.includes('bandcamp')) return SOURCE_META_BY_ID['bandcamp-local'];
  if (nameLower.includes('soundcloud')) return SOURCE_META_BY_ID.soundcloud;
  if (nameLower.includes('youtube')) return SOURCE_META_BY_ID.youtube;
  if (nameLower.includes('local')) return SOURCE_META_BY_ID.local;
  if (nameLower.includes('audius')) return SOURCE_META_BY_ID.audius;
  if (nameLower.includes('radio') || nameLower.includes('somafm')) return SOURCE_META_BY_ID.radio;
  if (nameLower.includes('archive')) return SOURCE_META_BY_ID['internet-archive'];
  if (nameLower.includes('podcast') || nameLower.includes('rss')) return SOURCE_META_BY_ID.podcasts;
  if (nameLower.includes('drive')) return SOURCE_META_BY_ID.gdrive;
  if (nameLower.includes('plex')) return SOURCE_META_BY_ID.plex;
  if (nameLower.includes('jellyfin')) return SOURCE_META_BY_ID.jellyfin;
  if (nameLower.includes('navidrome') || nameLower.includes('subsonic')) return SOURCE_META_BY_ID.subsonic;
  if (nameLower.includes('dropbox') || nameLower.includes('onedrive')) return SOURCE_META_BY_ID.dropbox;

  const fallbackOrigin =
    category === 'local'
      ? 'Local'
      : category === 'self-hosted'
        ? 'Self-Hosted'
        : category === 'cloud-drive'
          ? 'Cloud Drive'
          : category === 'streaming-bridge'
            ? 'Linked Service'
            : 'Live Cloud';

  return {
    shortLabel: (sourceName || sourceId || 'Source').trim().slice(0, 14),
    originTag: fallbackOrigin,
    dotColor: '#9CA3AF',
    badgeClass: 'bg-white/[0.06] text-[#CBD5E1] border-white/15',
  };
}

export function getTrackSourceBadge(track: Track): {
  label: string;
  tooltip: string;
  dotColor: string;
  badgeClass: string;
} {
  const meta = getSourceVisualMeta(track.sourceId, track.sourceName);
  const label =
    track.sourceId === 'bandcamp-local'
      ? 'Bandcamp'
      : track.sourceId === 'soundcloud'
        ? 'SoundCloud'
        : meta.shortLabel;
  const detail = track.sourceOrigin && track.sourceOrigin.toLowerCase() !== label.toLowerCase()
    ? `${track.sourceName} · ${track.sourceOrigin}`
    : track.sourceName || label;
  return {
    label,
    tooltip: `Source: ${detail}`,
    dotColor: meta.dotColor,
    badgeClass: meta.badgeClass,
  };
}
