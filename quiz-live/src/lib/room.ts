import bcrypt from "bcryptjs";
import { sql, newId } from "./db";
import { SLIDES, slideKey } from "./content";
import { leaderboard, scoreQuestionForRoom } from "./scoring";

export type RoomRow = {
  id: string;
  code: string;
  host_password_hash: string;
  mode: string;
  title: string;
  slide_index: number;
  phase: string;
  accepting_answers: boolean;
  timer_ends_at: string | null;
};

export async function getRoomByCode(code: string): Promise<RoomRow | null> {
  const rows = await sql<RoomRow>(
    `select * from rooms where upper(code) = upper($1) limit 1`,
    [code.trim()],
  );
  return rows[0] || null;
}

export async function createRoom(opts: {
  code: string;
  password: string;
  title?: string;
}) {
  const code = opts.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 3) throw new Error("Код комнаты: минимум 3 символа");
  if (!opts.password || opts.password.length < 4)
    throw new Error("Пароль ведущего: минимум 4 символа");
  const existing = await getRoomByCode(code);
  if (existing) throw new Error("Комната с таким кодом уже есть");
  const id = newId();
  const hash = await bcrypt.hash(opts.password, 10);
  await sql(
    `insert into rooms (id, code, host_password_hash, mode, title)
     values ($1,$2,$3,'table',$4)`,
    [id, code, hash, opts.title || "Квиз вечера"],
  );
  return { id, code };
}

export async function verifyHost(room: RoomRow, password: string) {
  return bcrypt.compare(password, room.host_password_hash);
}

export function publicSlide(index: number) {
  const s = SLIDES[index];
  if (!s) return null;
  return {
    index,
    total: SLIDES.length,
    key: slideKey(s, index),
    type: s.type,
    id: s.id,
    code: s.code,
    round: s.round,
    title: s.title,
    subtitle: s.subtitle,
    meta: s.meta,
    body: s.body,
    note: s.note,
    options: s.options,
    multi: s.multi,
    timer: s.timer,
    items: s.items,
    // never send answer/why to teams
  };
}

export function hostSlide(index: number) {
  const base = publicSlide(index);
  const s = SLIDES[index];
  if (!base || !s) return null;
  return {
    ...base,
    answer: s.answer,
    why: s.why,
    question: s.question,
  };
}

export async function roomState(room: RoomRow, role: "host" | "team") {
  const slide =
    role === "host"
      ? hostSlide(room.slide_index)
      : publicSlide(room.slide_index);
  const teams = await sql<{ id: string; name: string; r5_bank: number }>(
    `select id, name, r5_bank from teams where room_id = $1 order by created_at`,
    [room.id],
  );
  const board = await leaderboard(room.id);
  const timerEndsAt = room.timer_ends_at
    ? new Date(room.timer_ends_at).toISOString()
    : null;
  const now = Date.now();
  const remainingMs = timerEndsAt
    ? Math.max(0, new Date(timerEndsAt).getTime() - now)
    : 0;

  return {
    code: room.code,
    title: room.title,
    mode: room.mode,
    phase: room.phase,
    acceptingAnswers: room.accepting_answers,
    slideIndex: room.slide_index,
    slide,
    timerEndsAt,
    remainingSec: Math.ceil(remainingMs / 1000),
    teams: teams.map((t) => ({ id: t.id, name: t.name, r5Bank: t.r5_bank })),
    leaderboard: board,
  };
}

export async function maybeAutoCloseTimer(room: RoomRow) {
  if (!room.accepting_answers || !room.timer_ends_at) return room;
  if (new Date(room.timer_ends_at).getTime() > Date.now()) return room;
  return closeAnswers(room);
}

export async function closeAnswers(room: RoomRow) {
  const slide = SLIDES[room.slide_index];
  const qid = slide ? slideKey(slide, room.slide_index) : null;
  await sql(
    `update rooms set accepting_answers = false, phase = 'closed', timer_ends_at = null where id = $1`,
    [room.id],
  );
  if (slide && slide.type === "question" && qid) {
    await scoreQuestionForRoom(room.id, qid);
  }
  const fresh = await sql<RoomRow>(`select * from rooms where id = $1`, [
    room.id,
  ]);
  return fresh[0]!;
}
