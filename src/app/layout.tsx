import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "BarberQ — Your turn. Your time.",
    template: "%s | BarberQ",
  },
  description:
    "Join your barber's queue online, track your place in real time, and get notified when it's your turn. Built for modern barbershops in Kenya.",
  keywords: [
    "BarberQ",
    "barbershop queue Kenya",
    "virtual queue Nairobi",
    "barber queue management SaaS",
    "M-Pesa barbershop software",
  ],
};

export const viewport: Viewport = {
  themeColor: "#123B2A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${manrope.variable}`}>
      <body className="min-h-screen bg-cream text-charcoal font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
