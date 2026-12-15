/**
 * Script tạo 4 ghi chú mẫu đa dạng (kèm ảnh PNG minh họa upload lên Supabase Storage),
 * tạo tài khoản phụ test cộng tác (`collab.test@quietdesk.local`) và thiết lập chia sẻ 2 chiều.
 *
 * Cách chạy:
 *   npx tsx scripts/seed-rich-showcase.ts
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json, TagColorToken } from "../src/types/database";
import { extractPlainTextFromJson, type ProseMirrorDoc } from "./lib/prosemirror-yjs";

const PRIMARY_EMAIL = "thien632003@gmail.com";
const COLLAB_EMAIL = "collab.test@quietdesk.local";
const COLLAB_PASSWORD = "QuietDesk@2026";
const COLLAB_NAME = "Cộng tác viên Test";

function loadEnvLocalIfPresent() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

// ============================================================================
// Pure-Node PNG Generator (không phụ thuộc thư viện ảnh ngoài)
// ============================================================================
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

type Rgb = [number, number, number];

class SimpleCanvas {
  readonly width: number;
  readonly height: number;
  readonly pixels: Buffer;

  constructor(width: number, height: number, bg: Rgb) {
    this.width = width;
    this.height = height;
    this.pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const off = i * 4;
      this.pixels[off] = bg[0];
      this.pixels[off + 1] = bg[1];
      this.pixels[off + 2] = bg[2];
      this.pixels[off + 3] = 255;
    }
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgb) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const off = (py * this.width + px) * 4;
        this.pixels[off] = color[0];
        this.pixels[off + 1] = color[1];
        this.pixels[off + 2] = color[2];
        this.pixels[off + 3] = 255;
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, thickness: number, color: Rgb) {
    this.fillRect(x, y, w, thickness, color);
    this.fillRect(x, y + h - thickness, w, thickness, color);
    this.fillRect(x, y, thickness, h, color);
    this.fillRect(x + w - thickness, y, thickness, h, color);
  }

  toPngBuffer(): Buffer {
    const stride = this.width * 4;
    const raw = Buffer.alloc(this.height * (stride + 1));
    for (let y = 0; y < this.height; y++) {
      const rowStart = y * (stride + 1);
      raw[rowStart] = 0; // filter None
      this.pixels.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const idat = zlib.deflateSync(raw, { level: 6 });

    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", idat),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

function generateArchitecturePng(): Buffer {
  const c = new SimpleCanvas(760, 360, [250, 249, 246]);
  // Subtle grid dots/lines
  for (let x = 40; x < 760; x += 40) c.fillRect(x, 0, 1, 360, [238, 236, 230]);
  for (let y = 40; y < 360; y += 40) c.fillRect(0, y, 760, 1, [238, 236, 230]);

  // Header accent bar
  c.fillRect(36, 28, 688, 10, [37, 84, 199]);

  // Card 1: Client (Tiptap + Yjs)
  c.fillRect(36, 72, 196, 210, [255, 255, 255]);
  c.strokeRect(36, 72, 196, 210, 2, [37, 84, 199]);
  c.fillRect(36, 72, 196, 36, [234, 240, 252]);
  c.fillRect(54, 128, 160, 12, [37, 84, 199]);
  c.fillRect(54, 154, 132, 10, [113, 113, 122]);
  c.fillRect(54, 174, 148, 10, [113, 113, 122]);
  c.fillRect(54, 212, 160, 44, [232, 243, 236]);
  c.strokeRect(54, 212, 160, 44, 2, [21, 128, 61]);

  // Connector 1 -> 2
  c.fillRect(232, 173, 50, 4, [37, 84, 199]);
  c.fillRect(272, 167, 10, 16, [37, 84, 199]);

  // Card 2: Supabase Realtime
  c.fillRect(282, 72, 196, 210, [255, 255, 255]);
  c.strokeRect(282, 72, 196, 210, 2, [21, 128, 61]);
  c.fillRect(282, 72, 196, 36, [232, 243, 236]);
  c.fillRect(300, 128, 160, 12, [21, 128, 61]);
  c.fillRect(300, 154, 140, 10, [113, 113, 122]);
  c.fillRect(300, 174, 120, 10, [113, 113, 122]);
  c.fillRect(300, 212, 160, 44, [234, 240, 252]);

  // Connector 2 -> 3
  c.fillRect(478, 173, 50, 4, [180, 83, 9]);
  c.fillRect(518, 167, 10, 16, [180, 83, 9]);

  // Card 3: PostgreSQL + RLS + Storage
  c.fillRect(528, 72, 196, 210, [255, 255, 255]);
  c.strokeRect(528, 72, 196, 210, 2, [180, 83, 9]);
  c.fillRect(528, 72, 196, 36, [254, 243, 220]);
  c.fillRect(546, 128, 160, 12, [180, 83, 9]);
  c.fillRect(546, 154, 145, 10, [113, 113, 122]);
  c.fillRect(546, 174, 130, 10, [113, 113, 122]);
  c.fillRect(546, 212, 160, 44, [242, 240, 235]);

  // Footer status pill
  c.fillRect(36, 304, 688, 28, [242, 240, 235]);
  c.fillRect(52, 312, 12, 12, [21, 128, 61]);
  c.fillRect(76, 313, 240, 10, [24, 24, 27]);
  return c.toPngBuffer();
}

function generateThemePalettePng(): Buffer {
  const c = new SimpleCanvas(760, 320, [250, 249, 246]);
  // Light Half
  c.fillRect(24, 24, 344, 272, [255, 255, 255]);
  c.strokeRect(24, 24, 344, 272, 2, [228, 226, 220]);
  c.fillRect(44, 44, 90, 240, [242, 240, 235]);
  c.fillRect(150, 48, 194, 18, [24, 24, 27]);
  c.fillRect(150, 80, 170, 10, [82, 82, 91]);
  c.fillRect(150, 100, 180, 10, [113, 113, 122]);
  c.fillRect(150, 132, 120, 32, [37, 84, 199]);
  c.fillRect(150, 184, 194, 80, [234, 240, 252]);

  // Dark Half
  c.fillRect(392, 24, 344, 272, [22, 24, 29]);
  c.strokeRect(392, 24, 344, 272, 2, [42, 46, 55]);
  c.fillRect(412, 44, 90, 240, [17, 19, 21]);
  c.fillRect(518, 48, 194, 18, [236, 238, 242]);
  c.fillRect(518, 80, 170, 10, [154, 161, 174]);
  c.fillRect(518, 100, 180, 10, [111, 119, 133]);
  c.fillRect(518, 132, 120, 32, [91, 135, 247]);
  c.fillRect(518, 184, 194, 80, [30, 33, 40]);

  return c.toPngBuffer();
}

function generateCrdtSyncPng(): Buffer {
  const c = new SimpleCanvas(760, 320, [242, 240, 235]);
  // Tab A
  c.fillRect(28, 32, 320, 256, [255, 255, 255]);
  c.strokeRect(28, 32, 320, 256, 2, [37, 84, 199]);
  c.fillRect(28, 32, 320, 36, [37, 84, 199]);
  c.fillRect(48, 88, 240, 12, [24, 24, 27]);
  c.fillRect(48, 114, 260, 12, [234, 240, 252]);
  c.fillRect(48, 140, 200, 12, [24, 24, 27]);
  c.fillRect(252, 136, 4, 20, [37, 84, 199]); // Cursor A
  c.fillRect(48, 210, 280, 48, [232, 243, 236]);

  // Tab B
  c.fillRect(412, 32, 320, 256, [255, 255, 255]);
  c.strokeRect(412, 32, 320, 256, 2, [21, 128, 61]);
  c.fillRect(412, 32, 320, 36, [21, 128, 61]);
  c.fillRect(432, 88, 240, 12, [24, 24, 27]);
  c.fillRect(432, 114, 260, 12, [232, 243, 236]);
  c.fillRect(432, 140, 200, 12, [24, 24, 27]);
  c.fillRect(636, 136, 4, 20, [21, 128, 61]); // Cursor B
  c.fillRect(432, 210, 280, 48, [234, 240, 252]);

  // Sync arrows in center
  c.fillRect(354, 136, 52, 6, [37, 84, 199]);
  c.fillRect(354, 164, 52, 6, [21, 128, 61]);

  return c.toPngBuffer();
}

async function ensureFolder(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
  name: string,
  position: number,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("folders")
    .select("id")
    .eq("user_id", userId)
    .eq("name", name)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: created } = await supabase
    .from("folders")
    .insert({ user_id: userId, name, position })
    .select("id")
    .single();
  return created?.id ?? null;
}

async function ensureTag(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
  name: string,
  color: TagColorToken,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("tags")
    .select("id")
    .eq("user_id", userId)
    .eq("name", name)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: created } = await supabase
    .from("tags")
    .insert({ user_id: userId, name, color_token: color })
    .select("id")
    .single();
  return created?.id ?? null;
}

async function uploadImageForNote(
  supabase: ReturnType<typeof createClient<Database>>,
  noteId: string,
  userId: string,
  fileName: string,
  pngBuffer: Buffer,
): Promise<string> {
  const storagePath = `${noteId}/showcase-${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("note-assets")
    .upload(storagePath, pngBuffer, {
      contentType: "image/png",
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Upload ${fileName} thất bại: ${uploadError.message}`);
  }

  const { data: existingAtt } = await supabase
    .from("note_attachments")
    .select("id")
    .eq("note_id", noteId)
    .eq("storage_path", storagePath)
    .maybeSingle();

  if (!existingAtt) {
    await supabase.from("note_attachments").insert({
      note_id: noteId,
      user_id: userId,
      storage_path: storagePath,
      file_name: fileName,
      mime_type: "image/png",
      size_bytes: pngBuffer.byteLength,
    });
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("note-assets")
    .createSignedUrl(storagePath, 60 * 60 * 24 * 365);

  if (signErr || !signed?.signedUrl) {
    throw new Error(`Tạo signed URL ${fileName} thất bại: ${signErr?.message}`);
  }

  return signed.signedUrl;
}

async function upsertShowcaseNote(params: {
  supabase: ReturnType<typeof createClient<Database>>;
  userId: string;
  folderId: string | null;
  title: string;
  pinned: boolean;
  tagIds: string[];
  buildDoc: (noteId: string) => Promise<ProseMirrorDoc>;
}): Promise<string> {
  const { supabase, userId, folderId, title, pinned, tagIds, buildDoc } = params;

  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("user_id", userId)
    .eq("title", title)
    .is("deleted_at", null)
    .maybeSingle();

  let noteId = existing?.id;

  if (!noteId) {
    const { data: created, error } = await supabase
      .from("notes")
      .insert({
        user_id: userId,
        folder_id: folderId,
        title,
        ydoc_state: null,
        content_json: { type: "doc", content: [{ type: "paragraph" }] } as Json,
        content_text: "",
        pinned_at: pinned ? new Date().toISOString() : null,
        updated_by: userId,
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new Error(`Không thể tạo ghi chú "${title}": ${error?.message}`);
    }
    noteId = created.id;
  }

  const doc = await buildDoc(noteId);
  const contentText = extractPlainTextFromJson(doc);

  const { error: updateErr } = await supabase
    .from("notes")
    .update({
      folder_id: folderId,
      ydoc_state: null,
      content_json: doc as unknown as Json,
      content_text: contentText,
      pinned_at: pinned ? new Date().toISOString() : null,
      updated_by: userId,
    })
    .eq("id", noteId);

  if (updateErr) {
    throw new Error(`Cập nhật nội dung "${title}" thất bại: ${updateErr.message}`);
  }

  for (const tagId of tagIds) {
    await supabase
      .from("note_tags")
      .upsert({ note_id: noteId, tag_id: tagId });
  }

  return noteId;
}

async function ensureCollabUser(
  supabase: ReturnType<typeof createClient<Database>>,
): Promise<string> {
  const { data: userList, error: listErr } = await supabase.auth.admin.listUsers();
  if (listErr) {
    throw new Error(`Không thể đọc danh sách users: ${listErr.message}`);
  }

  const existing = userList.users.find(
    (u) => u.email?.toLowerCase() === COLLAB_EMAIL.toLowerCase(),
  );

  let collabId = existing?.id;
  if (!collabId) {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email: COLLAB_EMAIL,
      password: COLLAB_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: COLLAB_NAME },
    });
    if (createErr || !created.user) {
      throw new Error(`Không thể tạo tài khoản phụ: ${createErr?.message}`);
    }
    collabId = created.user.id;
  }

  await supabase.from("profiles").upsert({
    id: collabId,
    email: COLLAB_EMAIL,
    display_name: COLLAB_NAME,
  });

  return collabId;
}

async function main() {
  loadEnvLocalIfPresent();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local",
    );
  }

  const supabase = createClient<Database>(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: primaryProfile, error: primaryErr } = await supabase
    .from("profiles")
    .select("id, email, display_name")
    .ilike("email", PRIMARY_EMAIL)
    .maybeSingle();

  if (primaryErr || !primaryProfile) {
    throw new Error(`Không tìm thấy hồ sơ cho ${PRIMARY_EMAIL}.`);
  }

  const techFolderId = await ensureFolder(supabase, primaryProfile.id, "Tài liệu kỹ thuật", 1);
  const ideaFolderId = await ensureFolder(supabase, primaryProfile.id, "Dự án & Ý tưởng", 2);

  const tagTech = await ensureTag(supabase, primaryProfile.id, "Kỹ thuật", "cobalt");
  const tagDesign = await ensureTag(supabase, primaryProfile.id, "Thiết kế", "plum");
  const tagCollab = await ensureTag(supabase, primaryProfile.id, "Cộng tác", "sage");
  const tagReading = await ensureTag(supabase, primaryProfile.id, "Đọc sâu", "amber");

  const archPng = generateArchitecturePng();
  const palettePng = generateThemePalettePng();
  const crdtPng = generateCrdtSyncPng();

  // Ghi chú 1: Bài đọc văn xuôi dài để test chuyển Sans <-> Serif
  const noteReadingId = await upsertShowcaseNote({
    supabase,
    userId: primaryProfile.id,
    folderId: ideaFolderId,
    title: "Bài đọc chuyên sâu: Tư duy thiết kế không gian viết tối giản",
    pinned: false,
    tagIds: [tagDesign, tagReading].filter(Boolean) as string[],
    buildDoc: async () => ({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Vì sao một bàn học yên tĩnh giúp bạn viết sâu hơn?" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Khi mở một trình soạn thảo truyền thống, mắt người dùng thường bị phân tán bởi hàng chục nút công cụ rực màu, viền hộp dày đặc và quảng cáo hoặc thông báo phụ. Triết lý thiết kế của QuietDesk đi ngược lại điều đó: giữ bề mặt viết thoáng đãng với bề rộng tối ưu khoảng 70 ký tự mỗi dòng (70ch), tương đương một trang sách in chuẩn mực.",
            },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "“Hãy bấm nút Sans / Serif ở góc trên bên phải để cảm nhận sự chuyển đổi giữa kiểu chữ Be Vietnam Pro gọn gàng cho công việc và kiểu chữ Literata có chân dịu mắt khi đọc tài liệu dài.”",
                },
              ],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "1. Nhịp điệu của khoảng trắng và chữ viết" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Ánh sáng nền giấy khoáng ấm (#FAF9F6) giảm độ chói xanh so với nền trắng tinh #FFFFFF thuần túy. Trong chế độ tối, nền than chì (#16181D) thay thế màu đen tuyệt đối (#000000) để đường nét chữ không bị nhòe khi đọc vào ban đêm.",
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "2. Kết hợp hai phong cách thao tác" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Người quen dùng bàn phím có thể gõ dấu gạch chéo '/' hoặc Markdown (#, -, ```) để định dạng nhanh; trong khi người thích thao tác chuột vẫn có sẵn thanh công cụ cố định và nút chèn ảnh trực quan ngay phía trên trang giấy.",
            },
          ],
        },
      ],
    }),
  });

  // Ghi chú 2: Sổ tay kỹ thuật với nhiều code block, inline code & bảng 4x3
  await upsertShowcaseNote({
    supabase,
    userId: primaryProfile.id,
    folderId: techFolderId,
    title: "Sổ tay kỹ thuật: TypeScript, PostgreSQL RLS & Yjs CRDT",
    pinned: true,
    tagIds: [tagTech].filter(Boolean) as string[],
    buildDoc: async () => ({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Kiến trúc lõi đằng sau QuietDesk V2" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ghi chú này tổng hợp các đoạn mã thực tế dùng trong hệ thống: " },
            { type: "text", text: "TypeScript", marks: [{ type: "code" }] },
            { type: "text", text: ", chính sách " },
            { type: "text", text: "Row Level Security", marks: [{ type: "code" }] },
            { type: "text", text: " trên PostgreSQL và cấu trúc đồng bộ " },
            { type: "text", text: "Yjs CRDT", marks: [{ type: "code" }] },
            { type: "text", text: "." },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "1. Đồng bộ CRDT không ghi đè chữ" }],
        },
        {
          type: "codeBlock",
          attrs: { language: "typescript" },
          content: [
            {
              type: "text",
              text: `import * as Y from "yjs";\n\n// Mỗi thay đổi phát ra delta nhị phân cực nhỏ thay vì gửi cả chuỗi HTML\ndoc.on("update", (update: Uint8Array, origin: unknown) => {\n  if (origin !== "remote") {\n    channel.send({ type: "broadcast", event: "yjs-update", payload: update });\n  }\n});`,
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "2. Kiểm soát truy cập ngay tại PostgreSQL RLS" }],
        },
        {
          type: "codeBlock",
          attrs: { language: "sql" },
          content: [
            {
              type: "text",
              text: `CREATE POLICY "notes_select_accessible" ON public.notes\n  FOR SELECT TO authenticated\n  USING (user_id = auth.uid() OR public.can_view_note(id));`,
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "3. Bảng thông số kỹ thuật nhanh (4×3)" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Thành phần" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Công nghệ" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Vai trò chính" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Editor" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Tiptap v3 (ProseMirror)" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Soạn thảo theo block có kiểm soát schema" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Offline" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "y-indexeddb" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Lưu bản nháp tức thì trên trình duyệt" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Tìm kiếm" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Postgres unaccent + GIN" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Tìm tiếng Việt không dấu tốc độ cao" }] }] },
              ],
            },
          ],
        },
      ],
    }),
  });

  // Ghi chú 3: Bảng so sánh 5x4 + Checklist + 1 ảnh sơ đồ kiến trúc (chia sẻ editor)
  const noteCompareId = await upsertShowcaseNote({
    supabase,
    userId: primaryProfile.id,
    folderId: techFolderId,
    title: "Bảng so sánh kiến trúc V1 vs V2 & Checklist triển khai",
    pinned: true,
    tagIds: [tagTech, tagCollab].filter(Boolean) as string[],
    buildDoc: async (noteId) => {
      const archUrl = await uploadImageForNote(
        supabase,
        noteId,
        primaryProfile.id,
        "quietdesk-v2-architecture.png",
        archPng,
      );
      return {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "Đối chiếu V1 (Laravel) → V2 (Next.js + Supabase)" }],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Ghi chú này đang được chia sẻ quyền " },
              { type: "text", text: "Chỉnh sửa (Editor)", marks: [{ type: "bold" }, { type: "highlight" }] },
              { type: "text", text: " cho tài khoản phụ để kiểm tra đồng bộ thời gian thực hai chiều." },
            ],
          },
          {
            type: "image",
            attrs: {
              src: archUrl,
              alt: "Sơ đồ luồng dữ liệu QuietDesk V2: Client -> Realtime -> PostgreSQL & Storage",
            },
          },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Bảng so sánh 5 hàng × 4 cột" }],
          },
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: [
                  { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Hạng mục" }] }] },
                  { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Phiên bản V1" }] }] },
                  { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Phiên bản V2" }] }] },
                  { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Lợi ích thực tế" }] }] },
                ],
              },
              {
                type: "tableRow",
                content: [
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Đồng bộ chữ" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Gửi nguyên HTML" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Yjs CRDT delta" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Không mất chữ khi gõ chung" }] }] },
                ],
              },
              {
                type: "tableRow",
                content: [
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Bảo mật kênh WS" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Mở cors: *" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Private Channel + RLS" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Chặn nghe trộm từ ngoài" }] }] },
                ],
              },
              {
                type: "tableRow",
                content: [
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Quyền Chỉ xem" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Bị lỗi 403" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Read-only sạch đẹp" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Xem & xuất PDF an toàn" }] }] },
                ],
              },
              {
                type: "tableRow",
                content: [
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Upload ảnh" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Bắt buộc reload trang" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Supabase Storage inline" }] }] },
                  { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Chèn thẳng không ngắt mạch gõ" }] }] },
                ],
              },
            ],
          },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Checklist hoàn thiện Portfolio" }],
          },
          {
            type: "taskList",
            content: [
              {
                type: "taskItem",
                attrs: { checked: true },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Sửa lỗi RLS khi tạo ghi chú mới" }] }],
              },
              {
                type: "taskItem",
                attrs: { checked: true },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Bổ sung thanh công cụ cố định, nút Ảnh & chọn kích thước Bảng" }] }],
              },
              {
                type: "taskItem",
                attrs: { checked: false },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Test gõ song song giữa 2 trình duyệt / 2 tài khoản" }] }],
              },
              {
                type: "taskItem",
                attrs: { checked: false },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Đưa V1 và V2 lên 2 repository GitHub riêng biệt" }] }],
              },
            ],
          },
        ],
      };
    },
  });

  // Ghi chú 4: Thư viện hình ảnh minh họa (2 ảnh upload Storage + danh sách đánh số)
  await upsertShowcaseNote({
    supabase,
    userId: primaryProfile.id,
    folderId: ideaFolderId,
    title: "Thư viện hình ảnh & Ghi chú giao diện QuietDesk",
    pinned: false,
    tagIds: [tagDesign].filter(Boolean) as string[],
    buildDoc: async (noteId) => {
      const paletteUrl = await uploadImageForNote(
        supabase,
        noteId,
        primaryProfile.id,
        "quietdesk-theme-palette.png",
        palettePng,
      );
      const crdtUrl = await uploadImageForNote(
        supabase,
        noteId,
        primaryProfile.id,
        "quietdesk-crdt-sync.png",
        crdtPng,
      );
      return {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "Bộ hình ảnh minh họa hệ thống QuietDesk" }],
          },
          {
            type: "orderedList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "So sánh bảng màu Light Mode (#FAF9F6) và Dark Mode (#16181D)." }] }],
              },
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "Cơ chế hợp nhất con trỏ hai người dùng cùng chỉnh sửa trên Yjs CRDT." }] }],
              },
            ],
          },
          { type: "horizontalRule" },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Hình 1: Bảng màu Light / Dark Mode" }],
          },
          {
            type: "image",
            attrs: {
              src: paletteUrl,
              alt: "So sánh giao diện Sáng và Tối trên QuietDesk",
            },
          },
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Hình 2: Cơ chế đồng bộ đa con trỏ Yjs CRDT" }],
          },
          {
            type: "image",
            attrs: {
              src: crdtUrl,
              alt: "Minh họa hai tab gõ đồng thời hợp nhất CRDT",
            },
          },
        ],
      };
    },
  });

  // Tạo tài khoản phụ & thiết lập chia sẻ 2 chiều
  const collabId = await ensureCollabUser(supabase);

  const collabNoteId = await upsertShowcaseNote({
    supabase,
    userId: collabId,
    folderId: null,
    title: "Ghi chú cộng tác từ đồng đội (Editor)",
    pinned: true,
    tagIds: [],
    buildDoc: async () => ({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Không gian làm việc chung giữa 2 tài khoản" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Ghi chú này do tài khoản phụ tạo ra và chia sẻ quyền chỉnh sửa cho tài khoản chính (thien632003@gmail.com). Bạn có thể vào mục 'Chia sẻ với tôi' ở thanh bên trái để mở và gõ thử song song.",
            },
          ],
        },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: true },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Tạo tài khoản cộng tác và cấp quyền Editor" }] }],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Mở 2 trình duyệt (hoặc 1 tab ẩn danh) để thấy con trỏ màu hiện cùng lúc" }] }],
            },
          ],
        },
      ],
    }),
  });

  // Chia sẻ ghi chú từ tài khoản chính -> tài khoản phụ (1 editor, 1 viewer)
  await supabase.from("note_shares").upsert(
    [
      {
        note_id: noteCompareId,
        user_id: collabId,
        invited_email: COLLAB_EMAIL,
        role: "editor",
      },
      {
        note_id: noteReadingId,
        user_id: collabId,
        invited_email: COLLAB_EMAIL,
        role: "viewer",
      },
      {
        note_id: collabNoteId,
        user_id: primaryProfile.id,
        invited_email: PRIMARY_EMAIL,
        role: "editor",
      },
    ],
    { onConflict: "note_id,invited_email" },
  );

  console.log("HOÀN TẤT SEED SHOWCASE:");
  console.log(`- Tài khoản chính: ${PRIMARY_EMAIL} (4 ghi chú đa dạng + 3 ảnh trên Storage)`);
  console.log(`- Tài khoản phụ:   ${COLLAB_EMAIL} / ${COLLAB_PASSWORD}`);
  console.log("- Chia sẻ 2 chiều: Editor (Bảng so sánh), Viewer (Bài đọc Serif), Editor ngược lại (Ghi chú từ đồng đội).");
}

main().catch((err) => {
  console.error("Lỗi seed showcase:", err instanceof Error ? err.message : err);
  process.exit(1);
});
