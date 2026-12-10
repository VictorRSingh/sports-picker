import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/navbar/Navbar";
export const metadata: Metadata = { title:"Sports Picker | Analytics", description:"Multi-sport statistics and matchup analysis" };
export default function RootLayout({children}:{children:React.ReactNode}) {
 if (process.env.NODE_ENV === "development" && process.env.SPORTS_DESKTOP_RESEARCH === "1") return <html lang="en"><body className="sp-release-body min-h-screen antialiased"><main className="mx-auto max-w-5xl px-3 py-3 sm:px-5">{children}</main></body></html>;
 return <html lang="en"><body className="min-h-screen antialiased"><div className="sticky top-0 z-50 border-b theme-border bg-[#0b1120]/95 backdrop-blur"><Navbar /></div><main className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-6 lg:px-8">{children}</main></body></html>;
}
