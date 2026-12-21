# RASANO Web Messenger

پیام‌رسان وب دو‌زبانه (پیش‌فرض فارسی RTL و پشتیبانی کامل از انگلیسی LTR) با رابط کاربری الهام‌گرفته از **Telegram Desktop / Web**، قابلیت نصب به‌صورت **PWA** روی ویندوز، مک و iOS Safari، هوش مصنوعی محلی **ATLAS AI** (۱۰۰٪ آفلاین و سمت کلاینت) و همگام‌سازی زنده با همان بک‌اند Firebase نسخه اندروید.

A bilingual (Persian RTL default + English LTR) Telegram-inspired web messenger built with **React + TypeScript + Tailwind CSS v4 + Vite + PWA**, sharing the exact same named Firebase Firestore backend and wire protocol as the RASANO Android app.

---

## Features | امکانات

- **Telegram-inspired UI (Day & Night)** — Side navigation drawer, folder tabs (`All` / `Personal` / `Groups` / `Saved`), rounded search bar, deterministic gradient avatars, subtle doodle chat wallpaper, grouped bubbles with corner tails, date separators, inline timestamps & read checks, quick emoji picker, scroll-to-bottom button, `Esc` shortcuts, and collapsible Chat Info panel.
- **Full Firebase Android Sync** — Connects directly to the shared named Firestore database (`ai-studio-android-remixorv-08077b02-57d2-479d-a7c3-0b0134b3c531`) using the compatible `__orvex_v1__:` wire protocol, including outgoing messages sent from Android.
- **Rich Messaging Features** — Saved Messages, 1:1 chats via `@username`, group chats, reply, forward, edit, delete, **voice message recording & inline audio playback**, **full-screen image lightbox**, **smart message templates**, **emoji reactions**, **pinned messages**, **per-chat unsent drafts**, **one-tap bookmark to Saved Messages**, **chat export (TXT / JSON)**, and chunked media upload/download (`/media_relay`).
- **Authentication & Security** — Email/Password sign in, registration with atomic username reservation, password strength meter, password reset, Google Sign-In popup, URL sanitization, safe file/media validation, and automatic EXIF removal on images.
- **Offline ATLAS AI (100% On-Device, No API Key)** — Writing polish, line sorting, link cleaning & tones, smart templates, reading analyzer (intent, IBAN/card, `@mentions`, `#hashtags` & auto-sum), offline bidirectional translator, instant local search (5 filters), conversation summary, quick replies & sentence completion, calculator + 12 unit groups (including Toman/Rial, pressure & angle), exact Shamsi/Gregorian date converter, loan & profit margin calculator, Personal ML + Crowd ML sync, Canvas image/Gzip file compressor, and Turbo Shield caching.
- **PWA & Offline Cache** — Installable on Windows/Mac (Chrome/Edge) and iPhone/iPad (Safari → Share → Add to Home Screen), with IndexedDB local caching.

*کاری از گروه توسعه B&B STUDIO*

---

## Project Structure | ساختار پوشه‌ها

```text
rasano-web/
├── public/                        # Static PWA manifest & app icons
├── src/
│   ├── components/                # Clean flat UI components (no nested subfolders)
│   │   ├── AtlasAI.tsx            # 100% offline ATLAS AI tools & Crowd ML sync
│   │   ├── AuthScreen.tsx         # Sign-in, Register, Reset & Firebase config
│   │   ├── ChatInfoDrawer.tsx     # Chat details, stats & TXT/JSON export
│   │   ├── ChatSidebar.tsx        # Drawer, folder tabs, search & thread list
│   │   ├── ChatWindow.tsx         # Bubbles, lightbox, templates, voice, pins & drafts
│   │   ├── MediaOptimizeModal.tsx # Local image/Gzip optimizer before upload
│   │   ├── Modals.tsx             # Forward, New Group & Username Claim modals
│   │   ├── PWAInstallGuide.tsx    # Install prompt & iOS/desktop instructions
│   │   ├── SettingsView.tsx       # Profile, appearance, language, security & sign out
│   │   ├── SplashScreen.tsx       # Animated entrance screen
│   │   └── UI.tsx                 # Shared RasanoLogo, Avatar & ErrorBoundary
│   ├── hooks/
│   │   └── appHooks.ts            # useOnlineStatus & usePWAInstall
│   ├── i18n/
│   │   └── translations.ts        # Persian (RTL) & English (LTR) strings
│   ├── services/                  # Firebase, wire protocol, IDB, compressor & ATLAS AI
│   │   ├── atlasEngine.ts
│   │   ├── atlasPersonalMemory.ts
│   │   ├── atlasTextEngine.ts
│   │   ├── atlasTranslator.ts
│   │   ├── firebaseClient.ts
│   │   ├── idb.ts
│   │   ├── mediaCompressor.ts
│   │   ├── messengerService.ts
│   │   ├── turboShield.ts
│   │   └── wireProtocol.ts
│   ├── types/
│   │   └── rasano.ts              # Shared TypeScript interfaces
│   ├── utils/
│   │   └── security.ts            # URL/MIME/file/password safety helpers
│   ├── App.tsx
│   ├── index.css                  # Tailwind v4 + Telegram theme vars & animations
│   └── main.tsx                   # App entry wrapped in ErrorBoundary
├── .env.example
├── .gitignore
├── firebase-applet-config.example.json
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Shared Firebase Schema | ساختار دیتابیس مشترک

- `/users/{uid}` — Private user profile & `readWatermarks`
- `/users/{uid}/vault_messages/{messageId}` — Synced message archive across Android & Web
- `/public_profiles/{uid}` — Searchable public profile
- `/usernames/{usernameLower}` — Unique lowercase username reservation (`[a-z0-9_]{3,30}`)
- `/relay_messages/{messageId}` — Delivery queue (stored locally + vaulted, then deleted)
- `/media_relay/{fileId}` & `/chunks/{chunkIndex}` — Chunked base64 file/image relay
- `/crowd_lexicon/{entryId}` — Synced vocabulary entries for ATLAS AI

---

## Local Setup & GitHub Upload | راه‌اندازی و انتشار روی گیت‌هاب

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy configuration templates if cloning fresh:
   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   cp .env.example .env.local
   ```
   Fill in your Firebase **Web App** `apiKey` and `appId` from **Firebase Console → Project Settings → Your apps**.
   Make sure your deployment domain is added under **Firebase Authentication → Settings → Authorized domains**.
3. Run development server:
   ```bash
   npm run dev
   ```
4. Build standalone single-file production bundle (`dist/index.html` opens directly in any browser, even via `file://`, and works on GitHub Pages / static hosts):
   ```bash
   npm run build
   ```
5. Push to GitHub (includes `.github/workflows/deploy.yml` for automatic GitHub Pages deployment):
   ```bash
   git init
   git add .
   git commit -m "Initial RASANO Web Messenger"
   git branch -M main
   git remote add origin <your-repo-url>
   git push -u origin main
   ```

> **Note:** `node_modules/`, `dist/`, `dev-dist/`, and `.env.local` are excluded in `.gitignore`. Keep `firebase-applet-config.json` private or use `firebase-applet-config.example.json` if publishing to a public repository.

---

## Build Verification

```bash
npm run lint    # TypeScript type-check (tsc --noEmit)
npm run build   # Production Vite + PWA bundle
```
