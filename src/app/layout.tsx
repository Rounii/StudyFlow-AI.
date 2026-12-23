import "./globals.css";
import type { Metadata } from "next";
import { LanguageProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "StudyFlow — подготовка к экзаменам",
  description: "Учебная платформа: конспекты, карточки и тесты из ваших лекций.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ru"><body><LanguageProvider>{children}</LanguageProvider></body></html>;
}
