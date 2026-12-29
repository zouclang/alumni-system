import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { ADMIN_CONTACT_WECHAT } from '@/lib/supply-demand';
import { sanitizeImageList } from '@/lib/image-compress';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const db = getDb();
    const status = (req.nextUrl.searchParams.get('status') || 'PENDING').toUpperCase();
    const type = (req.nextUrl.searchParams.get('type') || '').toUpperCase();

    let where = '1=1';
    const params: any[] = [];

    if (status === 'HISTORY') {
      where += ` AND p.status IN ('REJECTED', 'CLOSED')`;
    } else if (status !== 'ALL') {
      where += ` AND p.status = ?`;
      params.push(status);
    }

    if (type === 'SUPPLY' || type === 'DEMAND') {
      where += ` AND p.type = ?`;
      params.push(type);
    }

    const rows = db
      .prepare(
        `
      SELECT
        p.*,
        u.username as publisher_username,
        a.name as publisher_name,
        a.college as publisher_college,
        a.enrollment_year as publisher_enrollment_year,
        a.company as publisher_profile_company,
        a.phone as publisher_profile_phone,
        a.wechat_id as publisher_profile_wechat
      FROM supply_demand_posts p
      LEFT JOIN users u ON p.publisher_user_id = u.id
      LEFT JOIN alumni a ON p.publisher_alumni_id = a.id
      WHERE ${where}
      ORDER BY CASE WHEN p.status = 'PENDING' THEN p.created_at ELSE p.updated_at END DESC
    `
      )
      .all(...params) as any[];

    const formatted = rows.map((r) => {
      let tags: string[] = [];
      try {
        const parsed = JSON.parse(r.tags || '[]');
        if (Array.isArray(parsed)) tags = parsed;
      } catch {}
      let images: string[] = [];
      try {
        images = sanitizeImageList(JSON.parse(r.images || '[]'));
      } catch {}
      return {
        ...r,
        tags,
        images,
        admin_contact: (r.admin_contact && String(r.admin_contact).trim()) || ADMIN_CONTACT_WECHAT,
      };
    });

    const pendingCount = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts WHERE status = 'PENDING'`).get() as { count: number }
    ).count;
    const approvedCount = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts WHERE status = 'APPROVED'`).get() as { count: number }
    ).count;
    const historyCount = (
      db.prepare(`SELECT COUNT(*) as count FROM supply_demand_posts WHERE status IN ('REJECTED', 'CLOSED')`).get() as {
        count: number;
      }
    ).count;

    return NextResponse.json({
      posts: formatted,
      counts: {
        pending: pendingCount,
        approved: approvedCount,
        history: historyCount,
      },
    });
  } catch (error) {
    console.error('GET /api/admin/supply-demand error:', error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const db = getDb();
    const body = await req.json();
    const { id, action, reject_reason, is_contact_public, admin_contact } = body;
    const postId = Number(id);
    if (!postId) {
      return NextResponse.json({ error: '缺少供需ID' }, { status: 400 });
    }

    const post = db.prepare('SELECT * FROM supply_demand_posts WHERE id = ?').get(postId) as any;
    if (!post) {
      return NextResponse.json({ error: '该条供需信息不存在' }, { status: 404 });
    }

    if (action === 'edit') {
      const type = String(body.type || post.type).toUpperCase();
      const title = String(body.title ?? post.title).trim();
      const category = String(body.category ?? post.category).trim();
      const company_name = String(body.company_name ?? post.company_name ?? '').trim();
      const location = String(body.location ?? post.location ?? '苏州').trim() || '苏州';
      const budget_or_price = String(body.budget_or_price ?? post.budget_or_price ?? '').trim();
      const description = String(body.description ?? post.description).trim();
      const contact_name = String(body.contact_name ?? post.contact_name).trim();
      const contact_phone = String(body.contact_phone ?? post.contact_phone).trim();
      const contact_wechat = String(body.contact_wechat ?? post.contact_wechat ?? '').trim();
      const contact_email = String(body.contact_email ?? post.contact_email ?? '').trim();
      const nextAdminContact = String(body.admin_contact ?? post.admin_contact ?? '').trim() || ADMIN_CONTACT_WECHAT;
      const nextIsPublic =
        typeof body.is_contact_public === 'boolean'
          ? body.is_contact_public ? 1 : 0
          : post.is_contact_public ? 1 : 0;
      const tags = Array.isArray(body.tags)
        ? JSON.stringify(body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8))
        : post.tags || '[]';
      const images =
        body.images !== undefined
          ? JSON.stringify(sanitizeImageList(body.images))
          : post.images || '[]';

      if ((type !== 'SUPPLY' && type !== 'DEMAND') || !title || !category || !description || !contact_name || !contact_phone) {
        return NextResponse.json({ error: '请填写所有必填字段（标题、分类、说明、联系人、电话）' }, { status: 400 });
      }

      db.prepare(
        `
        UPDATE supply_demand_posts
        SET type = ?, title = ?, category = ?, company_name = ?, location = ?,
            budget_or_price = ?, description = ?, tags = ?, images = ?,
            contact_name = ?, contact_phone = ?, contact_wechat = ?, contact_email = ?,
            admin_contact = ?, is_contact_public = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `
      ).run(
        type,
        title,
        category,
        company_name,
        location,
        budget_or_price,
        description,
        tags,
        images,
        contact_name,
        contact_phone,
        contact_wechat,
        contact_email,
        nextAdminContact,
        nextIsPublic,
        postId
      );

      return NextResponse.json({ success: true, message: '修改成功' });
    }

    if (action === 'update_admin_contact') {
      const nextContact = String(admin_contact || '').trim() || ADMIN_CONTACT_WECHAT;
      db.prepare(
        `UPDATE supply_demand_posts SET admin_contact = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(nextContact, postId);
      return NextResponse.json({
        success: true,
        admin_contact: nextContact,
      });
    }

    if (action === 'toggle_public') {
      const nextPublic =
        typeof is_contact_public === 'boolean'
          ? is_contact_public ? 1 : 0
          : post.is_contact_public ? 0 : 1;
      db.prepare(
        `UPDATE supply_demand_posts SET is_contact_public = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(nextPublic, postId);
      return NextResponse.json({
        success: true,
        is_contact_public: Boolean(nextPublic),
      });
    }

    let nextStatus = post.status;
    let reason: string | null = null;
    const resolvedAdminContact =
      admin_contact !== undefined
        ? String(admin_contact || '').trim() || ADMIN_CONTACT_WECHAT
        : (post.admin_contact && String(post.admin_contact).trim()) || ADMIN_CONTACT_WECHAT;

    if (action === 'approve' || action === 'reopen') {
      nextStatus = 'APPROVED';
      reason = null;
    } else if (action === 'reject') {
      nextStatus = 'REJECTED';
      reason = String(reject_reason || '').trim() || '不符合平台发布规范';
    } else if (action === 'close') {
      nextStatus = 'CLOSED';
      reason = post.reject_reason || null;
    } else {
      return NextResponse.json({ error: '无效的操作类型' }, { status: 400 });
    }

    db.prepare(
      `
      UPDATE supply_demand_posts
      SET status = ?, reject_reason = ?, admin_contact = ?, reviewed_by_user_id = ?, reviewed_at = CURRENT_TIMESTAMP,
          user_notified = 0, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `
    ).run(nextStatus, reason, resolvedAdminContact, session.userId, postId);

    return NextResponse.json({ success: true, status: nextStatus, admin_contact: resolvedAdminContact });
  } catch (error) {
    console.error('PATCH /api/admin/supply-demand error:', error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const db = getDb();
    const { id } = await req.json();
    const postId = Number(id);
    if (!postId) {
      return NextResponse.json({ error: '缺少供需ID' }, { status: 400 });
    }

    db.prepare('DELETE FROM supply_demand_posts WHERE id = ?').run(postId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/admin/supply-demand error:', error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
