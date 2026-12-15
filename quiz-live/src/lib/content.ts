import slidesJson from "../../content/slides.json";

export type SlideOption = { letter: string; text: string };

export type Slide = {
  type: string;
  id: string | null;
  code: string | null;
  round: string | null;
  title: string | null;
  subtitle: string | null;
  meta: string | null;
  body: string | null;
  note: string | null;
  options: SlideOption[] | null;
  answer: string | null;
  question: string | null;
  why: string | null;
  multi: boolean;
  timer: number | null;
  image: string | null;
  items: string[] | null;
};

export const SLIDES = slidesJson as Slide[];

export function slideKey(s: Slide, index: number): string {
  return s.id || s.code || `slide-${index}`;
}

export function isQuestion(s: Slide): boolean {
  return s.type === "question";
}

export function isR1Task(s: Slide): boolean {
  return s.type === "task" && !!s.id && s.id.startsWith("r1-");
}

export function isStation(s: Slide): boolean {
  return !!s.id && (s.id === "station" || s.id.startsWith("station-"));
}

/** Normalize team answer vs key (letters, commas, case). */
export function answersMatch(given: string, key: string, multi: boolean): boolean {
  const norm = (v: string) =>
    v
      .toUpperCase()
      .replace(/Ё/g, "Е")
      .replace(/[^0-9A-ZА-Я,]/g, "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .sort()
      .join(",");
  if (multi) return norm(given) === norm(key);
  // single: first letter or full letter string
  const g = norm(given).split(",")[0] || "";
  const k = norm(key).split(",")[0] || "";
  return g === k;
}

export { MANUAL_ITEMS } from "./manual-items";
