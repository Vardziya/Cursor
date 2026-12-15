import { sql } from "./db";
import { SLIDES, answersMatch, isQuestion } from "./content";

export async function scoreQuestionForRoom(roomId: string, questionId: string) {
  const slide = SLIDES.find(
    (s) => (s.code || s.id) === questionId && isQuestion(s),
  );
  if (!slide || !slide.answer) return { scored: 0 };

  const rows = await sql<{
    id: string;
    team_id: string;
    answer_text: string;
    stake: number | null;
    scored: boolean;
  }>(
    `select id, team_id, answer_text, stake, scored from answers
     where room_id = $1 and question_id = $2`,
    [roomId, questionId],
  );

  let n = 0;
  const isR5 = questionId.startsWith("5.");
  for (const row of rows) {
    if (row.scored) continue;
    const ok = answersMatch(row.answer_text, slide.answer, !!slide.multi);
    let points = 0;
    if (isR5) {
      const stake = Math.min(3, Math.max(1, Number(row.stake || 1)));
      points = ok ? stake : -stake;
      await sql(
        `update teams set r5_bank = greatest(0, r5_bank + $1) where id = $2`,
        [points, row.team_id],
      );
    } else {
      points = ok ? 1 : 0;
    }
    await sql(
      `update answers set auto_points = $1, scored = true, updated_at = now() where id = $2`,
      [points, row.id],
    );
    n += 1;
  }
  return { scored: n };
}

export async function leaderboard(roomId: string) {
  const teams = await sql<{ id: string; name: string; r5_bank: number }>(
    `select id, name, r5_bank from teams where room_id = $1 order by created_at`,
    [roomId],
  );
  const autos = await sql<{ team_id: string; pts: number }>(
    `select team_id, coalesce(sum(auto_points),0) as pts from answers
     where room_id = $1 and scored = true group by team_id`,
    [roomId],
  );
  const manuals = await sql<{ team_id: string; pts: number }>(
    `select team_id, coalesce(sum(points),0) as pts from manual_scores
     where room_id = $1 group by team_id`,
    [roomId],
  );
  const autoMap = new Map(autos.map((a) => [a.team_id, Number(a.pts)]));
  const manMap = new Map(manuals.map((a) => [a.team_id, Number(a.pts)]));

  return teams
    .map((t) => {
      const autoPts = autoMap.get(t.id) || 0;
      const manPts = manMap.get(t.id) || 0;
      return {
        id: t.id,
        name: t.name,
        r5_bank: t.r5_bank,
        autoPoints: autoPts,
        manualPoints: manPts,
        total: autoPts + manPts,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"));
}
