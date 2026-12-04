import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main id="main" className="not-found standard-width">
      <h1>Guide unavailable</h1>
      <p>
        This link does not point to a saved guide. Search for the provider to
        open a current guide or start fresh research.
      </p>
      <Link className="primary-button" href="/">
        <ArrowLeft size={16} />
        Find a guide
      </Link>
    </main>
  );
}
