import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Квиз · живой стол",
  description: "Ведущий ведёт, столы отвечают с одного устройства",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
