# FEYA BUSINESS CRM — Arxitektura, Ishga Tushirish va Deploy Yo‘riqnomasi

## 1. Loyiha papkalari tuzilmasi
- `server.ts` — Express API server, scrypt autentifikatsiya, RBAC middleware, PII filtrlash, webhooklar (Telegram, Instagram, IP-telefoniya), Vite SSR/static xizmati.
- `src/server/store.ts` — Server ma’lumotlar bazasi va parol xeshlash moduli.
- `src/types/crm.ts` — Barcha modullar uchun TypeScript interfeyslari.
- `src/lib/crmRules.ts` — Sof biznes mantiq (telefon normallashtirish, dublikat aniqlash, qabul vaqti konflikti, chipta komissiyasi, kassa hisobi, RBAC ruxsatlari, CSV himoyasi).
- `src/lib/firebase.ts` va `src/lib/firebase-admin.ts` — Firebase Auth va Firestore integratsiyasi.
- `firestore.rules` va `firebase-blueprint.json` — Qat’iy Firestore xavfsizlik qoidalari va ma’lumotlar sxemasi.
- `src/components/` — SuperDashboard, BeautyClinicView, AviaKassaView, CosmeticsStoreView, UnifiedCustomersView, CommsCenterView, FinanceView, StaffAuditView, LoginScreen, PWAWidgets.

## 2. Ishga tushirish buyruqlari
```bash
npm install
npx tsx --test src/lib/crmRules.test.ts
npm run dev
```

## 3. Production build va Docker deploy
```bash
npm run build
docker compose up -d --build
```

## 4. Kerakli API integratsiyalari (.env)
- `ADMIN_PASSCODE` — Super Admin parolini muhit o‘zgaruvchisi orqali belgilash (bo‘sh bo‘lsa birinchi kirishda o‘rnatiladi).
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` — Telegram Bot API.
- `META_ACCESS_TOKEN`, `META_IG_ACCOUNT_ID`, `META_WEBHOOK_VERIFY_TOKEN` — Instagram Professional Messaging API.
- `IP_TELEPHONY_API_URL`, `IP_TELEPHONY_API_KEY` — IP-telefoniya provayderi.
- `GDS_API_URL`, `GDS_API_KEY` — Aviachiptalar GDS API.
