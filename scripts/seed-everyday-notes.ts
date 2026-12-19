/**
 * Script tạo 3 ghi chú mẫu thực tế đời sống cho tài khoản chính (`thien632003@gmail.com`):
 *   1. Công thức Bò Lúc Lắc & Bữa cơm tối nhanh (30 phút)
 *   2. Kế hoạch sinh hoạt & Chi tiêu tuần này
 *   3. Sổ tay học Tiếng Anh giao tiếp & Từ vựng IT
 *
 * Cách chạy:
 *   npx tsx scripts/seed-everyday-notes.ts
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json, TagColorToken } from "../src/types/database";
import {
  extractPlainTextFromJson,
  type ProseMirrorDoc,
} from "./lib/prosemirror-yjs";

const PRIMARY_EMAIL = "thien632003@gmail.com";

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

function cell(text: string, header = false) {
  return {
    type: header ? "tableHeader" : "tableCell",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

function task(text: string, checked: boolean) {
  return {
    type: "taskItem",
    attrs: { checked },
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
}

async function upsertNote(params: {
  supabase: ReturnType<typeof createClient<Database>>;
  userId: string;
  folderId: string | null;
  title: string;
  tagIds: string[];
  doc: ProseMirrorDoc;
}) {
  const { supabase, userId, folderId, title, tagIds, doc } = params;
  const contentText = extractPlainTextFromJson(doc);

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
        content_json: doc as unknown as Json,
        content_text: contentText,
        updated_by: userId,
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new Error(`Không thể tạo "${title}": ${error?.message}`);
    }
    noteId = created.id;
    console.log(`Đã tạo mới: "${title}" (${noteId})`);
  } else {
    const { error } = await supabase
      .from("notes")
      .update({
        folder_id: folderId,
        ydoc_state: null,
        content_json: doc as unknown as Json,
        content_text: contentText,
        updated_by: userId,
      })
      .eq("id", noteId);
    if (error) {
      throw new Error(`Không thể cập nhật "${title}": ${error.message}`);
    }
    console.log(`Đã cập nhật lại: "${title}" (${noteId})`);
  }

  for (const tagId of tagIds) {
    await supabase.from("note_tags").upsert({ note_id: noteId, tag_id: tagId });
  }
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

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, email")
    .ilike("email", PRIMARY_EMAIL)
    .maybeSingle();

  if (profileErr || !profile) {
    throw new Error(`Không tìm thấy hồ sơ cho ${PRIMARY_EMAIL}.`);
  }

  const lifeFolderId = await ensureFolder(
    supabase,
    profile.id,
    "Đời sống cá nhân",
    3,
  );
  const tagCooking = await ensureTag(supabase, profile.id, "Nấu ăn", "amber");
  const tagLife = await ensureTag(supabase, profile.id, "Đời sống", "sage");
  const tagStudy = await ensureTag(supabase, profile.id, "Học tập", "cobalt");

  // 1. Công thức nấu ăn
  await upsertNote({
    supabase,
    userId: profile.id,
    folderId: lifeFolderId,
    title: "Công thức Bò Lúc Lắc & Bữa cơm tối nhanh (30 phút)",
    tagIds: [tagCooking].filter(Boolean) as string[],
    doc: {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Bò lúc lắc áp chảo tại nhà (khẩu phần 2 người)" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Món ăn gọn nhẹ cho buổi tối đi làm về: " },
            {
              type: "text",
              text: "chuẩn bị 15 phút, nấu 15 phút",
              marks: [{ type: "bold" }, { type: "highlight" }],
            },
            { type: "text", text: ", ăn kèm cơm nóng hoặc khoai tây chiên đều ngon." },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "1. Checklist đi chợ" }],
        },
        {
          type: "taskList",
          content: [
            task("300g thịt thăn bò hoặc lõi vai bò cắt khối vuông 2cm", true),
            task("1/2 củ hành tây tím, 1 quả ớt chuông đỏ và 1 quả xanh", true),
            task("1 củ tỏi băm nhỏ, ít ngò rí và cà chua bi trang trí", false),
            task("Bơ lạt để thơm chảo ở bước cuối", false),
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "2. Định lượng sốt ướp (4×3)" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("Gia vị", true),
                cell("Số lượng", true),
                cell("Ghi chú", true),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Dầu hào"),
                cell("1,5 muỗng canh"),
                cell("Giúp thịt bóng và đậm vị"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Nước tương"),
                cell("1 muỗng canh"),
                cell("Thay muối để thịt không bị cứng"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Đường + tiêu xay"),
                cell("1/2 muỗng cà phê mỗi loại"),
                cell("Thêm 1 muỗng dầu ăn để mềm thịt"),
              ],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "3. Các bước nấu" }],
        },
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Ướp thịt bò với hỗn hợp sốt và 1/2 tỏi băm khoảng 15 phút." }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Xào nhanh hành tây, ớt chuông trên lửa lớn 2 phút rồi trút ra đĩa." }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Cho thịt bò vào chảo thật nóng, đảo đều tay 2–3 phút, cho rau củ và miếng bơ lạt vào lắc đều rồi tắt bếp." }],
                },
              ],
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
                  text: "Mẹo nhỏ: Thấm thật khô thịt bò bằng khăn giấy trước khi ướp và giữ lửa lớn khi áp chảo để thịt xém thơm bên ngoài nhưng bên trong vẫn mọng nước.",
                },
              ],
            },
          ],
        },
      ],
    },
  });

  // 2. Sinh hoạt & chi tiêu tuần
  await upsertNote({
    supabase,
    userId: profile.id,
    folderId: lifeFolderId,
    title: "Kế hoạch sinh hoạt & Chi tiêu tuần này",
    tagIds: [tagLife].filter(Boolean) as string[],
    doc: {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Theo dõi nhịp sống & Ngân sách trong tuần" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Mục tiêu tuần này: duy trì ngủ trước " },
            { type: "text", text: "23:30", marks: [{ type: "bold" }] },
            { type: "text", text: ", ăn uống tự nấu nhiều hơn và giới hạn chi tiêu lặt vặt dưới " },
            { type: "text", text: "800.000đ", marks: [{ type: "highlight" }] },
            { type: "text", text: "." },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "1. Bảng dự kiến & thực tế chi tiêu (5×4)" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("Khoản chi", true),
                cell("Dự kiến", true),
                cell("Thực tế", true),
                cell("Ghi chú", true),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Đi chợ & ăn uống"),
                cell("450.000đ"),
                cell("390.000đ"),
                cell("Tự nấu 4 bữa tối"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Xăng xe & gửi xe"),
                cell("120.000đ"),
                cell("100.000đ"),
                cell("Đổ đầy bình thứ Hai"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Cà phê / gặp bạn"),
                cell("130.000đ"),
                cell("85.000đ"),
                cell("1 buổi cuối tuần"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Dự phòng phát sinh"),
                cell("100.000đ"),
                cell("0đ"),
                cell("Giữ lại tiết kiệm"),
              ],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "2. Thói quen hàng ngày" }],
        },
        {
          type: "taskList",
          content: [
            task("Uống đủ 2 lít nước mỗi ngày", true),
            task("Chạy bộ hoặc đi bộ nhanh 30 phút (3 buổi/tuần)", true),
            task("Đọc sách hoặc bài viết kỹ thuật 20 phút buổi tối", false),
            task("Dọn bàn làm việc và cất điện thoại xa giường trước khi ngủ", false),
          ],
        },
        { type: "horizontalRule" },
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "Ghi chú cuối tuần" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Chiều Chủ nhật: tổng kết chi tiêu, giặt đồ, chuẩn bị thực phẩm cho đầu tuần mới và dành 1 tiếng ôn lại các câu hỏi phỏng vấn.",
              marks: [{ type: "italic" }],
            },
          ],
        },
      ],
    },
  });

  // 3. Học Tiếng Anh & Từ vựng IT
  await upsertNote({
    supabase,
    userId: profile.id,
    folderId: lifeFolderId,
    title: "Sổ tay học Tiếng Anh giao tiếp & Từ vựng IT",
    tagIds: [tagStudy].filter(Boolean) as string[],
    doc: {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Từ vựng & Mẫu câu dùng trong công việc lập trình" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Mỗi ngày học chắc " },
            { type: "text", text: "5 cụm từ thực tế", marks: [{ type: "bold" }] },
            { type: "text", text: " rồi tự đặt lại thành 1 câu nói về chính dự án của mình." },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "1. Bảng cụm từ hay gặp (5×3)" }],
        },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("Cụm từ tiếng Anh", true),
                cell("Nghĩa tiếng Việt", true),
                cell("Ngữ cảnh sử dụng", true),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Walk me through..."),
                cell("Giải thích giúp tôi từng bước về..."),
                cell("Khi phỏng vấn kỹ thuật hỏi về luồng hệ thống"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Trade-off"),
                cell("Sự đánh đổi giữa hai lựa chọn"),
                cell("So sánh lợi và hại giữa các giải pháp"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Out of sync"),
                cell("Bị lệch đồng bộ / không khớp dữ liệu"),
                cell("Mô tả lỗi giữa nhiều tab hoặc client và server"),
              ],
            },
            {
              type: "tableRow",
              content: [
                cell("Graceful fallback"),
                cell("Cơ chế xử lý dự phòng êm đẹp"),
                cell("App vẫn chạy bình thường dù thiếu dịch vụ phụ"),
              ],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "2. Mẫu câu giới thiệu dự án ngắn gọn" }],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "“I rebuilt my note-taking app from Laravel and Socket.IO to Next.js, TypeScript, and Supabase to fix real-time overwrite issues and strengthen security with Row-Level Security.”",
                },
              ],
            },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "3. Mục tiêu học tuần này" }],
        },
        {
          type: "taskList",
          content: [
            task("Nghe 1 tập podcast tiếng Anh chậm 15 phút mỗi sáng", true),
            task("Luyện nói thành tiếng đoạn giới thiệu bản thân 3 lần", false),
            task("Ghi thêm 5 cụm từ mới sau khi đọc tài liệu Next.js / Supabase", false),
          ],
        },
      ],
    },
  });

  console.log("HOÀN TẤT TẠO 3 GHI CHÚ ĐỜI SỐNG MẪU CHO:", PRIMARY_EMAIL);
}

main().catch((err) => {
  console.error(
    "Lỗi seed ghi chú đời sống:",
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
