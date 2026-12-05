import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";

const P = z.object({ needs_review: z.boolean().optional(), job_id: z.string().uuid().nullable().optional() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = P.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  const [r] = await sql`update emails set
      needs_review = coalesce(${p.data.needs_review ?? null}::boolean, needs_review),
      job_id = case when ${p.data.job_id !== undefined} then ${p.data.job_id ?? null}::uuid else job_id end
    where id = ${id} returning id`;
  return r ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
