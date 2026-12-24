import { useId } from 'react';

interface CloudPlayLogoProps {
  /** Transparent PNG/SVG data URL loaded from Google Drive, if available */
  driveLogoUrl?: string | null;
  /** File name or tooltip label */
  alt?: string;
  className?: string;
}

/**
 * Renders the CloudPlay transparent logo synced from Google Drive when available,
 * falling back to a crisp transparent-background CloudPlay vector mark.
 */
export function CloudPlayLogo({
  driveLogoUrl,
  alt = 'CloudPlay',
  className = 'h-7 w-auto',
}: CloudPlayLogoProps) {
  const gradId = useId();

  if (driveLogoUrl) {
    return (
      <img
        src={driveLogoUrl}
        alt={alt}
        draggable={false}
        className={`${className} object-contain bg-transparent select-none drop-shadow-[0_2px_10px_rgba(224,142,69,0.28)]`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 44 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} select-none bg-transparent`}
      aria-label={alt}
    >
      <defs>
        <linearGradient id={`${gradId}-cloud`} x1="4" y1="6" x2="40" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#F5B06B" />
          <stop offset="100%" stopColor="#E08E45" />
        </linearGradient>
        <linearGradient id={`${gradId}-play`} x1="18" y1="11" x2="29" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF7ED" />
          <stop offset="100%" stopColor="#F5B06B" />
        </linearGradient>
      </defs>
      {/* Transparent cloud silhouette */}
      <path
        d="M12.5 26.5H32.2C36.5 26.5 39.8 23.4 39.8 19.3C39.8 15.6 37.1 12.6 33.4 12.2C32.3 7.5 28.1 4 23 4C17.4 4 12.8 8.3 12.3 13.8C8.3 14.3 5.2 17.5 5.2 21.3C5.2 24.3 8.4 26.5 12.5 26.5Z"
        stroke={`url(#${gradId}-cloud)`}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Integrated play triangle */}
      <path
        d="M19.2 12.6L28.4 17.6L19.2 22.6V12.6Z"
        fill={`url(#${gradId}-play)`}
      />
    </svg>
  );
}
