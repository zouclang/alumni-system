import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { sanitizePostForViewer } from '@/lib/supply-demand';
import { sanitizeImageList } from '@/lib/image-compress';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: '仅限已注册校友会员查看，请先登录' }, { status: 401 });
    }

    const db = getDb();
    const userCheck = db.prepare('SELECT id, role, status FROM users WHERE id = ?').get(session.userId) as
      | { id: number; role: string; status: string }
      | undefined;

    if (!userCheck || (userCheck.role !== 'ADMIN' && userCheck.status !== 'APPROVED')) {
      return NextResponse.json({ error: '您的校友账号尚未通过审核，暂无法访问' }, { status: 403 });
    }

    const isAdmin = userCheck.role === 'ADMIN';

    const { searchParams } = new URL(req.url);
    const type = (searchParams.get('type') || '').toUpperCase(); // 'SUPPLY' | 'DEMAND' | ''
    const category = (searchParams.get('category') || '').trim();
    const search = (searchParams.get('search') || '').trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(searchParams.get('pageSize') || '12', 10) || 12));
    const offset = (page - 1) * pageSize;

    const supplyCount = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts WHERE status = 'APPROVED' AND type = 'SUPPLY'`).get() as {
        count: number;
      }
    ).count;
    const demandCount = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts WHERE status = 'APPROVED' AND type = 'DEMAND'`).get() as {
        count: number;
      }
    ).count;

    let where = `p.status = 'APPROVED'`;
    const bindParams: any[] = [];

    if (type === 'SUPPLY' || type === 'DEMAND') {
      where += ` AND p.type = ?`;
      bindParams.push(type);
    }

    if (category) {
      where += ` AND p.category = ?`;
      bindParams.push(category);
    }

    if (search) {
      if (isAdmin) {
        where += ` AND (p.title LIKE ? OR p.description LIKE ? OR p.company_name LIKE ? OR p.contact_name LIKE ? OR p.tags LIKE ? OR p.category LIKE ?)`;
        const q = `%${search}%`;
        bindParams.push(q, q, q, q, q, q);
      } else {
        // Only match company_name when admin explicitly enabled public contact display
        where += ` AND (p.title LIKE ? OR p.description LIKE ? OR p.tags LIKE ? OR p.category LIKE ? OR (p.is_contact_public = 1 AND p.company_name LIKE ?))`;
        const q = `%${search}%`;
        bindParams.push(q, q, q, q, q);
      }
    }

    const total = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts p WHERE ${where}`).get(...bindParams) as { count: number }
    ).count;

    const rows = db
      .prepare(
        `
      SELECT
        p.*,
        a.name as publisher_name,
        a.college as publisher_college,
        a.enrollment_year as publisher_enrollment_year
      FROM supply_demand_posts p
      LEFT JOIN alumni a ON p.publisher_alumni_id = a.id
      WHERE ${where}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ? OFFSET ?
    `
      )
      .all(...bindParams, pageSize, offset) as any[];

    // Regular members never see publisher personal/contact info on the public board
    const data = rows.map((row) =>
      sanitizePostForViewer(row, {
        isAdmin,
        isOwner: false,
      })
    );

    return NextResponse.json({
      data,
      total,
      supplyCount,
      demandCount,
      page,
      pageSize,
      isAdmin,
    });
  } catch (error) {
    console.error('GET /api/supply-demand error:', error);
    return NextResponse.json({ error: '加载供需信息失败' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: '请先登录已注册的校友账号后再发布供需信息' }, { status: 401 });
    }

    const db = getDb();
    const userRow = db
      .prepare('SELECT id, alumni_id, role, status FROM users WHERE id = ?')
      .get(session.userId) as { id: number; alumni_id: number | null; role: string; status: string } | undefined;

    if (!userRow || (userRow.role !== 'ADMIN' && userRow.status !== 'APPROVED')) {
      return NextResponse.json({ error: '您的校友账号尚未审核通过，暂无法发布' }, { status: 403 });
    }

    const body = await req.json();
    const type = String(body.type || '').toUpperCase();
    const title = String(body.title || '').trim();
    const category = String(body.category || '').trim();
    const company_name = String(body.company_name || '').trim();
    const location = String(body.location || '苏州').trim() || '苏州';
    const budget_or_price = String(body.budget_or_price || '').trim();
    const description = String(body.description || '').trim();
    const contact_name = String(body.contact_name || '').trim();
    const contact_phone = String(body.contact_phone || '').trim();
    const contact_wechat = String(body.contact_wechat || '').trim();
    const contact_email = String(body.contact_email || '').trim();
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [];
    const images = sanitizeImageList(body.images);

    if (type !== 'SUPPLY' && type !== 'DEMAND') {
      return NextResponse.json({ error: '请选择发布类型（供应或需求）' }, { status: 400 });
    }
    if (!title || title.length < 2 || title.length > 80) {
      return NextResponse.json({ error: '请填写2-80字的标题' }, { status: 400 });
    }
    if (!category) {
      return NextResponse.json({ error: '请选择所属行业/分类' }, { status: 400 });
    }
    if (!description || description.length < 10) {
      return NextResponse.json({ error: '请填写至少10字的详细供需说明' }, { status: 400 });
    }
    if (!contact_name || !contact_phone) {
      return NextResponse.json({ error: '请填写联系人和联系电话（仅管理员对接使用，对外严格保密）' }, { status: 400 });
    }

    const initialStatus = userRow.role === 'ADMIN' ? 'APPROVED' : 'PENDING';
    const reviewedBy = userRow.role === 'ADMIN' ? userRow.id : null;
    const reviewedAt = userRow.role === 'ADMIN' ? new Date().toISOString() : null;

    const result = db
      .prepare(
        `
      INSERT INTO supply_demand_posts (
        publisher_user_id, publisher_alumni_id, type, title, category,
        company_name, location, budget_or_price, description, tags, images,
        contact_name, contact_phone, contact_wechat, contact_email,
        status, reviewed_by_user_id, reviewed_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        userRow.id,
        userRow.alumni_id || null,
        type,
        title,
        category,
        company_name,
        location,
        budget_or_price,
        description,
        JSON.stringify(tags),
        JSON.stringify(images),
        contact_name,
        contact_phone,
        contact_wechat,
        contact_email,
        initialStatus,
        reviewedBy,
        reviewedAt
      );

    return NextResponse.json({
      id: result.lastInsertRowid,
      status: initialStatus,
      message:
        initialStatus === 'APPROVED'
          ? '发布成功，已对外展示'
          : '提交成功！您的供需信息已进入管理员审核队列，审核通过后将立即发布展示。',
    });
  } catch (error) {
    console.error('POST /api/supply-demand error:', error);
    return NextResponse.json({ error: '提交失败，请稍后重试' }, { status: 500 });
  }
}
