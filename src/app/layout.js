import { VT323 } from "next/font/google";
import "./globals.css";

const vt323 = VT323({ 
  weight: "400",
  subsets: ["latin"],
  variable: "--font-pixel"
});

export const metadata = {
  title: "Pixel Puzzle",
  description: "Cyberpunk Pixel Puzzle Game",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning className={vt323.className}>{children}</body>
    </html>
  );
}
