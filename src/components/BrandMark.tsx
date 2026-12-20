import { isValidWebsiteUrl } from '../utils/format';

interface BrandMarkProps {
  inverted?: boolean;
  showIcon?: boolean;
  size?: 'sm' | 'md';
}

export function BrandMark({ inverted = false, showIcon = true, size = 'md' }: BrandMarkProps) {
  const iconSize = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      {showIcon && (
        <span
          className={`${iconSize} rounded-lg flex items-center justify-center shrink-0 ${
            inverted ? 'bg-white text-[#174B87]' : 'bg-[#174B87] text-white'
          }`}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="h-4.5 w-4.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19.5V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14.5" />
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M8 8h8" />
            <path d="M8 12h5" />
          </svg>
        </span>
      )}
      <span
        className={`${textSize} font-bold tracking-tight whitespace-nowrap shrink-0 ${
          inverted ? 'text-white' : 'text-slate-900'
        }`}
      >
        AcademyHub
      </span>
    </span>
  );
}

export function SchoolCrest({
  logoUrl,
  schoolName,
  size = 'md',
}: {
  logoUrl?: string | null;
  schoolName: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-lg'
        : 'h-12 w-12 text-sm';

  const safeLogoUrl = logoUrl && isValidWebsiteUrl(logoUrl) ? logoUrl : null;
  if (safeLogoUrl) {
    return (
      <img
        src={safeLogoUrl}
        alt={`${schoolName} logo`}
        referrerPolicy="no-referrer"
        className={`${dims} rounded-lg object-cover border border-slate-200 bg-white shrink-0`}
      />
    );
  }

  const initials = schoolName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'AH';

  return (
    <div
      className={`${dims} rounded-lg bg-[#174B87] text-white font-bold flex items-center justify-center shrink-0 tracking-wide`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
