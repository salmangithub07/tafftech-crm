import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { getSession, tenantOf } from "@/lib/auth";
import { ensureActivityTables } from "@/lib/activity";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tenantId = tenantOf(session);
  if (!tenantId) return NextResponse.json({ error: "No tenant scope" }, { status: 400 });

  const notifRows = await query<{ tenant_id: number; value: string }>(
    `SELECT tenant_id, value FROM settings WHERE tenant_id IN (0, ?) AND key = 'notifications_enabled'`,
    [tenantId]
  );
  const tenantNotif = notifRows.find((r) => r.tenant_id === tenantId)?.value;
  const globalNotif = notifRows.find((r) => r.tenant_id === 0)?.value;
  if ((tenantNotif ?? globalNotif ?? "1") === "0") {
    return NextResponse.json({ activities: [], unreadCount: 0, disabled: true });
  }

  await ensureActivityTables();

  const userId = session.id;
  const isExecutive = session.role === "executive";
  const mode = req.nextUrl.searchParams.get("mode");

  // Get user's last read timestamp
  const readRecord = await queryOne<{ last_read_at: string }>(
    `SELECT last_read_at FROM notification_reads WHERE tenant_id = ? AND user_id = ?`,
    [tenantId, userId]
  );
  const lastReadAt = readRecord?.last_read_at ? new Date(readRecord.last_read_at) : new Date(0);

  // Build WHERE clause:
  // For executives, exclude their own actions so they only see actions performed by OTHER team members.
  // For admins, see actions by all team members (including themselves/others, as per request: "admin ko sabhi team members ki recent activity notifications k through aani chahiye").
  let whereSql = `WHERE tenant_id = ? AND LOWER(actor_name) NOT LIKE '%super admin%' AND LOWER(actor_name) NOT LIKE '%superadmin%' AND actor_id NOT IN (SELECT id FROM admins WHERE role = 'super_admin')`;
  const params: unknown[] = [tenantId];

  if (isExecutive) {
    whereSql += ` AND actor_id != ?`;
    params.push(userId);
  }

  // Calculate unread count
  const unreadParams = [...params, lastReadAt.toISOString()];
  const unreadWhere = whereSql + ` AND created_at > ?`;

  const unreadRes = await queryOne<{ count: string }>(
    `SELECT COUNT(*) as count FROM activity_log ${unreadWhere}`,
    unreadParams
  );
  const unreadCount = parseInt(unreadRes?.count || "0", 10);

  // Lightweight polling mode: return only unreadCount without transferring 40 rows
  if (mode === "count") {
    return NextResponse.json({
      unreadCount,
      lastReadAt: lastReadAt.toISOString(),
    });
  }

  // Fetch recent 40 activities only when popover is opened
  const activities = await query<any>(
    `SELECT id, tenant_id, actor_id, actor_name, action, entity_type, entity_id, entity_label, created_at
     FROM activity_log ${whereSql} ORDER BY created_at DESC LIMIT 40`,
    params
  );

  // Add is_unread flag to items
  const formattedActivities = activities.map((act) => ({
    ...act,
    is_unread: new Date(act.created_at) > lastReadAt,
  }));

  return NextResponse.json({
    activities: formattedActivities,
    unreadCount,
    lastReadAt: lastReadAt.toISOString(),
  });
}
