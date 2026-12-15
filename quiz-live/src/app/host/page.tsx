"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MANUAL_ITEMS } from "@/lib/manual-items";

type State = {
  title: string;
  phase: string;
  acceptingAnswers: boolean;
  remainingSec: number;
  slideIndex: number;
  slide: {
    type: string;
    code: string | null;
    round: string | null;
    title: string | null;
    subtitle: string | null;
    body: string | null;
    note: string | null;
    options: { letter: string; text: string }[] | null;
    answer: string | null;
    why: string | null;
    multi: boolean;
    timer: number | null;
  } | null;
  teams: { id: string; name: string; r5Bank: number }[];
  leaderboard: {
    id: string;
    name: string;
    total: number;
    autoPoints: number;
    manualPoints: number;
    r5_bank: number;
  }[];
};

const BEDS: Record<string, string> = {
  "bg-open": "/audio/open.mp3",
  "bg-r1": "/audio/bg-r1.mp3",
  "bg-it": "/audio/bg-it.mp3",
  "bg-cinema": "/audio/bg-cinema.mp3",
  "bg-logic": "/audio/bg-logic.mp3",
  "bg-stake": "/audio/bg-stake.mp3",
};

function bedForSlide(slide: State["slide"]): string | null {
  if (!slide) return null;
  const r = (slide.round || "") + (slide.code || "");
  if (/R1|Раунд 1|Вход|name-motto|r1/i.test(r + (slide.type || ""))) return "bg-r1";
  if (/R2|Раунд 2|^2\./i.test(r)) return "bg-it";
  if (/R3|Раунд 3|^3\./i.test(r)) return "bg-cinema";
  if (/R4|Раунд 4|^4\./i.test(r)) return "bg-logic";
  if (/R5|Раунд 5|^5\./i.test(r)) return "bg-stake";
  if (slide.type === "title") return "bg-open";
  return null;
}

function HostInner() {
  const sp = useSearchParams();
  const code = (sp.get("code") || "").trim().toUpperCase();
  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [manualTeam, setManualTeam] = useState("");
  const [manualItem, setManualItem] = useState<string>(MANUAL_ITEMS[0].id);
  const [manualPts, setManualPts] = useState("5");
  const [bgMuted, setBgMuted] = useState(false);
  const bedRef = useRef<HTMLAudioElement | null>(null);
  const bedKey = useRef<string | null>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem(`quizHost:${code}`);
    if (saved) {
      setPassword(saved);
      setAuthed(true);
    }
  }, [code]);

  const refresh = useCallback(async () => {
    if (!code || !password) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, action: "ping" }),
    });
    const data = await res.json();
    if (data.ok) setState(data.state);
    else if (res.status === 401) setAuthed(false);
  }, [code, password]);

  useEffect(() => {
    if (!authed) return;
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [authed, refresh]);

  useEffect(() => {
    if (!authed || bgMuted) {
      bedRef.current?.pause();
      return;
    }
    const key = bedForSlide(state?.slide || null);
    if (!key || !BEDS[key]) return;
    if (bedKey.current === key && bedRef.current && !bedRef.current.paused) return;
    bedRef.current?.pause();
    const a = new Audio(BEDS[key]);
    a.loop = true;
    a.volume = 0.22;
    bedRef.current = a;
    bedKey.current = key;
    a.play().catch(() => {});
  }, [state?.slide, authed, bgMuted]);

  async function host(action: string, extra: Record<string, unknown> = {}) {
    setError("");
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, action, ...extra }),
    });
    const data = await res.json();
    if (!data.ok) {
      setError(data.error || "Ошибка");
      if (res.status === 401) setAuthed(false);
      return;
    }
    setState(data.state);
    setAuthed(true);
    sessionStorage.setItem(`quizHost:${code}`, password);
  }

  if (!authed) {
    return (
      <main className="shell">
        <div className="card stack" style={{ maxWidth: 420 }}>
          <div className="kicker">Пульт · {code}</div>
          <h1>Пароль ведущего</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="тот же, что у помощника"
          />
          <button
            type="button"
            onClick={async () => {
              setError("");
              const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ password, action: "ping" }),
              });
              const data = await res.json();
              if (!data.ok) {
                setError(data.error || "Ошибка");
                return;
              }
              sessionStorage.setItem(`quizHost:${code}`, password);
              setState(data.state);
              setAuthed(true);
            }}
          >
            Войти
          </button>
          {error ? <p style={{ color: "var(--danger)" }}>{error}</p> : null}
        </div>
      </main>
    );
  }

  const slide = state?.slide;

  return (
    <main className="shell">
      <div className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="kicker">Ведущий / помощник · {code}</div>
            <h1 style={{ fontSize: 26 }}>{state?.title}</h1>
            <p className="muted" style={{ margin: 0 }}>
              Пульт — только на ноутбуке (тут ключи). После «Закрыть и проверить»
              ответ виден столам и на зале.
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className={`timer ${state && state.remainingSec <= 10 ? "danger" : ""}`}>
              {state?.acceptingAnswers ? `${state.remainingSec}s` : "закрыто"}
            </div>
            <button type="button" className="secondary" onClick={() => setBgMuted((v) => !v)}>
              {bgMuted ? "Фон: выкл" : "Фон: вкл"}
            </button>
          </div>
        </div>

        <div className="card row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="kicker">Проектор</div>
            <strong>Экран зала без ключей и без кнопок пульта</strong>
          </div>
          <div className="row">
            <button
              type="button"
              onClick={() =>
                window.open(`/display?code=${encodeURIComponent(code)}`, "_blank", "noopener,noreferrer")
              }
            >
              Открыть на проектор
            </button>
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                const url = `${window.location.origin}/display?code=${encodeURIComponent(code)}`;
                try {
                  await navigator.clipboard.writeText(url);
                } catch {
                  window.prompt("Ссылка на зал:", url);
                }
              }}
            >
              Скопировать ссылку зала
            </button>
          </div>
        </div>

        <div className="row">
          <button type="button" className="secondary" onClick={() => host("prev")}>← Назад</button>
          <button type="button" className="secondary" onClick={() => host("next")}>Далее →</button>
          <button
            type="button"
            onClick={() => host("openAnswers", { seconds: slide?.timer || 45 })}
            disabled={!slide || (slide.type !== "question" && slide.type !== "task")}
          >
            Открыть приём ({slide?.timer || 45}s)
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!state?.acceptingAnswers}
            title={
              state?.acceptingAnswers
                ? "Закрыть приём и показать ключ залу/столам"
                : "Сначала нажмите «Открыть приём»"
            }
            onClick={() => host("closeAnswers")}
          >
            Закрыть и проверить
          </button>
        </div>
        {error ? <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p> : null}

        <div className="grid2">
          <div className="card stack">
            <div className="muted">
              Слайд {(state?.slideIndex || 0) + 1} · {[slide?.round, slide?.code, slide?.type].filter(Boolean).join(" · ")}
            </div>
            <h2>{slide?.title}</h2>
            {slide?.subtitle ? <p className="muted">{slide.subtitle}</p> : null}
            {slide?.body ? <p style={{ whiteSpace: "pre-wrap" }}>{slide.body}</p> : null}
            {slide?.options?.length ? (
              <ul>
                {slide.options.map((o) => (
                  <li key={o.letter}>
                    <strong>{o.letter})</strong> {o.text}
                  </li>
                ))}
              </ul>
            ) : null}
            {slide?.answer ? (
              <div className="card" style={{ background: "#0b0f15" }}>
                <div className="kicker">Ключ (только пульт)</div>
                <div style={{ fontSize: 32, color: "var(--ok)", fontWeight: 800 }}>{slide.answer}</div>
                {slide.why ? <p className="muted">{slide.why}</p> : null}
              </div>
            ) : null}
          </div>

          <div className="stack">
            <div className="card">
              <h3>Таблица</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Стол</th>
                    <th>Σ</th>
                    <th>авто</th>
                    <th>ручн.</th>
                    <th>R5</th>
                  </tr>
                </thead>
                <tbody>
                  {(state?.leaderboard || []).map((row, i) => (
                    <tr key={row.id}>
                      <td>{i + 1}</td>
                      <td>{row.name}</td>
                      <td><strong>{row.total}</strong></td>
                      <td>{row.autoPoints}</td>
                      <td>{row.manualPoints}</td>
                      <td>{row.r5_bank}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card stack">
              <h3>Ручные баллы · R1 / станция</h3>
              <select value={manualTeam} onChange={(e) => setManualTeam(e.target.value)}>
                <option value="">Стол…</option>
                {(state?.teams || []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <select value={manualItem} onChange={(e) => setManualItem(e.target.value)}>
                {MANUAL_ITEMS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
              <input value={manualPts} onChange={(e) => setManualPts(e.target.value)} placeholder="Баллы" />
              <button
                type="button"
                disabled={!manualTeam}
                onClick={() =>
                  host("setManual", {
                    teamId: manualTeam,
                    itemId: manualItem,
                    points: Number(manualPts || 0),
                  })
                }
              >
                Записать баллы
              </button>
              <button type="button" className="secondary" onClick={() => host("resetR5Banks")}>
                Сбросить банки R5 → 5
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function HostPage() {
  return (
    <Suspense fallback={<main className="shell">Загрузка пульта…</main>}>
      <HostInner />
    </Suspense>
  );
}
