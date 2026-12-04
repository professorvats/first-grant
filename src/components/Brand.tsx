import type { MouseEvent } from "react";
import { Button } from "./ui/button";

export function navigateInWorkspace(
  event: MouseEvent<HTMLAnchorElement>,
  go: () => void,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  go();
}

export function Brand({ onHome }: { onHome: () => void }) {
  return (
    <Button asChild variant="ghost" className="fg-brand">
      <a
        href="/"
        aria-label="First Grant workspace home"
        onClick={(event) => navigateInWorkspace(event, onHome)}
      >
        <svg
          viewBox="0 0 36 36"
          className="fg-brand-mark"
          aria-hidden="true"
          fill="none"
        >
          <rect x="1" y="1" width="34" height="34" rx="9" fill="#c8c8c8" />
          <path d="M8 25 16.5 10h11L24 16h-7l-1.7 3h6L18 25z" fill="#2c2c2c" />
        </svg>
        <span>First Grant</span>
      </a>
    </Button>
  );
}
