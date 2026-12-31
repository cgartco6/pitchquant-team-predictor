import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PitchQuant — Team-Only 1X2 & BTTS Predictor",
  description: "Live API-Football Dixon-Coles prediction terminal for 1X2 and BTTS.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
