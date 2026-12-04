import Link from "next/link";
import { BookOpen, CircleHelp } from "lucide-react";
import { Brand } from "@/components/Brand";

export function PageChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <Link href="/#library">
              <BookOpen size={16} aria-hidden="true" />
              Guide library
            </Link>
            <Link href="/#how-it-works">
              <CircleHelp size={16} aria-hidden="true" />
              How it works
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="site-footer">
        <span>First Grant</span>
        <span>OAuth setup guides for developers</span>
      </footer>
    </>
  );
}
