import { loadProjection, respond } from "@/lib/researchPreview";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request: Request, context: {params: Promise<{path?:string[]}>}) {
  // Disabled by default; enable ONLY in isolated private preview, not production.
  if (process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1") return Response.json({error:"research preview disabled"},{status:503,headers});
  try {
    const p=await loadProjection();
    const result=respond(p,(await context.params).path??[],new URL(request.url).searchParams);
    return Response.json(result.body,{status:result.status,headers});
  } catch {
    return Response.json({error:"research data unavailable"},{status:503,headers});
  }
}
