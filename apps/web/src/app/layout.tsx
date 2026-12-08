import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import { PlatformStatusProvider } from "@/components/platform-status";
import { AppearanceProvider } from "@/components/appearance";
import "./globals.css";
import "./appearance.css";
export const metadata: Metadata = {
  title: {
    default: "AgroCIC · Tu campo, en perspectiva",
    template: "%s | AgroCIC",
  },
  description:
    "Gestiona tus cultivos, organiza las labores de tu parcela y acompaña cada decisión con información. Una cuenta, todos tus cultivos.",
  applicationName: "AgroCIC",
  icons: { icon: "/images/logo-mark.webp", apple: "/apple-touch-icon.png" },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{__html: "try{const mode=localStorage.getItem('agrocic.appearance');document.documentElement.dataset.appearance=mode==='light'||mode==='dark'?mode:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{}"}} /></head>
      <body>
        <AppearanceProvider><AuthProvider><PlatformStatusProvider>{children}</PlatformStatusProvider></AuthProvider></AppearanceProvider>
      </body>
    </html>
  );
}
