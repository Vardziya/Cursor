import { NextResponse } from "next/server";
import { getRoomByCode, maybeAutoCloseTimer, roomState } from "@/lib/room";

export const dynamic = "force-dynamic";

/** Public poll for tables — never includes answer keys or team secrets. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  let room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json(
      { ok: false, error: "Комната не найдена" },
      { status: 404 },
    );
  }
  room = await maybeAutoCloseTimer(room);
  const state = await roomState(room, "team");
  return NextResponse.json({ ok: true, state });
}
