"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

type State = {
  title: string;
  phase: string;
  acceptingAnswers: boolean;
  remainingSec: number;
  slide: {
    type: string;
    code: string | null;
    round: string | null;
    title: string | null;
    body: string | null;
    note: string | null;
    options: { letter: string; text: string }[] | null;
    multi: boolean;
    timer: number | null;
    revealed?: boolean;
    answer?: string | null;
    why?: string | null;
    question?: string | null;
  } | null;
  showLeaderboard?: boolean;
  leaderboard: { name: string; total: number }[];
};

function PlayInner() {
  const sp = useSearchParams();
  const code = (sp.get("code") || "").trim();
  const teamId = (sp.get("teamId") || "").trim();
  const tokenFromUrl = (sp.get("token") || "").trim();
  const [token, setToken] = useState(tokenFromUrl);
  const [teamName, setTeamName] = useState("");
  const [r5Bank, setR5Bank] = useState(5);
  const [state, setState] = useState<State | null>(null);
  const [answer, setAnswer] = useState("");
  const [stake, setStake] = useState(1);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (tokenFromUrl) {
      setToken(tokenFromUrl);
      return;
    }
    // restore token from localStorage if URL lost it
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith("quizTeam:")) continue;
      try {
        const v = JSON.parse(localStorage.getItem(k) || "{}");
        if (
          String(v.room).toUpperCase() === code.toUpperCase() &&
          v.teamId === teamId &&
          v.token
        ) {
          setToken(v.token);
          setTeamName(v.name || "");
          break;
        }
      } catch {
        /* ignore */
      }
    }
  }, [code, teamId, tokenFromUrl]);

  const refresh = useCallback(async () => {
    if (!code || !teamId || !token) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
    const data = await res.json();
    if (data.ok) setState(data.state);
    const ares = await fetch(
      `/api/rooms/${encodeURIComponent(code)}/answer?teamId=${encodeURIComponent(teamId)}&token=${encodeURIComponent(token)}`,
    );
    const adata = await ares.json();
    if (adata.ok) {
      if (adata.r5Bank != null) setR5Bank(adata.r5Bank);
      if (adata.answer) {
        setAnswer(adata.answer.text || "");
        if (adata.answer.stake) setStake(adata.answer.stake);
      }
    }
  }, [code, teamId, token]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [refresh]);

  async function save() {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ teamId, token, answerText: answer, stake }),
    });
    const data = await res.json();
    if (!data.ok) setErr(data.error || "Не сохранилось");
    else setMsg("Сохранено — можно менять, пока таймер открыт");
  }

  function toggleLetter(letter: string) {
    const multi = !!state?.slide?.multi;
    if (!multi) {
      setAnswer(letter);
      return;
    }
    const set = new Set(
      answer
        .toUpperCase()
        .split(/[,;\s]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    );
    if (set.has(letter)) set.delete(letter);
    else set.add(letter);
    setAnswer([...set].sort().join(","));
  }

  const slide = state?.slide;
  const isQ = slide?.type === "question";
  const isTask = slide?.type === "task";
  const isR5 = !!(slide?.code && slide.code.startsWith("5."));
  const open = !!state?.acceptingAnswers;

  return (
    <main className="shell">
      <div className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="kicker">
              {state?.title || "Квиз"} · код {code}
            </div>
            <h1 style={{ fontSize: 28 }}>{teamName || "Стол"}</h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <div
              className={`timer ${state && state.remainingSec <= 10 ? "danger" : ""}`}
            >
              {open ? `${state?.remainingSec ?? 0}s` : "—"}
            </div>
            <div className="muted">
              {open
                ? "можно менять ответ"
                : slide?.revealed
                  ? "ответ открыт"
                  : "ожидание ведущего"}
            </div>
          </div>
        </div>

        <div className="card stack">
          {slide ? (
            <>
              <div className="muted">
                {[slide.round, slide.code].filter(Boolean).join(" · ")}
              </div>
              <h2>{slide.title}</h2>
              {slide.body ? (
                <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{slide.body}</p>
              ) : null}
              {slide.note ? <p className="muted">{slide.note}</p> : null}

              {isQ && slide.options ? (
                <div className="stack">
                  {slide.options.map((o) => {
                    const selected = answer
                      .toUpperCase()
                      .split(/[,;\s]+/)
                      .includes(o.letter);
                    return (
                      <button
                        key={o.letter}
                        type="button"
                        className={`opt ${selected ? "selected" : ""}`}
                        disabled={!open}
                        onClick={() => toggleLetter(o.letter)}
                        style={{
                          textAlign: "left",
                          background: "transparent",
                          color: "inherit",
                          fontWeight: 500,
                        }}
                      >
                        <span className="letter">{o.letter}</span>
                        <span>{o.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {isTask || (isQ && !slide.options?.length) ? (
                <textarea
                  rows={4}
                  disabled={!open}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Ответ стола"
                />
              ) : null}

              {isR5 && isQ ? (
                <label className="stack">
                  <span className="muted">
                    Ставка (банк {r5Bank}, макс 3)
                  </span>
                  <select
                    disabled={!open}
                    value={stake}
                    onChange={(e) => setStake(Number(e.target.value))}
                  >
                    {[1, 2, 3]
                      .filter((s) => s <= r5Bank)
                      .map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                  </select>
                </label>
              ) : null}

              {(isQ || isTask) && (
                <button type="button" disabled={!open || !token} onClick={save}>
                  Сохранить ответ
                </button>
              )}

              {slide.revealed && (slide.answer || slide.type === "answer") ? (
                <div className="card" style={{ background: "#0b0f15" }}>
                  <div className="kicker">Правильный ответ</div>
                  <div style={{ fontSize: 36, color: "var(--ok)", fontWeight: 800 }}>
                    {slide.answer}
                  </div>
                  {slide.question && slide.type === "answer" ? (
                    <p className="muted">{slide.question}</p>
                  ) : null}
                  {slide.why ? <p style={{ margin: "8px 0 0" }}>{slide.why}</p> : null}
                </div>
              ) : null}

              {msg ? (
                <p style={{ color: "var(--ok)", margin: 0 }}>{msg}</p>
              ) : null}
              {err ? (
                <p style={{ color: "var(--danger)", margin: 0 }}>{err}</p>
              ) : null}
              {!token ? (
                <p style={{ color: "var(--danger)", margin: 0 }}>
                  Нет токена стола — зайдите снова с главной.
                </p>
              ) : null}
            </>
          ) : (
            <p className="muted">Ждём слайд от ведущего…</p>
          )}
        </div>

        {state?.showLeaderboard ? (
          <div className="card">
            <h3>Таблица · конец раунда</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Стол</th>
                  <th>Очки</th>
                </tr>
              </thead>
              <tbody>
                {(state.leaderboard || []).map((row, i) => (
                  <tr key={row.name}>
                    <td>{i + 1}</td>
                    <td>{row.name}</td>
                    <td>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </main>
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={<main className="shell">Загрузка…</main>}>
      <PlayInner />
    </Suspense>
  );
}
