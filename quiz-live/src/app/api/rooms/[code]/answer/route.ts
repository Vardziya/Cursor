import { NextResponse } from "next/server";
import {
  getRoomByCode,
  maybeAutoCloseTimer,
  verifyTeamToken,
} from "@/lib/room";
import { newId, sql } from "@/lib/db";
import { SLIDES, slideKey } from "@/lib/content";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const url = new URL(req.url);
  const teamId = url.searchParams.get("teamId") || "";
  const token = url.searchParams.get("token") || "";
  if (!teamId || !token) {
    return NextResponse.json(
      { ok: false, error: "Нужны teamId и token" },
      { status: 400 },
    );
  }
  let room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Нет комнаты" }, { status: 404 });
  }
  room = await maybeAutoCloseTimer(room);
  const team = await verifyTeamToken(teamId, room.id, token);
  if (!team) {
    return NextResponse.json({ ok: false, error: "Нет доступа" }, { status: 401 });
  }
  const slide = SLIDES[room.slide_index];
  const qid = slide ? slideKey(slide, room.slide_index) : null;
  if (!qid) return NextResponse.json({ ok: true, answer: null, r5Bank: team.r5_bank });
  const rows = await sql<{
    answer_text: string;
    stake: number | null;
  }>(
    `select answer_text, stake from answers where team_id = $1 and question_id = $2`,
    [teamId, qid],
  );
  return NextResponse.json({
    ok: true,
    acceptingAnswers: room.accepting_answers,
    questionId: qid,
    r5Bank: team.r5_bank,
    answer: rows[0]
      ? { text: rows[0].answer_text, stake: rows[0].stake }
      : null,
  });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  let room = await getRoomByCode(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Нет комнаты" }, { status: 404 });
  }
  room = await maybeAutoCloseTimer(room);
  if (!room.accepting_answers) {
    return NextResponse.json(
      { ok: false, error: "Приём ответов закрыт" },
      { status: 403 },
    );
  }
  const body = await req.json();
  const teamId = String(body.teamId || "");
  const token = String(body.token || "");
  const answerText = String(body.answerText || "").trim().slice(0, 500);
  const stakeRaw = body.stake == null ? null : Number(body.stake);

  const team = await verifyTeamToken(teamId, room.id, token);
  if (!team) {
    return NextResponse.json({ ok: false, error: "Нет доступа" }, { status: 401 });
  }

  const slide = SLIDES[room.slide_index];
  if (!slide || (slide.type !== "question" && slide.type !== "task")) {
    return NextResponse.json(
      { ok: false, error: "Сейчас нельзя отвечать" },
      { status: 400 },
    );
  }
  const qid = slideKey(slide, room.slide_index);
  let stake: number | null = null;
  if (qid.startsWith("5.") && slide.type === "question") {
    const s = Math.min(3, Math.max(1, Number(stakeRaw || 1)));
    if (s > team.r5_bank) {
      return NextResponse.json(
        { ok: false, error: `Ставка больше банка (${team.r5_bank})` },
        { status: 400 },
      );
    }
    stake = s;
  }

  const existing = await sql<{ id: string; scored: boolean }>(
    `select id, scored from answers where team_id = $1 and question_id = $2`,
    [teamId, qid],
  );
  if (existing[0]?.scored) {
    return NextResponse.json(
      { ok: false, error: "Ответ уже зафиксирован" },
      { status: 403 },
    );
  }

  if (existing[0]) {
    await sql(
      `update answers set answer_text = $1, stake = $2, updated_at = now() where id = $3`,
      [answerText, stake, existing[0].id],
    );
  } else {
    await sql(
      `insert into answers (id, room_id, team_id, question_id, answer_text, stake)
       values ($1,$2,$3,$4,$5,$6)`,
      [newId(), room.id, teamId, qid, answerText, stake],
    );
  }
  return NextResponse.json({ ok: true });
}
