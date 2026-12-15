"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [tab, setTab] = useState<"join" | "create" | "host">("join");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [title, setTitle] = useState("Квиз вечера");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    setError("");
    try {
      const roomCode = code.trim().toUpperCase();
      let savedToken = "";
      try {
        const raw = localStorage.getItem(`quizTeam:${roomCode}:${name.trim()}`);
        if (raw) savedToken = JSON.parse(raw).token || "";
      } catch {
        /* ignore */
      }
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, token: savedToken || undefined }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Ошибка");
      localStorage.setItem(
        `quizTeam:${roomCode}:${data.team.name}`,
        JSON.stringify({
          room: roomCode,
          teamId: data.team.id,
          name: data.team.name,
          token: data.team.token,
        }),
      );
      router.push(
        `/play?code=${encodeURIComponent(code.trim())}&teamId=${encodeURIComponent(data.team.id)}&token=${encodeURIComponent(data.team.token)}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, password, title }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Ошибка");
      sessionStorage.setItem(`quizHost:${data.room.code}`, password);
      router.push(`/host?code=${encodeURIComponent(data.room.code)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  function goHost() {
    sessionStorage.setItem(`quizHost:${code.trim().toUpperCase()}`, password);
    router.push(`/host?code=${encodeURIComponent(code.trim())}`);
  }

  return (
    <main className="shell">
      <div className="card stack" style={{ maxWidth: 520, margin: "40px auto" }}>
        <div className="kicker">Режим · стол = 1 устройство</div>
        <h1>Живой квиз</h1>
        <p className="muted">
          Команда — по коду и названию стола. Ведущий/помощник — один пароль.
          На проектор — отдельный экран «Зал» (без пульта и без ключей до раскрытия).
        </p>
        <div className="row">
          <button type="button" className={tab === "join" ? "" : "secondary"} onClick={() => setTab("join")}>
            Стол
          </button>
          <button type="button" className={tab === "host" ? "" : "secondary"} onClick={() => setTab("host")}>
            Ведущий
          </button>
          <button type="button" className={tab === "create" ? "" : "secondary"} onClick={() => setTab("create")}>
            Создать комнату
          </button>
        </div>

        <a
          href="/display"
          style={{
            display: "block",
            textAlign: "center",
            padding: "14px 16px",
            borderRadius: 12,
            textDecoration: "none",
            border: "1px solid var(--accent2)",
            color: "var(--text)",
            background: "rgba(94, 200, 192, 0.12)",
            fontWeight: 800,
          }}
        >
          Открыть экран на проектор (зал)
        </a>

        {tab === "join" && (
          <div className="stack">
            <label className="stack">
              <span className="muted">Код комнаты</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ALFA16" />
            </label>
            <label className="stack">
              <span className="muted">Название стола / команды</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Стол 3 · Деплойщики" />
            </label>
            <button type="button" disabled={busy} onClick={join}>
              Войти за стол
            </button>
          </div>
        )}

        {tab === "host" && (
          <div className="stack">
            <label className="stack">
              <span className="muted">Код комнаты</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <label className="stack">
              <span className="muted">Пароль ведущего / помощника</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Тот же пароль, что при создании комнаты (от 8 символов).
            </p>
            <button type="button" onClick={goHost}>
              Открыть пульт
            </button>
          </div>
        )}

        {tab === "create" && (
          <div className="stack">
            <label className="stack">
              <span className="muted">Код комнаты</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ALFA16" />
            </label>
            <label className="stack">
              <span className="muted">Название</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="stack">
              <span className="muted">Пароль ведущего (= помощник)</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="минимум 8 символов"
              />
            </label>
            <button type="button" disabled={busy} onClick={create}>
              Создать и открыть пульт
            </button>
          </div>
        )}

        {error ? <p style={{ color: "var(--danger)", margin: 0 }}>{error}</p> : null}
      </div>
    </main>
  );
}
