import type { Metadata } from "next";
import localFont from "next/font/local";
import { PageChrome } from "@/components/PageChrome";
import "./globals.css";

const sans = localFont({
  src: "../components/fonts/dm-sans.woff2",
  weight: "100 1000",
  variable: "--font-sans",
  display: "swap",
});
const serif = localFont({
  src: [
    {
      path: "../components/fonts/instrument-serif.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../components/fonts/instrument-serif-italic.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "First Grant — OAuth setup guides",
    template: "%s · First Grant",
  },
  description:
    "Look up an app and get an evidence-backed OAuth setup guide with permissions, approval timelines and a checklist for launch.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={sans.variable + " " + serif.variable}>
      <body>
        <PageChrome>{children}</PageChrome>
      </body>
    </html>
  );
}
