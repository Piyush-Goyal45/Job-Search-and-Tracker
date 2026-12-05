import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { logEvent } from "@/lib/queries";

const P = z.object({ status: z.enum(["to_contact", "sent", "replied", "referred", "no_reply"]).optional(), message: z.string().max(5000).optional() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = P.safeParse(await req.json().catch(() => ({})));
  if (!p.success || (!p.data.status && p.data.message === undefined)) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  const [r] = await sql`update referrals set
      status = coalesce(${p.data.status ?? null}, status),
      message = coalesce(${p.data.message ?? null}, message),
      sent_at = case when ${p.data.status ?? null}::text = 'sent' and sent_at is null then now() else sent_at end
    where id = ${id} returning job_id, name, status, sent_at`;
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await logEvent(r.job_id, "referral", { name: r.name, status: r.status });
  return NextResponse.json({ ok: true, status: r.status, sent_at: r.sent_at });
}
