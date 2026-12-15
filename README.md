# QuietDesk V2 — Real-Time Collaborative Notes (Next.js + TypeScript + Yjs + Supabase)

> **Phiên bản V2 (Modern Full-Stack TypeScript):** Nâng cấp kiến trúc toàn diện từ bản V1 (`tdtu-notes-v1-laravel`: Laravel 11 + PHP + Blade + Bootstrap 5 + Summernote + MySQL + Node.js Socket.IO) sang **Next.js 15, React 19, TypeScript, Tailwind CSS v4, Tiptap v3, Yjs CRDT (`y-indexeddb`) và Supabase (PostgreSQL + RLS + Realtime + Storage)**.

- **Live Demo (Vercel):** [https://quietdesk-v2-nextjs.vercel.app](https://quietdesk-v2-nextjs.vercel.app)
- **Phiên bản V1 Legacy (Laravel + PHP + Bootstrap + Socket.IO):** `https://github.com/Thien0603/tdtu-notes-v1-laravel`
- **Design System:** [DESIGN.md](./DESIGN.md) (*"The Quiet Study Desk"*)
- **Hướng dẫn Deploy chi tiết:** [DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md)

---

## 1. Điểm nhấn Kỹ thuật (30-Second Overview)

| Hạng mục | Giải pháp triển khai | Giá trị cốt lõi |
| :--- | :--- | :--- |
| **Đồng bộ Real-Time & Offline** | **Yjs CRDT** + **`y-indexeddb`** + Supabase Realtime Broadcast/Presence | Nhiều tab/người cùng sửa không ghi đè mất dữ liệu; tự lưu cục bộ khi mất mạng và hợp nhất tự động khi có kết nối lại. |
| **Trình soạn thảo hiện đại** | **Tiptap v3** (`@tiptap/y-tiptap`), Slash Menu `/`, Bubble Toolbar, Code Block (`lowlight`), Table, Task List | Hỗ trợ soạn thảo khối trực quan, xuất nhanh ra Markdown / HTML / PDF, xem lịch sử phiên bản (`note_versions`). |
| **Tìm kiếm tiếng Việt** | PostgreSQL `unaccent` + GIN `search_vector` ([Migration SQL](./supabase/migrations/20261201000001_initial_schema.sql)) | Tìm kiếm nhanh tiêu đề và nội dung tiếng Việt có dấu lẫn không dấu. |
| **Bảo mật đa tầng** | **PostgreSQL RLS** trên toàn bộ 8 bảng + `realtime.messages`, `bcryptjs`, Cookie ký **HMAC-SHA256**, Sanitize đầu vào (`zod`) | Cô lập dữ liệu chặt chẽ theo quyền sở hữu/chia sẻ (`viewer`/`editor`), khóa mật khẩu từng ghi chú nhạy cảm, phòng chống XSS. |
| **Graceful Degradation & PWA** | Resend Email tùy chọn (fallback an toàn khi thiếu `RESEND_API_KEY`), Service Worker (`public/sw.js`) & `manifest.webmanifest` | Ứng dụng không bao giờ crash khi thiếu cấu hình dịch vụ ngoài; hỗ trợ cài đặt PWA và thao tác nhanh với Command Palette (`Ctrl+K`). |

---

## 2. Kiến trúc Hệ thống

```text
+--------------------------------------------------------------------------+
|                    CLIENT (Next.js App Router + React 19)                |
|                                                                          |
|  [Tiptap v3 Editor] <---> [Y.Doc (CRDT)] <---> [y-indexeddb (Offline)]   |
|         ^                       |                                        |
|         |                       +---> [SupabaseYjsProvider & Awareness]  |
|  [Command Palette / Dashboard]                   |                       |
+--------------------------------------------------|-----------------------+
                                                   | WebSocket (Broadcast/Presence)
                                                   v
+--------------------------------------------------------------------------+
|                  NEXT.JS SERVER & ROUTE HANDLERS (API)                   |
|  - Auth Session SSR (@supabase/ssr + middleware.ts)                      |
|  - /api/notes (Snapshot & Versions) | /api/notes/[id]/lock (HMAC Cookie) |
|  - /api/search (Vietnamese FTS)     | /api/share (Link & Resend Email)   |
+--------------------------------------------------|-----------------------+
                                                   |
                                                   v
+--------------------------------------------------------------------------+
|                     SUPABASE PLATFORM (ap-southeast-1)                   |
|  - PostgreSQL + RLS: profiles, folders, notes, tags, note_tags,          |
|                      note_shares, note_versions, note_attachments        |
|  - Supabase Auth & Storage          - Realtime (RLS on realtime.messages)|
+--------------------------------------------------------------------------+
```

---

## 3. Tech Stack

- **Frontend & Full-stack Framework:** Next.js `15.3.2` (App Router), React `19.1.0`, TypeScript `5.8.3`, Tailwind CSS `4.1.6`, Lucide React
- **Editor & CRDT:** Tiptap `3.35.1` (`starter-kit`, `collaboration`, `collaboration-caret`, `table`, `task-list`, `code-block-lowlight`), `yjs` `13.6.24`, `y-indexeddb`, `y-protocols`, `lib0`
- **Backend, Auth & Database:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`), PostgreSQL (FTS `unaccent`, RLS)
- **Bảo mật & Tiện ích:** `bcryptjs`, HMAC-SHA256 signed cookies, `zod`, `cmdk`, Resend (optional)
- **Kiểm thử & CI/CD:** Vitest `3.1.3`, Playwright `1.52.0`, ESLint `9.26.0`, GitHub Actions ([ci.yml](./.github/workflows/ci.yml))

---

## 4. Cấu trúc Thư mục Chính

```text
├── public/                        # manifest.webmanifest & Service Worker (sw.js)
├── scripts/
│   ├── seed-sample-notes.ts       # Seed 3 ghi chú mẫu chuyên nghiệp tiếng Việt
│   └── migrate-legacy.ts          # Script chuyển đổi dữ liệu ghi chú v1 (SQLite / SQL dump)
├── supabase/migrations/
│   └── 20261201000001_initial_schema.sql  # Toàn bộ schema, index FTS, triggers & RLS policies
├── src/
│   ├── app/
│   │   ├── (auth)/                # Login, Register, Forgot Password & Auth Actions
│   │   ├── (app)/                 # Workspace Dashboard (/notes), Editor (/notes/[id]), Settings
│   │   ├── share/[token]/         # Trang xem/cộng tác công khai qua liên kết chia sẻ
│   │   └── api/                   # REST API (snapshot, lock, search, share)
│   ├── components/                # UI primitives, Layout, CommandPalette, Editor, Share & Lock
│   ├── hooks/                     # useNoteSync, usePresence
│   ├── lib/
│   │   ├── collab/                # Yjs provider, IndexedDB persistence, Awareness
│   │   ├── sync/                  # Debounced snapshot & offline retry queue
│   │   ├── export/                # Xuất Markdown & HTML/Print PDF an toàn
│   │   ├── security/              # Khóa mật khẩu ghi chú, cookie HMAC, sanitize XSS
│   │   └── email/                 # Tích hợp Resend tùy chọn (zero-crash fallback)
│   └── types/                     # TypeScript definitions & database contracts
└── tests/
    ├── unit/                      # Unit/Integration tests theo từng phân hệ (Vitest)
    └── e2e/                       # End-to-End smoke tests (Playwright)
```

---

## 5. Hướng dẫn Chạy Local

### Yêu cầu môi trường
- Node.js `>= 22` và `npm`
- Một project **Supabase** (khuyến nghị region Singapore `ap-southeast-1`)

### Các bước cài đặt

1. **Cài đặt dependencies:**
   ```bash
   npm install
   ```

2. **Khởi tạo cơ sở dữ liệu Supabase:**
   - Mở **SQL Editor** trên Supabase Dashboard.
   - Chạy toàn bộ nội dung file [`supabase/migrations/20261201000001_initial_schema.sql`](./supabase/migrations/20261201000001_initial_schema.sql).

3. **Cấu hình biến môi trường:**
   - Sao chép `.env.example` thành `.env.local`:
     ```bash
     cp .env.example .env.local
     ```
   - Điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` và `NOTE_LOCK_JWT_SECRET` (tối thiểu 32 ký tự).
   - `RESEND_API_KEY` có thể để trống nếu chưa cấu hình tên miền gửi mail.

4. **Chạy server phát triển:**
   ```bash
   npm run dev
   ```
   Truy cập `http://localhost:3000`.

5. **Nạp dữ liệu mẫu (tùy chọn, sau khi đã đăng ký tài khoản):**
   ```bash
   npx tsx scripts/seed-sample-notes.ts --user-email your@email.com
   ```

---

## 6. Kiểm thử & Chất lượng Mã nguồn

```bash
npm run typecheck   # Kiểm tra kiểu TypeScript nghiêm ngặt (tsc --noEmit)
npm run lint        # Kiểm tra quy chuẩn ESLint
npm run test        # Chạy toàn bộ unit & integration tests (Vitest)
npm run build       # Build production Next.js
npm run test:e2e    # Chạy E2E smoke test với Playwright
```

Mọi pull request và commit lên nhánh chính đều được kiểm chứng tự động qua GitHub Actions ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).
