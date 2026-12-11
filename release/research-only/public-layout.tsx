import type {Metadata} from "next";
import "./globals.css";
export const metadata:Metadata={title:"Sports Picker | Research",description:"Descriptive sports research",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body className="sp-release-body min-h-screen antialiased"><main className="mx-auto max-w-5xl px-3 py-3 sm:px-5">{children}</main><footer className="mx-auto max-w-5xl px-4 pt-4 pb-28 text-xs theme-muted border-t theme-border">Sources: <a className="underline" href="https://prop-line.com/">PropLine</a> (captured prices and availability), <a className="underline" href="https://lumahoops.org/">LUMA Basketball Research</a> (NBA box scores), <a className="underline" href="https://nflverse.nflverse.com/">nflverse</a> (NFL statistics). Derived historical summaries; not live offers or forecasts.</footer></body></html>
}
