import { sql } from "@/lib/db";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [r] = await sql`select filename, pdf from resumes where id = ${id}`;
  if (!r) return new Response("Not found", { status: 404 });
  const dl = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(r.pdf as Buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${dl ? "attachment" : "inline"}; filename="${String(r.filename).replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
