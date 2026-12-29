export type SupplyDemandType = 'SUPPLY' | 'DEMAND';
export type SupplyDemandStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLOSED';

export const ADMIN_CONTACT_WECHAT = '13913536653';

export const SUPPLY_DEMAND_CATEGORIES = [
  '智能制造与自动化',
  '软件IT与AI数智化',
  '供应链与产品采购',
  '企服财税与法律咨询',
  '建筑工程与规划设计',
  '新材料与生物医药',
  '投融资与金融服务',
  '市场渠道与品牌推广',
  '场地物业与空间租赁',
  '生活消费与校友团购',
  '技术合作与产学研',
  '其他资源合作',
] as const;

export const PRESET_SUPPLY_TAGS = [
  '校友专享价',
  '一手资源',
  '源头厂家',
  '免费咨询',
  '长三角覆盖',
  '可实地考察',
  '定制开发',
  '现货直发',
];

export const PRESET_DEMAND_TAGS = [
  '急需对接',
  '校友优先',
  '长期合作',
  '项目外包',
  '诚寻供应商',
  '诚寻渠道',
  '资金支持',
  '技术攻关',
];

export interface SanitizeOptions {
  isAdmin?: boolean;
  isOwner?: boolean;
}

/**
 * Sanitizes a supply/demand post before sending it over the network.
 * - ADMIN always receives full personal & contact details.
 * - Post Owner always receives full details for their own post.
 * - Regular registered members receive full details ONLY when admin has toggled
 *   `is_contact_public = 1` ("对外展示") on that post; otherwise all personal &
 *   contact fields are stripped server-side and routed via Admin WeChat.
 */
export function sanitizePostForViewer(row: any, options: SanitizeOptions = {}) {
  const { isAdmin = false, isOwner = false } = options;
  const isContactPublic = Boolean(row.is_contact_public);
  const canViewPrivate = isAdmin || isOwner || isContactPublic;
  const resolvedAdminWechat =
    row.admin_contact && String(row.admin_contact).trim()
      ? String(row.admin_contact).trim()
      : ADMIN_CONTACT_WECHAT;

  let parsedTags: string[] = [];
  try {
    const t = JSON.parse(row.tags || '[]');
    if (Array.isArray(t)) parsedTags = t;
  } catch {}

  let parsedImages: string[] = [];
  try {
    const imgs = JSON.parse(row.images || '[]');
    if (Array.isArray(imgs)) {
      parsedImages = imgs
        .filter((u: any) => typeof u === 'string' && u.startsWith('/api/supply-demand/image/'))
        .slice(0, 3);
    }
  } catch {}

  if (!canViewPrivate) {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      category: row.category,
      company_name: '',
      location: row.location || '苏州',
      budget_or_price: row.budget_or_price || '',
      description: row.description,
      tags: parsedTags,
      images: parsedImages,
      status: row.status,
      view_count: row.view_count || 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
      publisher_display_name: '大工认证校友',
      publisher_college: '',
      publisher_enrollment_year: '',
      publisher_alumni_id: null,
      is_owner: false,
      is_contact_public: false,
      contact_via_admin: true,
      admin_wechat: resolvedAdminWechat,
      contact_name: null,
      contact_phone: null,
      contact_wechat: null,
      contact_email: null,
    };
  }

  return {
    id: row.id,
    publisher_user_id: isAdmin || isOwner ? row.publisher_user_id : undefined,
    publisher_alumni_id: row.publisher_alumni_id || null,
    type: row.type,
    title: row.title,
    category: row.category,
    company_name: row.company_name || '',
    location: row.location || '苏州',
    budget_or_price: row.budget_or_price || '',
    description: row.description,
    tags: parsedTags,
    images: parsedImages,
    status: row.status,
    reject_reason: isAdmin || isOwner ? (row.reject_reason || null) : null,
    view_count: row.view_count || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    reviewed_at: row.reviewed_at || null,
    publisher_display_name: row.publisher_name || row.contact_name || '大工校友',
    publisher_college: row.publisher_college || '',
    publisher_enrollment_year: row.publisher_enrollment_year || '',
    is_owner: isOwner,
    is_contact_public: isContactPublic,
    contact_via_admin: !isContactPublic,
    admin_wechat: resolvedAdminWechat,
    contact_name: row.contact_name,
    contact_phone: row.contact_phone,
    contact_wechat: row.contact_wechat || '',
    contact_email: row.contact_email || '',
  };
}
