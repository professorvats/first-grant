export function ProviderMark({ slug, name }: { slug: string; name: string }) {
  const key = slug.toLowerCase();
  if (key === "google-drive" || name.toLowerCase() === "google drive")
    return (
      <span className="provider-mark mark-drive" aria-hidden="true">
        <svg viewBox="0 0 40 38" fill="none">
          <path fill="#00832d" d="m13.2 4.4 7.5 12.9-12.4 13-5-8.8z" />
          <path fill="#34a853" d="m13.2 4.4 7-2.1 7.2 2.1-7.2 12.3z" />
          <path fill="#fbbc04" d="M20.2 16.7 27.4 4.4l11 18.8-9.7 5.1z" />
          <path
            fill="#4285f4"
            d="M11.9 23.2h16.5l2.3 12.5H9.6l-7.2-12.5 5.7-3.3z"
          />
          <path fill="#1967d2" d="m2.4 23.2 7.2 12.5 7.3-12.5z" />
          <path fill="#ea4335" d="m23.9 23.2 7.1 12.5 7.4-12.5z" />
        </svg>
      </span>
    );
  if (key === "notion" || name.toLowerCase() === "notion")
    return (
      <span className="provider-mark mark-notion" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none">
          <path
            d="m4.8 6.4 22.8-1.9 7.4 5.3v23.9l-23.1 1.9-7.1-5.1z"
            fill="#fff"
            stroke="#20231e"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="m5.5 6.8 7 5.2 21.7-1.7m-21.7 1.8v23"
            stroke="#20231e"
            strokeWidth="2.3"
          />
          <path
            d="M17.9 29.3V16.1l3-.2 7.5 10.3v-11l3-.2v1.5l-1.1.5v13.1l-3 .2-7.6-10.4v9.1l1.8.2v1.4l-5.2.4v-1.4z"
            fill="#20231e"
          />
        </svg>
      </span>
    );
  if (key === "linear" || name.toLowerCase() === "linear")
    return (
      <span className="provider-mark mark-linear" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none">
          <circle cx="20" cy="20" r="15" fill="#6868dc" />
          <g stroke="#f2f0fe" strokeWidth="2.1">
            <path d="m3 17 20 20m-15-27 25 25M3 25l12 12" />
          </g>
        </svg>
      </span>
    );
  if (name.toLowerCase() === "asana")
    return (
      <span className="provider-mark mark-asana" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="#f46a75">
          <circle cx="20" cy="11" r="6.8" />
          <circle cx="11.6" cy="25.5" r="6.8" />
          <circle cx="28.4" cy="25.5" r="6.8" />
        </svg>
      </span>
    );
  return (
    <span className="provider-mark mark-generic" aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
