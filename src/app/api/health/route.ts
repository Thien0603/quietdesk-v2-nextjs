import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getServerEnv, isSupabaseConfigured } from "@/lib/env";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export const dynamic = "force-dynamic";

/**
 * GET /api/health
 * Endpoint kiểm tra sức khỏe ứng dụng & tạo truy vấn nhẹ tới PostgreSQL
 * để giữ Supabase Free không bị tự động tạm ngưng (auto-pause) sau 7 ngày.
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        service: "quietdesk-v2",
        database: "unconfigured",
        timestamp,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  try {
    const env = getServerEnv();
    const supabase = (
      env.SUPABASE_SERVICE_ROLE_KEY
        ? createAdminClient()
        : await createClient()
    ) as unknown as SupabaseClient<Database>;

    const { error } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true });

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          service: "quietdesk-v2",
          database: "unreachable",
          timestamp,
        },
        {
          status: 503,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        service: "quietdesk-v2",
        database: "reachable",
        timestamp,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        service: "quietdesk-v2",
        database: "unreachable",
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
