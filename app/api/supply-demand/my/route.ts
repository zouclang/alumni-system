import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { sanitizePostForViewer } from '@/lib/supply-demand';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = getDb();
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
      WHERE p.publisher_user_id = ?
      ORDER BY p.created_at DESC, p.id DESC
    `
      )
      .all(session.userId) as any[];

    const data = rows.map((row) => sanitizePostForViewer(row, { isOwner: true, isAdmin: session.role === 'ADMIN' }));

    return NextResponse.json({ data });
  } catch (error) {
    console.error('GET /api/supply-demand/my error:', error);
    return NextResponse.json({ error: '加载我的发布失败' }, { status: 500 });
  }
}
