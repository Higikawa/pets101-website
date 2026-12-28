import type { Metadata } from "next";
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { CartProvider } from "@/context/CartContext";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CartPanel from "@/components/CartPanel";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-cormorant",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
});

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://petsandhuman.in"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Pets & Human | Health & Wellness Store",
  description:
    "Curated online health and wellness store for pets and humans — wholesome pet nutrition, calm accessories, dry fruits, nuts, and spices.",
  openGraph: {
    title: "Pets & Human | Health & Wellness Store",
    description:
      "Curated online health and wellness store for pets and humans — wholesome pet nutrition, calm accessories, dry fruits, nuts, and spices.",
    type: "website",
    images: ["/images/Logo.jpeg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Pets & Human | Health & Wellness Store",
    description:
      "Curated online health and wellness store for pets and humans — wholesome pet nutrition, calm accessories, dry fruits, nuts, and spices.",
    images: ["/images/Logo.jpeg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cormorant.variable} ${jakarta.variable}`}>
      <body className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink antialiased">
        <CartProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
          <CartPanel variant="global" />
        </CartProvider>
      </body>
    </html>
  );
}