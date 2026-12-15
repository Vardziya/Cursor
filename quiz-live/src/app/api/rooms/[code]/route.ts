import { NextResponse } from "next/server";
import { getRoomByCode, maybeAutoCloseTimer, roomState } from "@/lib/room";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const url = new URL(req.url);
  const role = url.searchParams.get("role") === "host" ? "host" : "team";
  let room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Комната не найдена" }, { status: 404 });
  }
  room = await maybeAutoCloseTimer(room);
  const state = await roomState(room, role);
  return NextResponse.json({
    ok: true,
    state,
    // host answer only when role=host — already in slide
  });
}
