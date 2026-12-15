import { NextResponse } from "next/server";
import { createRoom } from "@/lib/room";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const room = await createRoom({
      code: String(body.code || ""),
      password: String(body.password || ""),
      title: body.title ? String(body.title) : undefined,
    });
    return NextResponse.json({ ok: true, room });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Ошибка" },
      { status: 400 },
    );
  }
}
