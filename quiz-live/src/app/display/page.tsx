"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

type State = {
  title: string;
  acceptingAnswers: boolean;
  remainingSec: number;
  phase: string;
  slide: {
    type: string;
    code: string | null;
    round: string | null;
    title: string | null;
    subtitle: string | null;
    body: string | null;
    note: string | null;
    options: { letter: string; text: string }[] | null;
    revealed?: boolean;
    answer?: string | null;
    why?: string | null;
    question?: string | null;
  } | null;
  leaderboard: { name: string; total: number }[];
};

function DisplayInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const codeParam = (sp.get("code") || "").trim();
  const [code, setCode] = useState(codeParam);
  const [state, setState] = useState<State | null>(null);
  const [showBoard, setShowBoard] = useState(false);

  const refresh = useCallback(async () => {
    if (!codeParam) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(codeParam)}`);
    const data = await res.json();
    if (data.ok) setState(data.state);
  }, [codeParam]);

  useEffect(() => {
    if (!codeParam) return;
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [codeParam, refresh]);

  if (!codeParam) {
    return (
      <main className="shell">
        <div className="card stack" style={{ maxWidth: 480, margin: "10vh auto" }}>
          <div className="kicker">Проектор / зал</div>
          <h1>Экран на проектор</h1>
          <p className="muted">
            Без пульта и без ключей до раскрытия. Ведущий листает на ноутбуке, сюда
            выводится то же содержимое для зала.
          </p>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Код комнаты"
          />
          <button
            type="button"
            onClick={() =>
              router.push(`/display?code=${encodeURIComponent(code.trim())}`)
            }
          >
            Открыть экран
          </button>
        </div>
      </main>
    );
  }

  const slide = state?.slide;
  const open = !!state?.acceptingAnswers;

  return (
    <main
      className="shell"
      style={{ maxWidth: 1100, minHeight: "100vh", display: "flex", flexDirection: "column" }}
    >
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <div className="kicker">
          {state?.title || "Квиз"} · {codeParam}
          {slide?.round ? ` · ${slide.round}` : ""}
          {slide?.code ? ` · ${slide.code}` : ""}
        </div>
        <div className="row">
          <button type="button" className="secondary" onClick={() => setShowBoard((v) => !v)}>
            {showBoard ? "Слайд" : "Таблица"}
          </button>
          <div className={`timer ${open && (state?.remainingSec || 0) <= 10 ? "danger" : ""}`}>
            {open ? `${state?.remainingSec ?? 0}s` : slide?.revealed ? "ответ" : ""}
          </div>
        </div>
      </div>

      {showBoard ? (
        <div className="card" style={{ flex: 1 }}>
          <h2 style={{ fontSize: 40, marginBottom: 20 }}>Турнирная таблица</h2>
          <table className="table" style={{ fontSize: 28 }}>
            <thead>
              <tr>
                <th>#</th>
                <th>Стол</th>
                <th>Очки</th>
              </tr>
            </thead>
            <tbody>
              {(state?.leaderboard || []).map((row, i) => (
                <tr key={row.name}>
                  <td>{i + 1}</td>
                  <td>{row.name}</td>
                  <td>
                    <strong>{row.total}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card stack" style={{ flex: 1, padding: 36 }}>
          {slide ? (
            <>
              <h1 style={{ fontSize: slide.type === "question" ? 40 : 48, lineHeight: 1.25 }}>
                {slide.title}
              </h1>
              {slide.subtitle ? (
                <p className="muted" style={{ fontSize: 24 }}>
                  {slide.subtitle}
                </p>
              ) : null}
              {slide.body ? (
                <p style={{ whiteSpace: "pre-wrap", fontSize: 26, margin: 0 }}>{slide.body}</p>
              ) : null}
              {slide.options?.length ? (
                <div className="stack" style={{ marginTop: 12 }}>
                  {slide.options.map((o) => (
                    <div key={o.letter} className="opt" style={{ fontSize: 26, cursor: "default" }}>
                      <span className="letter">{o.letter}</span>
                      <span>{o.text}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {slide.note ? (
                <p className="muted" style={{ fontSize: 20 }}>
                  {slide.note}
                </p>
              ) : null}
              {slide.revealed && slide.answer ? (
                <div
                  className="card"
                  style={{ background: "#0b0f15", marginTop: 16, padding: 28 }}
                >
                  <div className="kicker">Правильный ответ</div>
                  <div style={{ fontSize: 64, color: "var(--ok)", fontWeight: 800 }}>
                    {slide.answer}
                  </div>
                  {slide.question && slide.type === "answer" ? (
                    <p className="muted" style={{ fontSize: 22 }}>
                      {slide.question}
                    </p>
                  ) : null}
                  {slide.why ? <p style={{ fontSize: 24 }}>{slide.why}</p> : null}
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted" style={{ fontSize: 28 }}>
              Ждём ведущего…
            </p>
          )}
        </div>
      )}
    </main>
  );
}

export default function DisplayPage() {
  return (
    <Suspense fallback={<main className="shell">Экран…</main>}>
      <DisplayInner />
    </Suspense>
  );
}
