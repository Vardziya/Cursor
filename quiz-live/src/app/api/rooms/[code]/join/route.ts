import { NextResponse } from "next/server";
import { getRoomByCode } from "@/lib/room";
import { newId, sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Комната не найдена" }, { status: 404 });
  }
  const body = await req.json();
  const name = String(body.name || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
  if (name.length < 2) {
    return NextResponse.json({ ok: false, error: "Название стола слишком короткое" }, { status: 400 });
  }
  const existing = await sql<{ id: string; name: string }>(
    `select id, name from teams where room_id = $1 and lower(name) = lower($2)`,
    [room.id, name],
  );
  if (existing[0]) {
    return NextResponse.json({
      ok: true,
      team: { id: existing[0].id, name: existing[0].name },
      rejoined: true,
    });
  }
  const id = newId();
  await sql(
    `insert into teams (id, room_id, name) values ($1,$2,$3)`,
    [id, room.id, name],
  );
  return NextResponse.json({ ok: true, team: { id, name }, rejoined: false });
}
