import type { Metadata, Viewport } from "next";
import { Public_Sans, Young_Serif } from "next/font/google";
import { COLORS } from "@/components/ui/tokens";
import "./globals.css";

// The Pumpkin kit (#81). next/font downloads the fonts at build time and
// serves them from our own server, latin subset only (it covers Portuguese
// accents). Young Serif only for page and section titles; Public Sans for
// everything else, numbers included.
const publicSans = Public_Sans({
  weight: ["400", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-public-sans",
});

const youngSerif = Young_Serif({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-young-serif",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

// The icons in app/ (favicon.ico, icon.svg, apple-icon.png) get their tags
// from Next.js. The share image and the manifest live in public/.
export const metadata: Metadata = {
  title: { default: "Pumpkin", template: "%s · Pumpkin" },
  applicationName: "Pumpkin",
  description: "Custo da comida sob controle",
  manifest: "/manifest.webmanifest",
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  openGraph: {
    siteName: "Pumpkin",
    locale: "pt_BR",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Pumpkin, custo da comida sob controle",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: COLORS.bg,
  colorScheme: "light",
  // The keyboard shrinks the page, so the button at the bottom stays above it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${publicSans.variable} ${youngSerif.variable}`}
    >
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-body text-fg tabular-nums antialiased">
        {children}
      </body>
    </html>
  );
}
