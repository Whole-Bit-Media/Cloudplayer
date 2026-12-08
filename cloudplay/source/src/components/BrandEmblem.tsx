interface BrandEmblemProps {
  className?: string;
}

/**
 * Horizontal Roman/skeleton key with a stylized pistol-grip handle
 * (FAZER / Parti loose brand emblem).
 */
export function BrandEmblem({ className = 'w-6 h-6' }: BrandEmblemProps) {
  return (
    <svg
      viewBox="0 0 40 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Stylized horizontal key barrel & Roman teeth */}
      <path
        d="M15 9.5H36.5C37.3 9.5 38 10.2 38 11C38 11.8 37.3 12.5 36.5 12.5H34V16.5H31.2V12.5H28.8V15H26.2V12.5H15.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tilted gun-grip / Roman handle bow */}
      <path
        d="M15.5 9.5C15.5 6.8 13.3 4.8 10.5 4.8H6.5C4.6 4.8 3.2 6.2 3.2 8.1C3.2 9.9 4.5 11.2 6.2 11.4L4.2 19.2C3.9 20.3 4.7 21.4 5.9 21.4H8.8C9.8 21.4 10.6 20.7 10.9 19.7L12.4 13.5H15.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Keyhole / trigger guard detail */}
      <circle cx="9.2" cy="8.4" r="1.6" fill="currentColor" />
    </svg>
  );
}
