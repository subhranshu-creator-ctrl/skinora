import type { SVGProps } from "react";

export type IconName =
  | "menu"
  | "close"
  | "face_retouching_natural"
  | "spa"
  | "monitoring"
  | "biotech"
  | "water_drop"
  | "timeline"
  | "edit_note"
  | "insights"
  | "check_circle";

interface MaterialIconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
}

export function MaterialIcon({ name, className = "h-5 w-5", ...props }: MaterialIconProps) {
  switch (name) {
    case "menu":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className={className} aria-hidden="true" {...props}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case "close":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className={className} aria-hidden="true" {...props}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case "face_retouching_natural":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <circle cx="12" cy="12" r="8" />
          <path d="M9 10.5h.01M15 10.5h.01" strokeWidth="2.2" />
          <path d="M9.5 14.5c.8.8 1.6 1.2 2.5 1.2s1.7-.4 2.5-1.2" />
          <path d="M18.5 3.5l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" />
        </svg>
      );
    case "spa":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M12 4c2.5 3 3.5 6 3.5 8.5a3.5 3.5 0 0 1-7 0C8.5 10 9.5 7 12 4z" />
          <path d="M5 12c2.5.5 4.5 2 5.5 4.5C7 17 4.5 15 5 12z" />
          <path d="M19 12c-2.5.5-4.5 2-5.5 4.5 3.5.5 6-1.5 5.5-4.5z" />
          <path d="M4 19h16" />
        </svg>
      );
    case "monitoring":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M3 17l5-5 4 4 7-8" />
          <path d="M15 8h4v4" />
          <path d="M3 20h18" />
        </svg>
      );
    case "biotech":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M10 4l4 1-2.5 9.5-4-1z" />
          <path d="M7 18h10" />
          <path d="M14 14a4 4 0 0 1 3 4" />
          <path d="M6 21h12" />
        </svg>
      );
    case "water_drop":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M12 3.5C8.5 8 6 11.2 6 14.5a6 6 0 0 0 12 0c0-3.3-2.5-6.5-6-11z" />
        </svg>
      );
    case "timeline":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <circle cx="5" cy="16" r="2" />
          <circle cx="11" cy="10" r="2" />
          <circle cx="19" cy="12" r="2" />
          <path d="M6.5 14.5l3-3M12.8 10.6l4.4 1" />
        </svg>
      );
    case "edit_note":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M4 7h10M4 12h10M4 17h6" />
          <path d="M15.5 17.5l4-4 1.5 1.5-4 4-2 .5z" />
        </svg>
      );
    case "insights":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <path d="M4 17l5-5 4 3 6-7" />
          <path d="M19 4v3M17.5 5.5h3" />
        </svg>
      );
    case "check_circle":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12.2l2.3 2.3 4.7-4.8" />
        </svg>
      );
  }
}
