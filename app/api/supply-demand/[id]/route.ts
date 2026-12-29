import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { ADMIN_CONTACT_WECHAT, sanitizePostForViewer } from '@/lib/supply-demand';
import { sanitizeImageList } from '@/lib/image-compress';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: '仅限已注册校友会员查看，请先登录' }, { status: 401 });
    }

    const { id } = await context.params;
    const postId = Number(id);
    if (!postId || Number.isNaN(postId)) {
      return NextResponse.json({ error: '无效的供需ID' }, { status: 400 });
    }

    const db = getDb();
    const userCheck = db.prepare('SELECT id, role, status FROM users WHERE id = ?').get(session.userId) as
      | { id: number; role: string; status: string }
      | undefined;

    if (!userCheck || (userCheck.role !== 'ADMIN' && userCheck.status !== 'APPROVED')) {
      return NextResponse.json({ error: '您的校友账号尚未通过审核，暂无法查看' }, { status: 403 });
    }

    const isAdmin = userCheck.role === 'ADMIN';

    const row = db
      .prepare(
        `
      SELECT
        p.*,
        a.name as publisher_name,
        a.college as publisher_college,
        a.enrollment_year as publisher_enrollment_year
      FROM supply_demand_posts p
      LEFT JOIN alumni a ON p.publisher_alumni_id = a.id
      WHERE p.id = ?
    `
      )
      .get(postId) as any;

    if (!row) {
      return NextResponse.json({ error: '该供需信息不存在' }, { status: 404 });
    }

    const isOwner = session.userId === row.publisher_user_id;
    if (row.status !== 'APPROVED' && !isOwner && !isAdmin) {
      return NextResponse.json({ error: '该供需信息暂未公开或已下架' }, { status: 404 });
    }

    if (row.status === 'APPROVED') {
      db.prepare('UPDATE supply_demand_posts SET view_count = COALESCE(view_count, 0) + 1 WHERE id = ?').run(postId);
      row.view_count = (row.view_count || 0) + 1;
    }

    return NextResponse.json({
      data: sanitizePostForViewer(row, { isAdmin, isOwner }),
      isAdmin,
    });
  } catch (error) {
    console.error('GET /api/supply-demand/[id] error:', error);
    return NextResponse.json({ error: '获取详情失败' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const postId = Number(id);
    if (!postId || Number.isNaN(postId)) {
      return NextResponse.json({ error: '无效的供需ID' }, { status: 400 });
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM supply_demand_posts WHERE id = ?').get(postId) as any;
    if (!existing) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 });
    }

    const isAdmin = session.role === 'ADMIN';
    const isOwner = existing.publisher_user_id === session.userId;
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: '无权操作此条信息' }, { status: 403 });
    }

    const body = await req.json();

    if (body.action === 'update_admin_contact') {
      if (!isAdmin) {
        return NextResponse.json({ error: '仅管理员可修改对接人联系方式' }, { status: 403 });
      }
      const nextContact = String(body.admin_contact || '').trim() || ADMIN_CONTACT_WECHAT;
      db.prepare(
        `UPDATE supply_demand_posts SET admin_contact = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(nextContact, postId);
      return NextResponse.json({
        success: true,
        admin_contact: nextContact,
      });
    }

    if (body.action === 'toggle_public') {
      if (!isAdmin) {
        return NextResponse.json({ error: '仅管理员可设置对外展示' }, { status: 403 });
      }
      const nextPublic =
        typeof body.is_contact_public === 'boolean'
          ? body.is_contact_public ? 1 : 0
          : existing.is_contact_public ? 0 : 1;
      db.prepare(
        `UPDATE supply_demand_posts SET is_contact_public = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(nextPublic, postId);
      return NextResponse.json({
        success: true,
        is_contact_public: Boolean(nextPublic),
      });
    }

    if (body.action === 'close') {
      db.prepare(`UPDATE supply_demand_posts SET status = 'CLOSED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(postId);
      return NextResponse.json({ success: true, status: 'CLOSED' });
    }

    if (body.action === 'reopen') {
      const nextStatus = isAdmin ? 'APPROVED' : 'PENDING';
      db.prepare(
        `UPDATE supply_demand_posts SET status = ?, reject_reason = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(nextStatus, postId);
      return NextResponse.json({
        success: true,
        status: nextStatus,
        message: nextStatus === 'APPROVED' ? '已重新上架' : '已重新提交审核',
      });
    }

    const type = String(body.type || existing.type).toUpperCase();
    const title = String(body.title ?? existing.title).trim();
    const category = String(body.category ?? existing.category).trim();
    const company_name = String(body.company_name ?? existing.company_name ?? '').trim();
    const location = String(body.location ?? existing.location ?? '苏州').trim() || '苏州';
    const budget_or_price = String(body.budget_or_price ?? existing.budget_or_price ?? '').trim();
    const description = String(body.description ?? existing.description).trim();
    const contact_name = String(body.contact_name ?? existing.contact_name).trim();
    const contact_phone = String(body.contact_phone ?? existing.contact_phone).trim();
    const contact_wechat = String(body.contact_wechat ?? existing.contact_wechat ?? '').trim();
    const contact_email = String(body.contact_email ?? existing.contact_email ?? '').trim();
    const tags = Array.isArray(body.tags)
      ? JSON.stringify(body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8))
      : existing.tags || '[]';
    const images =
      body.images !== undefined
        ? JSON.stringify(sanitizeImageList(body.images))
        : existing.images || '[]';

    if ((type !== 'SUPPLY' && type !== 'DEMAND') || !title || !category || !description || !contact_name || !contact_phone) {
      return NextResponse.json({ error: '请填写所有必填项' }, { status: 400 });
    }

    const nextStatus = isAdmin ? existing.status : 'PENDING';
    const nextAdminContact =
      isAdmin && body.admin_contact !== undefined
        ? String(body.admin_contact || '').trim() || ADMIN_CONTACT_WECHAT
        : existing.admin_contact || ADMIN_CONTACT_WECHAT;
    const nextIsContactPublic =
      isAdmin && typeof body.is_contact_public === 'boolean'
        ? body.is_contact_public ? 1 : 0
        : existing.is_contact_public ? 1 : 0;

    db.prepare(
      `
      UPDATE supply_demand_posts
      SET type = ?, title = ?, category = ?, company_name = ?, location = ?,
          budget_or_price = ?, description = ?, tags = ?, images = ?,
          contact_name = ?, contact_phone = ?, contact_wechat = ?, contact_email = ?,
          admin_contact = ?, is_contact_public = ?,
          status = ?, reject_reason = NULL, updated_at = CURRENT_TIMESTAMP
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
      nextIsContactPublic,
      nextStatus,
      postId
    );

    return NextResponse.json({
      success: true,
      status: nextStatus,
      message: isAdmin ? '修改成功' : '修改已提交，等待管理员重新审核后发布',
    });
  } catch (error) {
    console.error('PATCH /api/supply-demand/[id] error:', error);
    return NextResponse.json({ error: '更新失败' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const postId = Number(id);
    if (!postId || Number.isNaN(postId)) {
      return NextResponse.json({ error: '无效的供需ID' }, { status: 400 });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id, publisher_user_id FROM supply_demand_posts WHERE id = ?').get(postId) as any;
    if (!existing) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 });
    }

    if (session.role !== 'ADMIN' && existing.publisher_user_id !== session.userId) {
      return NextResponse.json({ error: '无权删除此条信息' }, { status: 403 });
    }

    db.prepare('DELETE FROM supply_demand_posts WHERE id = ?').run(postId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/supply-demand/[id] error:', error);
    return NextResponse.json({ error: '删除失败' }, { status: 500 });
  }
}
