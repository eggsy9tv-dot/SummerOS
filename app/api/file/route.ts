import { env } from "cloudflare:workers";
import { allowed, bad, member, uid } from "@/lib/server";

export const dynamic = "force-dynamic";
const scopes:Record<string,string>={payment:"payments",remittance:"cod",receipt:"expenses",evidence:"returns"};
export async function POST(request:Request) {
  const m=await member(request);
  if(!m) return bad("Access denied.",403);
  const form=await request.formData();
  const kind=String(form.get("kind")||"");
  if(!scopes[kind]||!allowed(m,scopes[kind])) return bad("Not authorized.",403);
  const file=form.get("file");
  if(!(file instanceof File)||file.size<1||file.size>15*1024*1024) return bad("Choose a file up to 15 MB.");
  if(!["image/png","image/jpeg","image/webp","application/pdf","video/mp4"].includes(file.type)) return bad("Use a PNG, JPG, WebP, PDF, or MP4 file.");
  if(!env.BUCKET) return bad("File storage is unavailable.",503);
  const key=`${kind}/${uid()}`;
  await env.BUCKET.put(key,file.stream(),{httpMetadata:{contentType:file.type}});
  return Response.json({key});
}
export async function GET(request:Request) {
  const m=await member(request);
  if(!m) return bad("Access denied.",403);
  const key=new URL(request.url).searchParams.get("key")||"";
  const kind=key.split("/")[0];
  if(!scopes[kind]||!allowed(m,scopes[kind])) return bad("Not authorized.",403);
  if(!env.BUCKET) return bad("File storage is unavailable.",503);
  const object=await env.BUCKET.get(key);
  if(!object) return bad("File not found.",404);
  return new Response(object.body,{headers:{"Content-Type":object.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
