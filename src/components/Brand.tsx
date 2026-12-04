import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="First Grant home">
      <svg aria-hidden="true" viewBox="0 0 38 38" fill="none">
        <rect x="1" y="1" width="36" height="36" rx="9" fill="currentColor" />
        <g
          stroke="#f5f3e9"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 10.5c3.7 0 7.1 1.4 10 4.6 2.9-3.2 6.3-4.6 10-4.6v13.9c-3.6 0-7 1.4-10 4.5-3-3.1-6.4-4.5-10-4.5z" />
          <path d="M19 15.1v13M12.5 15.8c1.2.4 2.2.9 3.2 1.7m-3.2 2.3c1.2.4 2.2.9 3.2 1.7m6.6-4c1-.8 2-1.3 3.2-1.7" />
        </g>
      </svg>
      <span>First Grant</span>
    </Link>
  );
}
