import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import { PlatformStatusProvider } from "@/components/platform-status";
import "./globals.css";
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
    <html lang="es">
      <body>
        <AuthProvider><PlatformStatusProvider>{children}</PlatformStatusProvider></AuthProvider>
      </body>
    </html>
  );
}
