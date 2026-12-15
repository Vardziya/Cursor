import { NextResponse } from "next/server";
import { newId, sql } from "@/lib/db";
import {
  closeAnswers,
  getRoomByCode,
  maybeAutoCloseTimer,
  roomState,
  verifyHost,
  type RoomRow,
} from "@/lib/room";
import { SLIDES, slideKey } from "@/lib/content";
import { scoreQuestionForRoom } from "@/lib/scoring";

export const dynamic = "force-dynamic";

async function authRoom(code: string, password: string) {
  const room = await getRoomByCode(code);
  if (!room) return { error: "Комната не найдена", status: 404 as const };
  const ok = await verifyHost(room, password);
  if (!ok) {
    return {
      error: "Неверный пароль или слишком много попыток",
      status: 401 as const,
    };
  }
  return { room };
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const body = await req.json();
  const password = String(body.password || "");
  const action = String(body.action || "");
  const auth = await authRoom(code, password);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  let room: RoomRow = await maybeAutoCloseTimer(auth.room);

  if (action === "ping") {
    // auth check only
  } else if (action === "next" || action === "prev") {
    const delta = action === "next" ? 1 : -1;
    const next = Math.max(0, Math.min(SLIDES.length - 1, room.slide_index + delta));
    await sql(
      `update rooms set slide_index = $1, accepting_answers = false, phase = 'idle', timer_ends_at = null where id = $2`,
      [next, room.id],
    );
  } else if (action === "goto") {
    const idx = Math.max(0, Math.min(SLIDES.length - 1, Number(body.index || 0)));
    await sql(
      `update rooms set slide_index = $1, accepting_answers = false, phase = 'idle', timer_ends_at = null where id = $2`,
      [idx, room.id],
    );
  } else if (action === "openAnswers") {
    const slide = SLIDES[room.slide_index];
    const sec = Number(body.seconds || slide?.timer || 45);
    const ends = new Date(Date.now() + Math.max(5, sec) * 1000).toISOString();
    await sql(
      `update rooms set accepting_answers = true, phase = 'answering', timer_ends_at = $1::timestamptz where id = $2`,
      [ends, room.id],
    );
  } else if (action === "closeAnswers") {
    if (!room.accepting_answers) {
      return NextResponse.json(
        {
          ok: false,
          error: "Сначала откройте приём ответов — иначе нельзя закрыть и раскрыть ключ",
        },
        { status: 400 },
      );
    }
    room = await closeAnswers(room);
  } else if (action === "rescore") {
    const slide = SLIDES[room.slide_index];
    if (slide?.type === "question") {
      const qid = slideKey(slide, room.slide_index);
      await sql(
        `update answers set scored = false, auto_points = null where room_id = $1 and question_id = $2`,
        [room.id, qid],
      );
      // revert rough R5 banks is hard; only rescore points field for non-r5 safely
      await scoreQuestionForRoom(room.id, qid);
    }
  } else if (action === "setManual") {
    const teamId = String(body.teamId || "");
    const itemId = String(body.itemId || "");
    const points = Number(body.points || 0);
    const note = String(body.note || "").slice(0, 200);
    const existing = await sql<{ id: string }>(
      `select id from manual_scores where team_id = $1 and item_id = $2`,
      [teamId, itemId],
    );
    if (existing[0]) {
      await sql(
        `update manual_scores set points = $1, note = $2, updated_at = now() where id = $3`,
        [points, note, existing[0].id],
      );
    } else {
      await sql(
        `insert into manual_scores (id, room_id, team_id, item_id, points, note)
         values ($1,$2,$3,$4,$5,$6)`,
        [newId(), room.id, teamId, itemId, points, note],
      );
    }
  } else if (action === "resetR5Banks") {
    await sql(`update teams set r5_bank = 5 where room_id = $1`, [room.id]);
  } else {
    return NextResponse.json({ ok: false, error: "Неизвестное действие" }, { status: 400 });
  }

  const fresh = (await sql<RoomRow>(`select * from rooms where id = $1`, [room.id]))[0]!;
  const state = await roomState(fresh, "host");
  return NextResponse.json({ ok: true, state });
}
