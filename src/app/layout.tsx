import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { connection } from "next/server";
import { Toaster } from "react-hot-toast";
import "./globals.css";
import Providers from "@/components/providers";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "GigSpot | Modern Gig Management & WebAR Rehearsal",
  description: "Centralized hub for local bands with AR fretboard projection.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} antialiased relative`}>
        {/* Fixed Hardware-Accelerated Background */}
        <div className="fixed inset-0 pointer-events-none -z-50" style={{
          backgroundImage: `
            radial-gradient(circle at 15% 50%, rgba(193, 126, 68, 0.06) 0%, transparent 50%),
            radial-gradient(circle at 85% 30%, rgba(243, 182, 91, 0.10) 0%, transparent 50%)
          `
        }} />
        <Toaster position="bottom-center" toastOptions={{
          style: { background: '#1c1b22', color: '#f4f0e8', border: '1px solid #363032', borderRadius: '1rem' }
        }} />
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
