import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner"
import NextTopLoader from 'nextjs-toploader';
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";
import { AccentColorProvider } from "@/components/theme/AccentColorProvider";
import { getAccentPreHydrationScript } from "@/lib/theme/accent-colors";

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#F7F7F7" },
  ],
};

export const metadata: Metadata = {
  title: "TripleS ERP",
  description: "TripleS Enterprise Resource Planning System",
  applicationName: "TripleS ERP",
  manifest: "/manifest.webmanifest",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      "max-video-preview": -1,
      "max-image-preview": "none",
      "max-snippet": -1,
    },
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TripleS ERP",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${montserrat.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Suppress third-party browser extension errors (e.g. MetaMask inpage.js) from hijacking Next.js dev overlay */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                if (typeof window === 'undefined') return;
                function isExtensionError(err) {
                  var text = (err && (err.message || err.stack || err.toString())) || '';
                  return text.includes('MetaMask') ||
                         text.includes('chrome-extension://') ||
                         text.includes('moz-extension://') ||
                         text.includes('nkbihfbeogaeaoehlefnkodbefgpgknn');
                }
                window.addEventListener('unhandledrejection', function(e) {
                  if (isExtensionError(e.reason)) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                  }
                }, true);
                window.addEventListener('error', function(e) {
                  if (
                    isExtensionError(e.error) ||
                    isExtensionError(e.message) ||
                    (e.filename && (e.filename.indexOf('chrome-extension://') !== -1 || e.filename.indexOf('moz-extension://') !== -1))
                  ) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                  }
                }, true);
              })();
            `,
          }}
        />
        {/* Zero-flash pre-hydration accent color bootstrapper */}
        <script
          dangerouslySetInnerHTML={{
            __html: getAccentPreHydrationScript(),
          }}
        />
      </head>
      <body className="min-h-dvh flex flex-col font-sans overflow-x-hidden">
        <NextTopLoader color="var(--primary)" showSpinner={false} />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <AccentColorProvider>
            <PwaRegistrar />
            {children}
            <Toaster />
          </AccentColorProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}