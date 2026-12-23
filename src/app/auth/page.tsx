
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";

export default function AuthPage() {
  const router = useRouter();
  const supabase = createClient();
  const {t}=useI18n();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (error) throw error;

        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setMessage(
            t("confirmEmail")
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        router.push("/");
        router.refresh();
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Произошла ошибка"
      );
    } finally {
      setLoading(false);
    }
  }

  async function resendConfirmation() {
    if (!email) {
      setMessage(t("emailRequired"));
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) throw error;

      setMessage(t("emailSent"));
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Не удалось отправить письмо."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell min-h-screen flex items-center justify-center p-5">
      <section className="panel w-full max-w-md p-7">
        <div className="text-center mb-8">
          <div className="flex justify-end mb-4"><LanguageSwitcher/></div><div className="text-3xl font-bold tracking-tight">studyflow</div>
          <p className="muted text-sm mt-2">
            Твоё пространство для подготовки к экзаменам
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setMessage("");
            }}
            className={`btn ${mode === "login" ? "btn-primary" : ""}`}
          >
            Вход
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("register");
              setMessage("");
            }}
            className={`btn ${mode === "register" ? "btn-primary" : ""}`}
          >
            Регистрация
          </button>
        </div>

        <h1 className="text-2xl font-bold mb-2">
          {mode === "login" ? t("welcomeBack") : t("createAccount")}
        </h1>

        <p className="muted text-sm mb-6">
          {mode === "login"
            ? t("loginDescription")
            : t("registerDescription")}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm block mb-2">{t("email")}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("emailPlaceholder")}
              className="w-full"
            />
          </div>

          <div>
            <label className="text-sm block mb-2">{t("password")}</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("passwordPlaceholder")}
              className="w-full"
            />
          </div>

          {message && (
            <p className="text-sm text-amber-300 break-words">{message}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary w-full"
          >
            {loading
              ? t("wait")
              : mode === "login"
                ? t("signIn")
                : t("createAccount")}
          </button>
        </form>

        {mode === "register" && (
          <button
            type="button"
            onClick={resendConfirmation}
            disabled={loading || !email}
            className="btn w-full mt-3"
          >
            Отправить письмо повторно
          </button>
        )}
      </section>
    </main>
  );
}
