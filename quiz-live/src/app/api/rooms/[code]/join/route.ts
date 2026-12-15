import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getRoomByCode, MAX_TEAMS_PER_ROOM } from "@/lib/room";
import { newId, sql } from "@/lib/db";
import { hitRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function newTeamToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  if (await hitRateLimit("join", code.toUpperCase(), 60, 300)) {
    return NextResponse.json(
      { ok: false, error: "Слишком много попыток входа — подождите" },
      { status: 429 },
    );
  }
  const room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json(
      { ok: false, error: "Комната не найдена" },
      { status: 404 },
    );
  }
  const body = await req.json();
  const name = String(body.name || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
  const providedToken = String(body.token || "");
  if (name.length < 2) {
    return NextResponse.json(
      { ok: false, error: "Название стола слишком короткое" },
      { status: 400 },
    );
  }

  const existing = await sql<{
    id: string;
    name: string;
    token_hash: string;
  }>(
    `select id, name, token_hash from teams where room_id = $1 and lower(name) = lower($2)`,
    [room.id, name],
  );

  if (existing[0]) {
    if (!providedToken) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Стол с таким именем уже есть. Откройте сохранённую сессию на этом устройстве или выберите другое имя.",
        },
        { status: 409 },
      );
    }
    const ok = await bcrypt.compare(providedToken, existing[0].token_hash);
    if (!ok) {
      return NextResponse.json(
        { ok: false, error: "Неверный доступ к столу" },
        { status: 401 },
      );
    }
    return NextResponse.json({
      ok: true,
      team: { id: existing[0].id, name: existing[0].name, token: providedToken },
      rejoined: true,
    });
  }

  const countRows = await sql<{ c: string | number }>(
    `select count(*) as c from teams where room_id = $1`,
    [room.id],
  );
  if (Number(countRows[0]?.c || 0) >= MAX_TEAMS_PER_ROOM) {
    return NextResponse.json(
      { ok: false, error: `В комнате уже максимум ${MAX_TEAMS_PER_ROOM} столов` },
      { status: 400 },
    );
  }

  const id = newId();
  const token = newTeamToken();
  const tokenHash = await bcrypt.hash(token, 10);
  await sql(
    `insert into teams (id, room_id, name, token_hash) values ($1,$2,$3,$4)`,
    [id, room.id, name, tokenHash],
  );
  return NextResponse.json({
    ok: true,
    team: { id, name, token },
    rejoined: false,
  });
}
