import type { Metadata } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://godii.top:8085';
const shareImageUrl = `${BASE_URL}/share-alumni.png?v=2026`;
const title = '连理供需汇 - 大工苏州校友供需资源对接平台';
const description = '大连理工大学苏州校友会专属供需对接平台，汇聚校友企业与个人优质供应资源与合作需求，供需精准匹配，携手共赢。';

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title,
  description,
  openGraph: {
    title,
    description,
    url: `${BASE_URL}/supply-demand`,
    siteName: '大工人在苏州 · 连理供需汇',
    images: [
      {
        url: shareImageUrl,
        width: 600,
        height: 600,
        alt: title,
      },
    ],
    locale: 'zh_CN',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title,
    description,
    images: [shareImageUrl],
  },
  other: {
    'itemprop:name': title,
    'itemprop:description': description,
    'itemprop:image': shareImageUrl,
  },
};

export default function SupplyDemandLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="image_src" href={shareImageUrl} />
      <meta itemProp="name" content={title} />
      <meta itemProp="description" content={description} />
      <meta itemProp="image" content={shareImageUrl} />

      <div style={{ display: 'none' }}>
        <img src={shareImageUrl} width="300" height="300" alt={title} />
        <p>{description}</p>
      </div>

      {children}
    </>
  );
}
