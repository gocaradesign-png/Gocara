import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AuthClientProvider } from "@/lib/auth/client";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Gocara",
    template: "%s · Gocara",
  },
  description: "Audit UI designs, apply 1-click UX fixes, and ship clean React code.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <AuthClientProvider>{children}</AuthClientProvider>
      </body>
    </html>
  );
}
