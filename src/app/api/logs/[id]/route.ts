// app/api/logs/[id]/route.ts
// Detail satu log pengiriman (respons Satu Sehat) untuk panel detail dashboard.
// KEAMANAN: terautentikasi, rate-limited, dan hanya log milik user yang login.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/app/lib/session";
import { checkRateLimit, RATE_LIMITS } from "@/app/lib/rate-limit";
import { prisma } from "@/app/lib/db/prisma";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const limited = checkRateLimit(request, RATE_LIMITS.api, "logs");
  if (limited) return limited;

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "ID log tidak valid" }, { status: 400 });
  }

  // Filter user_id: log milik user lain diperlakukan sama dengan tidak ada.
  const log = await prisma.delivery_logs.findFirst({
    where: { id, user_id: session.userId },
    select: { id: true, response: true },
  });
  if (!log) {
    return NextResponse.json({ error: "Log tidak ditemukan" }, { status: 404 });
  }

  return NextResponse.json({ id: log.id, response: log.response });
}
