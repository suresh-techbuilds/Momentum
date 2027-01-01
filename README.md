# MOMENTUM — Local-First Goal, Task, Schedule & Analytics App

**MOMENTUM** is a calm, local-first productivity and goal-tracking application built with **React 18 + TypeScript + Vite + Tauri v2 + SQLite**. Designed for both **Windows Desktop** and **Android**, it keeps all data offline on your device in a relational SQLite database (`momentum.db`) with JSON backup/restore, a seeded 2027 personal roadmap, a LeetCode 600-problem tracker, recurring tasks, calendar views, a Pomodoro/deep-work focus timer, and Recharts analytics.

---

## Key Features

- **Offline-First SQLite Storage (`momentum.db`)**: Powered by `@tauri-apps/plugin-sql` with foreign-key enforcement, versioned migrations (`schema_migrations`), and automatic `localStorage` fallback when previewing in a standard web browser.
- **Goals & Milestones**: Category-organized annual roadmap with progress auto-calculation (milestones → linked tasks → numeric target), manual override support, target dates, and a dedicated **LeetCode 600 Tracker** (`+1`, `+5`, custom increment, completion history).
- **Tasks & Recurrence**: Prioritized tasks (`low`, `medium`, `high`, `critical`), subtasks, goal/milestone linkage, time estimates, overdue detection, and recurrence rules (`daily`, `weekdays` Mon–Fri, `mon_sat` Mon–Sat, `weekly` custom days, `monthly`).
- **Daily Schedule & Calendar**: Pre-configured daily routine blocks (Wake `06:00`, College `08:00–17:00` Mon–Sat, Evening Study, Flexible Fitness, Bedtime `22:00` in `Asia/Kolkata`) alongside Month, Week, and Agenda views that project recurring task occurrences.
- **Focus Timer & Completions**: Built-in Pomodoro / deep-work session timer that records completed focus minutes linked to tasks, goals, and categories.
- **Reminders & Notifications**: Due-reminder scheduler with snooze (`+10m`, `+30m`, `+1h`), dismiss, recurring reminder advancement, native OS notification dispatch via `@tauri-apps/plugin-notification`, Web Notification API fallback, and guaranteed in-app alert banners.
- **Analytics Dashboard**: Weekly task & focus breakdown, 12-month 2027 overview, 14-day productivity trend, category distribution, top goals progress, and cumulative LeetCode curve.
- **Aqua Splash Visual System**: Calm dark obsidian canvas (`#10191A`) with aqua mint (`#6AD8C9`), deep teal (`#2F8F8B`), soft seafoam (`#7AE6D6`), and warm sand (`#C9B48B`) accents, live theme presets (`Dark`, `Elevated`, `High Contrast`), custom accent pickers with live WCAG contrast ratio checks, and responsive desktop rail + mobile bottom navigation.
- **Backup & Restore**: One-click full database export to versioned JSON with strict referential-integrity validation before import.

---

## Architecture & Directory Structure

```text
momentum/
├── index.html                      # Web/WebView entry point & Inter font import
├── package.json                    # Scripts, dependencies, and Vitest tooling
├── vite.config.ts                  # Vite + React build config (Tauri-compatible port 1420)
├── vitest.config.ts                # jsdom test environment & @ alias config
├── tsconfig.json                   # Strict TypeScript compiler configuration
├── public/
│   └── favicon.svg                 # Aqua Splash SVG favicon
├── src/
│   ├── main.tsx                    # React root mounting
│   ├── App.tsx                     # Root router, shell, and ErrorBoundary
│   ├── database/
│   │   ├── schema.sql              # Relational SQLite schema (12 tables + 13 indexes)
│   │   ├── migrations.ts           # Versioned SQL migration runner
│   │   ├── types.ts                # Shared domain TypeScript interfaces
│   │   ├── repository.ts           # MomentumRepository storage contract
│   │   ├── sqliteRepository.ts     # Tauri SQLite implementation (momentum.db)
│   │   ├── localStorageRepository.ts # Browser preview fallback repository
│   │   ├── seed.ts                 # 2027 roadmap, categories, schedules & defaults
│   │   ├── validation.ts           # Input validators & ValidationError
│   │   ├── backupService.ts        # JSON snapshot serialization, validation & I/O
│   │   └── index.ts                # Runtime repository factory
│   ├── modules/
│   │   ├── goals/goalLogic.ts      # Progress computation, status derivation, deadlines
│   │   ├── tasks/taskLogic.ts      # Recurrence math, calendar projection, sorting
│   │   ├── reminders/reminderLogic.ts # Due checks, snooze, recurring advancement
│   │   └── analytics/analyticsLogic.ts # Weekly/monthly/trend/category/LeetCode series
│   ├── services/
│   │   ├── appContext.tsx          # Central state store, actions, reminder loop, focus timer
│   │   ├── dateService.ts          # Timezone-safe (Asia/Kolkata) calendar utilities
│   │   ├── contrastService.ts      # WCAG luminance & contrast evaluation
│   │   ├── notificationService.ts  # Tauri / Web / In-App notification bridge
│   │   ├── idService.ts            # Collision-resistant entity IDs
│   │   └── errorService.ts         # Toast types & error normalization
│   ├── components/                 # AppShell, BrandMark, ProgressRing, FocusTimer, etc.
│   ├── pages/                      # Dashboard, Goals, Tasks, Calendar, Analytics, Settings
│   └── styles/                     # tokens.css & global.css (Aqua Splash design system)
├── src-tauri/
│   ├── Cargo.toml                  # Rust crate + Tauri v2 plugins (sql, notification, fs, dialog)
│   ├── tauri.conf.json             # App identifier, window config, bundle icons
│   ├── capabilities/default.json   # Explicit Tauri v2 plugin permissions
│   ├── icons/                      # Aqua Splash app icons (32, 128, 128@2x, 512, .ico, .svg)
│   └── src/
│       ├── lib.rs                  # Tauri builder & plugin registration (desktop + mobile entry)
│       └── main.rs                 # Windows desktop binary entrypoint
└── tests/                          # Vitest unit & component tests
```

---

## Local Development (Web Preview)

Prerequisites: **Node.js 20+** and **npm 10+**.

```bash
cd momentum
npm install
npm run dev
```

Open `http://localhost:1420` in your browser. In web preview mode, MOMENTUM automatically uses `LocalStorageRepository` so every page, chart, timer, and JSON backup/restore flow works immediately without native bindings.

---

## Running Tests & Type Checks

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run (all unit & component test suites)
npm run build       # tsc + vite production bundle into dist/
```

---

## Building for Windows Desktop (Tauri v2)

### Prerequisites
1. **Node.js 20+**
2. **Rust toolchain** (`rustup` + `cargo` stable)
3. **Microsoft Visual Studio C++ Build Tools** (Desktop development with C++ workload)
4. **WebView2 Runtime** (pre-installed on Windows 10/11)

### Run & Package
```bash
npm install
npm run tauri:dev      # Live-reload Windows desktop window with SQLite momentum.db
npm run tauri:build    # Generates NSIS/MSI installer in src-tauri/target/release/bundle/
```

---

## Building for Android (Tauri v2 Mobile)

### Prerequisites
1. **Android Studio** with **Android SDK Platform 34+**, **Android SDK Build-Tools**, and **Android NDK** installed.
2. Set environment variables:
   - `ANDROID_HOME` (e.g., `%LOCALAPPDATA%\Android\Sdk` or `~/Android/Sdk`)
   - `NDK_HOME` (e.g., `$ANDROID_HOME/ndk/<version>`)
   - `JAVA_HOME` (JDK 17 bundled with Android Studio)
3. Install Rust Android targets:
   ```bash
   rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
   ```

### Initialize & Build APK / AAB
```bash
npm install
npm run tauri:android:init    # Generates src-tauri/gen/android/ Gradle project once
npm run tauri:android:dev     # Deploy to connected Android device or emulator
npm run tauri:android:build   # Builds release APK / AAB
```

---

## Platform & Notification Caveats

- **Native OS Notifications**: Inside Tauri desktop and Android builds, MOMENTUM requests OS notification permission and dispatches alerts via `@tauri-apps/plugin-notification`.
  - On **Windows**, notifications respect system Focus Assist / Do Not Disturb settings.
  - On **Android 13+**, `POST_NOTIFICATIONS` permission is required, and background wake-ups while the app is closed or swiped away can be deferred by Android Doze / OEM battery optimization unless battery optimization is relaxed for MOMENTUM.
- **Browser Preview**: Uses the Web Notification API only while the browser tab remains open and permission is granted.
- **Guaranteed Fallback**: Regardless of OS permission state, due reminders always surface inside the app's persistent reminder banner and record their delivery status (`sent_native`, `sent_web`, `shown_in_app`, `permission_denied`, `unsupported`, or `failed`).

---

## Database Schema & Backup Integrity

`src/database/schema.sql` defines 12 relational tables with `PRAGMA foreign_keys = ON`:
`schema_migrations`, `categories`, `goals`, `milestones`, `tasks`, `subtasks`, `schedules`, `reminders`, `completions`, `focus_sessions`, `settings`, and `activity_history`.

Before restoring any JSON backup, `validateBackupJson()` checks schema version compatibility, required collections, and foreign-key referential integrity across categories, goals, milestones, tasks, subtasks, and reminders so malformed files cannot corrupt your workspace.
