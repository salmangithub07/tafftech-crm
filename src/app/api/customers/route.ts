import { NextRequest, NextResponse } from "next/server";
import { query, queryOne, execute } from "@/lib/db";
import { getSession, tenantOf, canAccess } from "@/lib/auth";
import { buildDateFilter, paginationParams } from "@/lib/query-helpers";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { getPlanLimits } from "@/lib/subscription";
import { normalizePhone10 } from "@/lib/phone";
import { z } from "zod";

const customerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  product: z.string().optional().or(z.literal("")).default(""),
  email: z.string().email("Enter a valid email").optional().or(z.literal("")).default(""),
  phone: z.string().optional().or(z.literal("")).default(""),
  address: z.string().optional().or(z.literal("")).default(""),
  notes: z.string().optional().or(z.literal("")).default(""),
  status: z.enum(["lead", "progress", "active", "completed", "order_soon"]).default("lead"),
  visited: z.boolean().default(false),
  created_by: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canAccess(session, "customers"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const tenantId = tenantOf(session)!;

  const mode = req.nextUrl.searchParams.get("mode");
  if (mode === "dropdown") {
    const dropdownSearch = req.nextUrl.searchParams.get("search")?.trim() || "";
    const dropdownLimit = Math.max(1, Math.min(200, Number(req.nextUrl.searchParams.get("limit")) || 30));
    const includeIdRaw = Number(req.nextUrl.searchParams.get("include_id"));
    const includeId = Number.isInteger(includeIdRaw) && includeIdRaw > 0 ? includeIdRaw : null;

    let dropdownWhere = "WHERE tenant_id = ? AND COALESCE(is_trashed, 0) = 0";
    const dropdownParams: unknown[] = [tenantId];

    if (dropdownSearch) {
      dropdownWhere += " AND (name ILIKE ? OR phone ILIKE ? OR product ILIKE ?)";
      const like = `%${dropdownSearch}%`;
      dropdownParams.push(like, like, like);
    }

    const orderClause = dropdownSearch ? "ORDER BY name ASC" : "ORDER BY id DESC";
    const customers = await query<{ id: number; name: string; phone: string | null; address: string | null; product: string | null }>(
      `SELECT id, name, phone, address, product
       FROM customers
       ${dropdownWhere}
       ${orderClause}
       LIMIT ?`,
      [...dropdownParams, dropdownLimit]
    );

    if (includeId && !customers.some((c) => c.id === includeId)) {
      const included = await queryOne<{ id: number; name: string; phone: string | null; address: string | null; product: string | null }>(
        `SELECT id, name, phone, address, product
         FROM customers
         WHERE id = ? AND tenant_id = ? AND COALESCE(is_trashed, 0) = 0`,
        [includeId, tenantId]
      );
      if (included) customers.unshift(included);
    }

    return NextResponse.json({ data: customers });
  }

  const filter = req.nextUrl.searchParams.get("filter") || req.nextUrl.searchParams.get("status") || "all";
  const search = req.nextUrl.searchParams.get("search")?.trim();
  const period = req.nextUrl.searchParams.get("period");
  const date = req.nextUrl.searchParams.get("date");
  const { page, limit, offset } = paginationParams(req, 10);

  const dateFilter = buildDateFilter("c.created_at", period, date);

  let statusWhere = " WHERE c.tenant_id = ?";
  const statusParams: unknown[] = [tenantId];

  if (filter === "trash") {
    statusWhere += " AND COALESCE(c.is_trashed, 0) = 1";
  } else {
    statusWhere += " AND COALESCE(c.is_trashed, 0) = 0";
    if (filter !== "all") {
      statusWhere += " AND c.status = ?";
      statusParams.push(filter);
    }
  }

  if (search) {
    statusWhere += " AND (c.name ILIKE ? OR c.phone ILIKE ? OR c.product ILIKE ? OR c.email ILIKE ? OR a.name ILIKE ?)";
    const like = `%${search}%`;
    statusParams.push(like, like, like, like, like);
  }
  statusWhere += dateFilter.clause;
  statusParams.push(...dateFilter.params);

  const [customers, totalRow, counts] = await Promise.all([
    query(
      `SELECT c.*, a.name AS created_by_name,
         (SELECT COUNT(*) FROM appointments ap WHERE ap.customer_id = c.id AND COALESCE(ap.is_trashed, 0) = 0) AS appointment_count,
         (SELECT ap.appointment_date FROM appointments ap WHERE ap.customer_id = c.id AND COALESCE(ap.is_trashed, 0) = 0 ORDER BY ap.appointment_date DESC LIMIT 1) AS appointment_date
       FROM customers c LEFT JOIN admins a ON a.id = c.created_by
       ${statusWhere} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
      [...statusParams, limit, offset]
    ),
    queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM customers c LEFT JOIN admins a ON a.id = c.created_by ${statusWhere}`, statusParams),
    queryOne<{ all_count: number; lead_count: number; progress_count: number; active_count: number; completed_count: number; order_soon_count: number; trash_count: number }>(
      `SELECT
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 THEN 1 ELSE 0 END) AS all_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 AND c.status='lead' THEN 1 ELSE 0 END) AS lead_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 AND c.status='progress' THEN 1 ELSE 0 END) AS progress_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 AND c.status='active' THEN 1 ELSE 0 END) AS active_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 AND (c.status='completed' OR c.status='inactive') THEN 1 ELSE 0 END) AS completed_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 0 AND c.status='order_soon' THEN 1 ELSE 0 END) AS order_soon_count,
         SUM(CASE WHEN COALESCE(c.is_trashed, 0) = 1 THEN 1 ELSE 0 END) AS trash_count
       FROM customers c WHERE c.tenant_id = ?${dateFilter.clause}`,
      [tenantId, ...dateFilter.params]
    ),
  ]);

  return NextResponse.json({
    data: customers,
    total: totalRow?.c ?? 0,
    page,
    limit,
    counts: {
      all: counts?.all_count ?? 0,
      lead: counts?.lead_count ?? 0,
      progress: counts?.progress_count ?? 0,
      active: counts?.active_count ?? 0,
      completed: counts?.completed_count ?? 0,
      order_soon: counts?.order_soon_count ?? 0,
      trash: counts?.trash_count ?? 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canAccess(session, "customers"))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const tenantId = tenantOf(session)!;

  const body = await req.json().catch(() => null);
  const parsed = customerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid data" },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const createdBy = d.created_by || session.id;

  // Duplicate mobile number prevention for this tenant
  const normPhone = normalizePhone10(d.phone);
  if (normPhone && normPhone.length >= 10) {
    const existingCust = await queryOne<{ id: number; name: string; phone: string; status: string }>(
      `SELECT id, name, phone, status 
       FROM customers 
       WHERE tenant_id = ? 
         AND COALESCE(is_trashed, 0) = 0 
         AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 10) = ?
       LIMIT 1`,
      [tenantId, normPhone.slice(-10)]
    );

    if (existingCust) {
      return NextResponse.json(
        {
          error: `Duplicate Entry: Customer already exists with mobile number "${d.phone}" — ${existingCust.name} (${existingCust.status.toUpperCase()})`,
          existingCustomer: existingCust,
        },
        { status: 409 }
      );
    }
  }

  // Check customer/lead limits for this tenant
  const superAdminSettings = await getSettings(0);
  const tenantAdmin = await queryOne<{ plan_type: string }>("SELECT plan_type FROM admins WHERE id = ?", [tenantId]);
  const limits = getPlanLimits(tenantAdmin?.plan_type, superAdminSettings);

  if (limits.maxCustomers !== -1) {
    const custCountRow = await queryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM customers WHERE tenant_id = ? AND COALESCE(is_trashed, 0) = 0",
      [tenantId]
    );
    const currentCustomers = Number(custCountRow?.count || 0);
    if (currentCustomers >= limits.maxCustomers) {
      return NextResponse.json(
        {
          error: `Customer/Lead limit reached (${limits.maxCustomers}) for your current ${tenantAdmin?.plan_type || "trial"} plan. Please upgrade your subscription plan to add more customers.`,
        },
        { status: 403 }
      );
    }
  }

  const result = await execute(
    `INSERT INTO customers (tenant_id, name, product, email, phone, address, notes, status, visited, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tenantId, d.name, d.product, d.email, d.phone, d.address, d.notes, d.status, d.visited ? 1 : 0, createdBy]
  );

  const customer = await query("SELECT * FROM customers WHERE id = ?", [result.insertId]);

  logActivity({
    tenantId,
    actorId: session.id,
    actorName: session.name,
    action: "Added new Customer",
    entityType: "customer",
    entityId: result.insertId,
    entityLabel: d.name,
  });

  return NextResponse.json(customer[0], { status: 201 });
}
