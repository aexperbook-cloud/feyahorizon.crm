import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Gift, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { readApiJson } from '../lib/crmRules.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import { COMPANY_MOTTO_SIGNATURE, COMPANY_MOTTO_TEXT } from '../lib/i18n.ts';
import type { StaffUser } from '../types/crm.ts';

interface LoginScreenProps {
  onAuthenticated: (token: string, user: StaffUser) => void;
  onOpenPortal: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onAuthenticated,
  onOpenPortal,
}) => {
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean>(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [gmail, setGmail] = useState('');
  const [fullName, setFullName] = useState('Feya Super Admin');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    const loadStatus = async (attempt = 0) => {
      try {
        const resp = await fetch('/api/auth/status');
        const parsed = await readApiJson<{ needsBootstrap?: boolean }>(resp);
        if (!active) return;
        if (parsed.ok) {
          setNeedsBootstrap(Boolean(parsed.data.needsBootstrap));
          setLoadingStatus(false);
          return;
        }
      } catch {
        // retry once on transient startup
      }
      if (!active) return;
      if (attempt < 1) {
        window.setTimeout(() => loadStatus(attempt + 1), 650);
      } else {
        setLoadingStatus(false);
      }
    };
    loadStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, password }),
      });
      const parsed = await readApiJson<{ token?: string; user?: StaffUser }>(resp);
      if (!parsed.ok || !parsed.data.token || !parsed.data.user) {
        setError(parsed.error || 'Sozlashda xatolik yuz berdi');
        return;
      }
      onAuthenticated(parsed.data.token, parsed.data.user);
    } catch {
      setError('Server bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          gmail: gmail.trim() || undefined,
        }),
      });
      const parsed = await readApiJson<{ token?: string; user?: StaffUser }>(resp);
      if (!parsed.ok || !parsed.data.token || !parsed.data.user) {
        setError(parsed.error || 'Kirish rad etildi');
        return;
      }
      onAuthenticated(parsed.data.token, parsed.data.user);
    } catch {
      setError('Server bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    if (!username.trim() || !password) {
      setError(
        'Istalgan @gmail.com pochta bilan Super Admin sifatida kirish uchun avval yuqoridagi Login va Parolni kiriting.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const resp = await fetch('/api/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          username: username.trim(),
          password,
        }),
      });
      const parsed = await readApiJson<{ token?: string; user?: StaffUser }>(resp);
      if (!parsed.ok || !parsed.data.token || !parsed.data.user) {
        setError(parsed.error || 'Google hisobi yoki Super Admin login/paroli tasdiqlanmadi');
        return;
      }
      onAuthenticated(parsed.data.token, parsed.data.user);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google oynasi yopildi. Qayta urinib ko‘ring.');
      } else if (code === 'auth/popup-blocked') {
        setError('Brauzer Google kirish oynasini blokladi. Ruxsat bering yoki oddiy login/paroldan foydalaning.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('Ushbu domen Google Auth uchun ruxsat etilmagan. Yuqoridagi Gmail + Login/Parol formasidan foydalaning.');
      } else {
        setError('Google orqali kirishda xatolik yuz berdi. Login, parol va Gmail orqali kirishingiz mumkin.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#FFEBF3] dark:bg-[#180D13]">
      {/* Global Embossed Motto Strip */}
      <div className="w-full bg-gradient-to-r from-[#FBCFE8] via-[#FCE7F3] to-[#FBCFE8] dark:bg-[#2B1722] border-b border-pink-300/80 dark:border-pink-900/50 px-4 py-1.5 text-center shrink-0">
        <p className="font-display font-semibold text-[11px] sm:text-xs embossed-motto">
          {COMPANY_MOTTO_TEXT}{' '}
          <span className="font-bold italic text-[#BE185D] dark:text-pink-200">
            {COMPANY_MOTTO_SIGNATURE}
          </span>
        </p>
      </div>

      <div className="flex-1 lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-12 overflow-y-auto">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C94A7C] flex items-center justify-center text-white font-display font-bold text-lg shadow-xs">
                F
              </div>
              <div>
                <h1 className="text-lg font-display font-bold tracking-tight text-[#2B1622] dark:text-rose-50">
                  Feya Business CRM <span className="text-[#9D174D] dark:text-pink-300">.uz</span>
                </h1>
                <p className="text-xs text-[#7D5A68] dark:text-pink-200/75">
                  feyabusinesscrm.uz · Klinika, Do‘kon va Avia CRM
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPortal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-semibold text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/50 transition whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Mijozlar Kabineti
            </button>
          </div>

          <div className="max-w-md w-full mx-auto my-6 space-y-4">
            <div className="bg-white dark:bg-[#22131B] border border-pink-200/80 dark:border-pink-900/50 rounded-2xl p-6 sm:p-7 shadow-xs">
              <h2 className="text-2xl font-display font-bold text-[#2B1622] dark:text-rose-50">
                {needsBootstrap ? 'Super Adminni faollashtirish' : 'Tizimga kirish'}
              </h2>
              <p className="mt-1.5 text-sm text-[#7D5A68] dark:text-pink-200/75">
                {needsBootstrap
                  ? 'Birinchi kirishda Super Admin (login: admin) parolini o‘rnating. Ushbu parol serverda xavfsiz xeshlanadi.'
                  : 'Super Admin hamda xodimlar o‘z login va paroli orqali tizimga kiradi.'}
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              {loadingStatus ? (
                <div className="mt-6 h-40 rounded-xl bg-pink-100/70 dark:bg-pink-950/40 animate-pulse" />
              ) : needsBootstrap ? (
                <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="bootstrap-name"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Rahbar ismi-familiyasi
                    </label>
                    <input
                      id="bootstrap-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3.5 py-2.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="bootstrap-login"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Super Admin logini
                    </label>
                    <input
                      id="bootstrap-login"
                      type="text"
                      value="admin"
                      readOnly
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3.5 py-2.5 text-sm text-[#7D5A68] dark:text-pink-200/75 font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="bootstrap-pass"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Yangi parol (kamida 6 belgi)
                    </label>
                    <div className="relative">
                      <input
                        id="bootstrap-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Kamida 6 ta belgi"
                        className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] pl-3.5 pr-10 py-2.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white py-2.5 px-4 text-sm font-semibold transition disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Parolni saqlash va kirish
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasswordLogin} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="login-username"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Login
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#7D5A68] absolute left-3 top-3" />
                      <input
                        id="login-username"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Super Admin bergan login"
                        className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] pl-9 pr-3.5 py-2.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Parol
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#7D5A68] absolute left-3 top-3" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] pl-9 pr-10 py-2.5 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 text-[#7D5A68] hover:text-[#2B1622] dark:hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="login-gmail"
                      className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1.5"
                    >
                      Gmail pochta (Super Admin uchun — istalgan @gmail.com, ixtiyoriy)
                    </label>
                    <input
                      id="login-gmail"
                      type="email"
                      value={gmail}
                      onChange={(e) => setGmail(e.target.value)}
                      placeholder="masalan: meningpochtam@gmail.com"
                      className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3.5 py-2 text-sm text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white py-2.5 px-4 text-sm font-semibold transition disabled:opacity-60"
                  >
                    <LogIn className="w-4 h-4" />
                    Kirish
                  </button>
                </form>
              )}

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-pink-100 dark:border-pink-900/50" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white dark:bg-[#22131B] px-3 text-[#7D5A68] dark:text-pink-200/70">yoki Google OAuth</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] py-2.5 px-4 text-sm font-medium text-[#2B1622] dark:text-rose-50 hover:bg-[#FCE7F3] dark:hover:bg-pink-950/50 transition"
              >
                Istalgan Gmail bilan kirish (Login + Parol shart)
              </button>
              <p className="mt-2 text-[11px] text-center text-[#7D5A68] dark:text-pink-200/70">
                Super Admin har qanday @gmail.com hisobidan kira oladi, lekin aniq Super Admin login va paroli tekshiriladi.
              </p>
            </div>

            <div className="bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/50 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#2B1622] dark:text-rose-50">
                  Mijozmisiz? Keshbek va retseptni tekshiring
                </div>
                <div className="text-[11px] text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
                  Telefon raqami orqali shaxsiy kabinetga kiring
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPortal}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition"
              >
                Ochish
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-xs text-[#7D5A68] dark:text-pink-200/75">
            Feya Business CRM .uz (feyabusinesscrm.uz) · Barcha ma’lumotlar server RBAC va audit nazorati ostida.
          </p>
        </div>

        <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-[#FFDCEB] dark:bg-[#2B1520] border-l border-pink-200/80 dark:border-pink-900/50">
          <img
            src="/assets/images/feya_login_hero_1796874606049.jpg"
            alt="Feya Business CRM .uz klinikasi va kosmetika do‘koni"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#FFF5F8] via-[#FFF0F5]/55 to-white/15 dark:from-[#1A0D14] dark:via-[#22131B]/65 dark:to-transparent flex items-end p-8 pb-10">
            <div className="max-w-lg rounded-2xl bg-white/85 dark:bg-[#22131B]/90 backdrop-blur-md border border-pink-200/90 dark:border-pink-800/60 p-6 shadow-sm">
              <p className="text-xs font-semibold tracking-wider text-[#C94A7C] dark:text-pink-300 uppercase">
                Feya Business CRM .uz · Beauty &amp; Care
              </p>
              <h2 className="mt-2 text-2xl xl:text-3xl font-display font-bold leading-tight text-balance text-[#2B1622] dark:text-rose-50">
                Kosmetologiya klinikasi, do‘kon POS va 24/7 AI maslahatchi — yagona tizimda.
              </h2>
              <p className="mt-2.5 text-sm text-[#5C3A47] dark:text-pink-100/85 leading-relaxed">
                Tungi lidlarni avtomatik yig‘ish, shifokor qabul taqvimi, bir bosishda chek yakunlash, nasiya nazorati va xodimlar oyligini avtomatik hisoblash real vaqtda ishlaydi.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
