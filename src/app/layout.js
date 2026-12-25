import { Geist, Geist_Mono, Libre_Baskerville } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const libreBaskerville = Libre_Baskerville({
  variable: "--font-libre-baskerville",
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata = {
  metadataBase: new URL("https://videomeet-2-o-k5ui.onrender.com"),
  title: {
    default: "Online Video Meetings with Live Voice Translation | VideoMeet",
    template: "%s | VideoMeet",
  },
  description:
    "Host online video meetings with live Bengali-English voice translation, screen sharing, chat and guest links. Join in your browser without downloads.",
  applicationName: "VideoMeet",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "VideoMeet - Online Video Meetings",
    description: "Meet online with live Bengali and English voice translation.",
    url: "/",
    siteName: "VideoMeet",
    type: "website",
    images: ["/opengraph-image.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "VideoMeet - Online Video Meetings",
    description: "Online video meetings with live voice translation.",
    images: ["/opengraph-image.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "VideoMeet",
  applicationCategory: "CommunicationApplication",
  operatingSystem: "Web Browser",
  description:
    "Browser-based video meetings with live Bengali and English voice translation.",
  url: "https://videomeet-2-o-k5ui.onrender.com/",
  featureList: [
    "Online video meetings",
    "Live voice translation",
    "Screen sharing",
    "Group chat",
    "Peer-to-peer file sharing",
    "Guest meeting access",
  ],
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${libreBaskerville.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Apply the saved theme before first paint to avoid a flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('videomeet-theme-v2');var m=location.pathname.indexOf('/meeting/')===0;if(m||t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark'}}catch(e){}})()",
          }}
        />
        <noscript>
          <style>{`.reveal{opacity:1 !important;transform:none !important}`}</style>
        </noscript>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
