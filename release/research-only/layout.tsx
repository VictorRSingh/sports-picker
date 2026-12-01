import type {Metadata} from "next";
import Link from "next/link";
import "./globals.css";
export const metadata:Metadata={title:"Sports Picker | Research",description:"Private descriptive sports research",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body className="min-h-screen antialiased"><header className="border-b theme-border"><div className="mx-auto max-w-7xl px-4 py-3"><Link href="/research-preview" className="text-lg font-semibold">Sports Picker</Link><span className="ml-3 text-xs theme-muted">Private research</span></div></header><main className="mx-auto max-w-7xl px-3 py-5 sm:px-6">{children}</main></body></html>
}
