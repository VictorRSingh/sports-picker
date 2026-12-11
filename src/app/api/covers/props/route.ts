import { NextRequest, NextResponse } from "next/server";
import { parseCoversProps } from "@/lib/coversProps";

export async function GET(request: NextRequest) {
  const raw=request.nextUrl.searchParams.get("url");
  if(!raw)return NextResponse.json({error:"Missing player URL"},{status:400});
  let url:URL;
  try{url=new URL(raw);}catch{return NextResponse.json({error:"Invalid URL"},{status:400});}
  if(!["covers.com","www.covers.com"].includes(url.hostname)||url.protocol!=="https:"||url.port||url.username||url.password||!/^\/sport\/[a-z0-9-]+\/[a-z0-9-]+\/players\/\d+\/[a-z0-9-]+\/?$/i.test(url.pathname))return NextResponse.json({error:"Unsupported player URL"},{status:400});
  url.hash="";url.search="";
  try{
    const response=await fetch(url,{headers:{"User-Agent":"SportsPickerResearch/1.0",Accept:"text/html"},redirect:"error",signal:AbortSignal.timeout(12000),next:{revalidate:300}});
    if(!response.ok)return NextResponse.json({error:"Covers returned "+response.status},{status:502});
    const html=await response.text();
    if(html.length>8*1024*1024)return NextResponse.json({error:"Covers response exceeds size limit"},{status:502});
    const parsed=parseCoversProps(html);
    return NextResponse.json({source:url.toString(),fetchedAt:new Date().toISOString(),...parsed,status:parsed.markets.length?"available":"unavailable",note:parsed.markets.length?"Reference odds only. Main lines are cross-book thresholds, not verified PROLINE+ odds. Confirm event and source timestamp before using.":"No current prop listings could be extracted."});
  }catch{return NextResponse.json({error:"Could not retrieve Covers props"},{status:502});}
}
