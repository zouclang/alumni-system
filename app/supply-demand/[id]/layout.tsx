import type { Metadata } from 'next';
import { getDb } from '@/lib/db';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://godii.top:8085';
const shareImageUrl = `${BASE_URL}/share-alumni.png?v=2026`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const fallbackTitle = '连理供需汇 · 大工苏州校友资源对接';
  const fallbackDesc = '大连理工大学苏州校友会供需资源对接平台，登录通讯录查看完整详情与对接方式。';

  try {
    const postId = Number(id);
    if (!postId || Number.isNaN(postId)) {
      return { title: fallbackTitle, description: fallbackDesc };
    }

    const db = getDb();
    // Only expose anonymized public metadata for APPROVED posts (never leaks personal/contact info)
    const post = db
      .prepare(
        `SELECT id, type, title, category, location, budget_or_price, description
         FROM supply_demand_posts
         WHERE id = ? AND status = 'APPROVED'`
      )
      .get(postId) as any;

    if (!post) {
      return { title: fallbackTitle, description: fallbackDesc };
    }

    const typeLabel = post.type === 'SUPPLY' ? '供应' : '需求';
    const title = `【${typeLabel}】${post.title} | 连理供需汇`;
    const summary = String(post.description || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 75);
    const budgetPart = post.budget_or_price ? ` · ${post.budget_or_price}` : '';
    const desc = `编号#${post.id} · ${post.category} · ${post.location || '苏州'}${budgetPart}。${summary}${summary.length >= 75 ? '…' : ''}`;

    return {
      metadataBase: new URL(BASE_URL),
      title,
      description: desc,
      openGraph: {
        title,
        description: desc,
        url: `${BASE_URL}/supply-demand/${postId}`,
        siteName: '大工人在苏州 · 连理供需汇',
        type: 'article',
        locale: 'zh_CN',
        images: [
          {
            url: shareImageUrl,
            width: 600,
            height: 600,
            alt: title,
          },
        ],
      },
      twitter: {
        card: 'summary',
        title,
        description: desc,
        images: [shareImageUrl],
      },
      other: {
        'itemprop:name': title,
        'itemprop:description': desc,
        'itemprop:image': shareImageUrl,
      },
    };
  } catch {
    return { title: fallbackTitle, description: fallbackDesc };
  }
}

export default function SupplyDemandDetailLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="image_src" href={shareImageUrl} />
      <meta itemProp="image" content={shareImageUrl} />
      <div style={{ display: 'none' }}>
        <img src={shareImageUrl} width="300" height="300" alt="连理供需汇" />
      </div>
      {children}
    </>
  );
}
