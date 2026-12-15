import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { autofillAuth } from "@/lib/autofill-auth";
import { normalizeUrl, siteJobId } from "@/lib/stages";
export const dynamic = "force-dynamic";
/** Find the Company Records job for the page the extension is on: exact link first, then same site + company/title words. */
export async function GET(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const search = (q.get("q") ?? "").trim().toLowerCase();
  if (search) {   // manual pick from the extension: search company/title among jobs still in play
    const like = `%${search.replace(/[%_]/g, "")}%`;
    const rows = await sql`select j.id, j.title, c.name as company, j.stage, j.applied_at, j.platform from jobs j join companies c on c.id=j.company_id
      where not j.archived and j.stage in ('saved','verify','tailoring','ready','blocked','applied') and (c.name ilike ${like} or j.title ilike ${like})
      order by (j.stage='ready') desc, j.priority nulls last limit 15`;
    return NextResponse.json({ matches: rows.map((r) => ({ ...r, score: 0 })), confident: false });
  }
  let u: URL; try { u = new URL(q.get("url") ?? ""); } catch { return NextResponse.json({ error: "Invalid url" }, { status: 400 }); }
  const bare = (s: string) => s.replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
  const text = `${q.get("title") ?? ""} ${q.get("company") ?? ""} ${u.pathname.replace(/[-_/]+/g, " ")}`.toLowerCase();
  // LinkedIn/Indeed: the site's job id decides, whatever page it is on (search results, a shared link...). Jobs at any stage count,
  // so a job you already applied to is recognised instead of looking new.
  const sj = siteJobId(u);
  let canon = ""; try { canon = bare(normalizeUrl(u.href)); } catch { canon = ""; }
  if (sj) {
    const [hit] = await sql`select j.id, j.title, c.name as company, j.stage, j.applied_at, j.platform from jobs j join companies c on c.id=j.company_id
      where not j.archived and ((j.platform = ${sj.platform} and j.external_id = ${sj.id}) or lower(j.url) = ${canon} or lower(j.apply_url) = ${canon})
      order by j.updated_at desc limit 1`;
    if (hit) return NextResponse.json({ matches: [{ ...hit, score: 100 }], confident: true });
  }
  const rows = await sql`select j.id, j.title, c.name as company, j.url, j.apply_url, j.stage, j.applied_at, j.platform from jobs j join companies c on c.id=j.company_id
    where not j.archived and j.stage in ('saved','verify','tailoring','ready','blocked','applied') limit 5000`;
  const ext = u.pathname.match(/\d{6,}/g) ?? [];
  const scored = rows.map((r) => {
    const links = [r.url, r.apply_url].filter(Boolean).map((x: string) => bare(x));
    let s = links.includes(bare(u.href)) || (canon && links.includes(canon)) ? 100 : 0;
    if (!s && ext.some((e) => links.some((l) => l.includes(e)))) s = 90;
    const comp = String(r.company).toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|technologies|solutions|india)\b/g, "").trim();
    if (comp.length >= 3 && text.includes(comp.split(/\s+/)[0])) s += 30;
    const tw = String(r.title).toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    s += Math.min(20, tw.filter((w) => text.includes(w)).length * 5);
    return { id: r.id, title: r.title, company: r.company, stage: r.stage, applied_at: r.applied_at, platform: r.platform, score: s };
  }).filter((r) => r.score >= 35).sort((a, b) => b.score - a.score).slice(0, 5);
  return NextResponse.json({ matches: scored, confident: Boolean(scored[0] && scored[0].score >= 90) });
}
