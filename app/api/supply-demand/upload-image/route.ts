import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

const MAX_SIZE_BYTES = 500 * 1024; // 500KB strict limit

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: '请先登录后再上传图片' }, { status: 401 });
    }

    const db = getDb();
    const userRow = db
      .prepare('SELECT id, role, status FROM users WHERE id = ?')
      .get(session.userId) as { id: number; role: string; status: string } | undefined;

    if (!userRow || (userRow.role !== 'ADMIN' && userRow.status !== 'APPROVED')) {
      return NextResponse.json({ error: '您的账号尚未通过审核，暂无法上传图片' }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get('image') as File | null;

    if (!file) {
      return NextResponse.json({ error: '请选择要上传的图片' }, { status: 400 });
    }

    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: '仅支持上传图片格式文件（JPG/PNG/WebP）' }, { status: 400 });
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: `图片大小不能超过 500KB（当前 ${(file.size / 1024).toFixed(0)}KB）` },
        { status: 400 }
      );
    }

    const uploadDir = path.join(process.cwd(), 'data', 'uploads', 'supply-demand');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const ext =
      file.type === 'image/png' ? '.png' : file.type === 'image/webp' ? '.webp' : '.jpg';
    const rand = Math.random().toString(36).slice(2, 8);
    const filename = `sd_${userRow.id}_${Date.now()}_${rand}${ext}`;
    const filePath = path.join(uploadDir, filename);

    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(filePath, buffer);

    const url = `/api/supply-demand/image/${filename}`;
    return NextResponse.json({
      success: true,
      url,
      size: file.size,
    });
  } catch (error) {
    console.error('POST /api/supply-demand/upload-image error:', error);
    return NextResponse.json({ error: '图片上传失败，请重试' }, { status: 500 });
  }
}
