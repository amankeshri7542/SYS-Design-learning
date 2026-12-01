import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Overpass_Mono, Shrikhand, Space_Grotesk, Space_Mono, Unbounded } from "next/font/google";
import { Hydrated, ThemeScript } from "@/components/hydrated";
import { AUTHOR, GROUND, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

// The faces of amankeshri.com: headlines, reading and UI, labels and numbers. Lettering inside a drawing keeps the two
// faces the stage and the map are measured for (`sim/layout.ts`): Atkinson Hyperlegible for names, Overpass Mono for
// the numbers under them. Shrikhand is one word of flourish in a home heading, so it loads only where it is used.
const display = Unbounded({ subsets: ["latin"], variable: "--font-display" });
const body = Space_Grotesk({ subsets: ["latin"], variable: "--font-body" });
const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-mono" });
const diagram = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-diagram",
  adjustFontFallback: false,
  fallback: ["system-ui", "sans-serif"],
});
const diagramMono = Overpass_Mono({ subsets: ["latin"], variable: "--font-diagram-mono" });
const script = Shrikhand({ subsets: ["latin"], weight: "400", variable: "--font-script", preload: false });

const TITLE = "System Lab: watch systems work, then break";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
  creator: AUTHOR.name,
  publisher: AUTHOR.name,
  keywords: ["system design", "high-level design", "HLD", "distributed systems", "caching", "load balancing", "queues", "interview prep"],
  openGraph: { type: "website", siteName: SITE_NAME, title: TITLE, description: SITE_DESCRIPTION, locale: "en_US" },
  twitter: { card: "summary_large_image", title: TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: GROUND.night,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${mono.variable} ${diagram.variable} ${diagramMono.variable} ${script.variable}`}
      // The script in the head sets data-theme before React takes over.
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <main id="main">{children}</main>
        <Hydrated />
      </body>
    </html>
  );
}
