import bcrypt from "bcryptjs";
import { sql, newId } from "./db";
import { SLIDES, slideKey } from "./content";
import { leaderboard, scoreQuestionForRoom } from "./scoring";
import { hitRateLimit } from "./rate-limit";

export const MAX_TEAMS_PER_ROOM = 24;
export const MIN_HOST_PASSWORD = 8;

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
  if (code.length < 4 || code.length > 12) {
    throw new Error("Код комнаты: 4–12 латинских букв/цифр");
  }
  if (!opts.password || opts.password.length < MIN_HOST_PASSWORD) {
    throw new Error(`Пароль ведущего: минимум ${MIN_HOST_PASSWORD} символов`);
  }
  const title = String(opts.title || "Квиз вечера").trim().slice(0, 80);
  if (await hitRateLimit("create-room", "global", 15, 600)) {
    throw new Error("Слишком много попыток создать комнату — подождите");
  }
  const existing = await getRoomByCode(code);
  if (existing) throw new Error("Комната с таким кодом уже есть");
  const id = newId();
  const hash = await bcrypt.hash(opts.password, 10);
  await sql(
    `insert into rooms (id, code, host_password_hash, mode, title)
     values ($1,$2,$3,'table',$4)`,
    [id, code, hash, title || "Квиз вечера"],
  );
  return { id, code };
}

export async function verifyHost(room: RoomRow, password: string) {
  const ok = await bcrypt.compare(password, room.host_password_hash);
  if (!ok) {
    // count only failures so host polling does not lock itself out
    if (await hitRateLimit("host-auth-fail", room.code, 20, 300)) {
      return false;
    }
  }
  return ok;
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
  };
}

/** Экран зала/стола: ключ только после закрытия приёма или на слайде «Ответ». */
export function audienceSlide(room: RoomRow) {
  const base = publicSlide(room.slide_index);
  const s = SLIDES[room.slide_index];
  if (!base || !s) return null;
  const reveal =
    s.type === "answer" ||
    (s.type === "question" && room.phase === "closed" && !room.accepting_answers);
  if (!reveal) return { ...base, revealed: false as const };
  return {
    ...base,
    revealed: true as const,
    answer: s.answer,
    why: s.why,
    question: s.question || s.title,
  };
}

export function hostSlide(index: number) {
  const base = publicSlide(index);
  const s = SLIDES[index];
  if (!base || !s) return null;
  return {
    ...base,
    revealed: true as const,
    answer: s.answer,
    why: s.why,
    question: s.question,
  };
}

/** Таблица для зала/столов — только конец раунда / промежуточный итог / финал. */
export function isLeaderboardMoment(index: number): boolean {
  const s = SLIDES[index];
  if (!s) return false;
  if (s.type === "round-end" || s.type === "awards") return true;
  if (s.id === "mid-score" || s.id === "closing") return true;
  return false;
}

export async function roomState(room: RoomRow, role: "host" | "team" | "display") {
  const slide =
    role === "host"
      ? hostSlide(room.slide_index)
      : audienceSlide(room);
  const board = await leaderboard(room.id);
  const showLeaderboard =
    role === "host" ? true : isLeaderboardMoment(room.slide_index);
  const timerEndsAt = room.timer_ends_at
    ? new Date(room.timer_ends_at).toISOString()
    : null;
  const now = Date.now();
  const remainingMs = timerEndsAt
    ? Math.max(0, new Date(timerEndsAt).getTime() - now)
    : 0;

  const publicBoard = showLeaderboard
    ? board.map((b) => ({ name: b.name, total: b.total }))
    : [];

  if (role === "team" || role === "display") {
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
      showLeaderboard,
      teams: [] as { id: string; name: string; r5Bank: number }[],
      leaderboard: publicBoard,
    };
  }

  const teams = await sql<{ id: string; name: string; r5_bank: number }>(
    `select id, name, r5_bank from teams where room_id = $1 order by created_at`,
    [room.id],
  );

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
    showLeaderboard: true,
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
  // Без открытого приёма нельзя «закрыть» — иначе phase=closed светит ключ на зале.
  if (!room.accepting_answers) {
    return room;
  }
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

export async function verifyTeamToken(teamId: string, roomId: string, token: string) {
  const rows = await sql<{ id: string; token_hash: string; r5_bank: number }>(
    `select id, token_hash, r5_bank from teams where id = $1 and room_id = $2`,
    [teamId, roomId],
  );
  const row = rows[0];
  if (!row || !row.token_hash) return null;
  const ok = await bcrypt.compare(token, row.token_hash);
  return ok ? row : null;
}
