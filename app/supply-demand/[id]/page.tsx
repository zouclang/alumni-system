'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import SupplyDemandImageUploader from '@/components/SupplyDemandImageUploader';
import {
  ADMIN_CONTACT_WECHAT,
  SUPPLY_DEMAND_CATEGORIES,
  PRESET_SUPPLY_TAGS,
  PRESET_DEMAND_TAGS,
  SupplyDemandType,
} from '@/lib/supply-demand';

interface SupplyDemandPost {
  id: number;
  publisher_user_id?: number;
  publisher_alumni_id?: number | null;
  type: SupplyDemandType;
  title: string;
  category: string;
  company_name: string;
  location: string;
  budget_or_price: string;
  description: string;
  tags: string[];
  images: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLOSED';
  reject_reason?: string | null;
  view_count: number;
  created_at: string;
  updated_at: string;
  publisher_display_name: string;
  publisher_college?: string;
  publisher_enrollment_year?: string;
  is_owner?: boolean;
  is_contact_public?: boolean;
  contact_via_admin: boolean;
  admin_wechat?: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_wechat: string | null;
  contact_email: string | null;
}

const STATUS_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  PENDING: { label: '⏳ 待管理员审核', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  APPROVED: { label: '✅ 已审核发布', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  REJECTED: { label: '❌ 审核未通过', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  CLOSED: { label: '📁 已下架', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
};

export default function SupplyDemandDetailPage() {
  const router = useRouter();
  const params = useParams();
  const postId = Number(params?.id);

  const [user, setUser] = useState<any>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [post, setPost] = useState<SupplyDemandPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [showAdminContactModal, setShowAdminContactModal] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Admin inline controls
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [adminContactInput, setAdminContactInput] = useState(ADMIN_CONTACT_WECHAT);
  const [savingAdminContact, setSavingAdminContact] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Edit modal (for Admin or Owner)
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    type: 'SUPPLY' as SupplyDemandType,
    title: '',
    category: SUPPLY_DEMAND_CATEGORIES[0] as string,
    company_name: '',
    location: '苏州',
    budget_or_price: '',
    description: '',
    tags: [] as string[],
    images: [] as string[],
    contact_name: '',
    contact_phone: '',
    contact_wechat: '',
    contact_email: '',
    admin_contact: ADMIN_CONTACT_WECHAT,
    is_contact_public: false,
  });
  const [customTagInput, setCustomTagInput] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2600);
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const iso =
        dateStr.includes(' ') && !dateStr.includes('Z') && !dateStr.includes('+')
          ? dateStr.replace(' ', 'T') + 'Z'
          : dateStr;
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } catch {
      return dateStr.slice(0, 10);
    }
  };

  const formatYear = (y?: string) => {
    if (!y) return '';
    const m = String(y).trim().match(/^(19\d\d|20\d\d)/);
    return m ? `${m[1]}级` : y;
  };

  const copyToClipboard = (text: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(`${label}已复制`));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(`${label}已复制`);
    }
  };

  // Auth check (redirects unauthenticated visitors straight to login with return URL)
  useEffect(() => {
    fetch(`/api/auth/me?t=${Date.now()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.authenticated || !d.user) {
          router.replace(`/login?redirect=/supply-demand/${params?.id || ''}`);
          return;
        }
        setUser(d.user);
        setAuthLoaded(true);
      })
      .catch(() => {
        router.replace(`/login?redirect=/supply-demand/${params?.id || ''}`);
      });
  }, [router, params?.id]);

  const fetchDetail = useCallback(async () => {
    if (!authLoaded || !user || !postId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/supply-demand/${postId}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace(`/login?redirect=/supply-demand/${postId}`);
        return;
      }
      const json = await res.json();
      if (res.ok && json.data) {
        setPost(json.data);
        setAdminContactInput(json.data.admin_wechat || ADMIN_CONTACT_WECHAT);
        const typeStr = json.data.type === 'SUPPLY' ? '供应' : '需求';
        document.title = `【${typeStr}】${json.data.title} | 连理供需汇`;
      } else {
        setErrorMsg(json.error || '该供需信息不存在或已下架');
      }
    } catch {
      setErrorMsg('网络异常，无法加载详情');
    } finally {
      setLoading(false);
    }
  }, [authLoaded, user, postId, router]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const isAdmin = user?.role === 'ADMIN';
  const assignedWechat = post?.admin_wechat || ADMIN_CONTACT_WECHAT;

  const handleShare = async () => {
    if (!post) return;
    const url = `${window.location.origin}/supply-demand/${post.id}`;
    const typeLabel = post.type === 'SUPPLY' ? '供应' : '需求';
    const shareTitle = `【${typeLabel}】${post.title} | 连理供需汇`;
    const shareText = `${shareTitle}\n编号#${post.id} · ${post.category} · ${post.location || '苏州'}\n点击查看详情：${url}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: `编号#${post.id} · ${post.category}`, url });
        return;
      } catch {}
    }
    copyToClipboard(shareText, '单个资源分享链接与摘要');
  };

  const handleTogglePublic = async () => {
    if (!post || !isAdmin) return;
    setTogglingPublic(true);
    try {
      const nextPublic = !post.is_contact_public;
      const res = await fetch(`/api/supply-demand/${post.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_public', is_contact_public: nextPublic }),
      });
      const json = await res.json();
      if (res.ok) {
        const updated = Boolean(json.is_contact_public);
        setPost((prev) => (prev ? { ...prev, is_contact_public: updated, contact_via_admin: !updated } : null));
        showToast(
          updated
            ? '✅ 已开启对外展示：注册会员现可查看发布人信息与联系方式'
            : '🔒 已取消对外展示：已恢复为管理员拉群对接模式'
        );
      } else {
        alert(json.error || '操作失败');
      }
    } finally {
      setTogglingPublic(false);
    }
  };

  const handleSaveAdminContact = async () => {
    if (!post || !isAdmin) return;
    setSavingAdminContact(true);
    try {
      const nextVal = adminContactInput.trim() || ADMIN_CONTACT_WECHAT;
      const res = await fetch(`/api/supply-demand/${post.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_admin_contact', admin_contact: nextVal }),
      });
      const json = await res.json();
      if (res.ok) {
        const saved = json.admin_contact || nextVal;
        setAdminContactInput(saved);
        setPost((prev) => (prev ? { ...prev, admin_wechat: saved } : null));
        showToast(`✅ 本条对接管理员微信号已更新为：${saved}`);
      } else {
        alert(json.error || '保存失败');
      }
    } finally {
      setSavingAdminContact(false);
    }
  };

  const handleStatusAction = async (action: 'close' | 'reopen' | 'delete') => {
    if (!post) return;
    if (action === 'delete') {
      if (!confirm(`确认永久删除「${post.title}」吗？此操作不可恢复。`)) return;
      setActionLoading(true);
      try {
        const res = await fetch(`/api/supply-demand/${post.id}`, { method: 'DELETE' });
        if (res.ok) {
          router.push('/supply-demand');
        } else {
          alert('删除失败');
        }
      } finally {
        setActionLoading(false);
      }
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch(`/api/supply-demand/${post.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (res.ok) {
        showToast(action === 'close' ? '已下架该条资源' : json.message || '已重新发布');
        fetchDetail();
      } else {
        alert(json.error || '操作失败');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const openEditModal = () => {
    if (!post) return;
    setEditError('');
    setCustomTagInput('');
    setEditForm({
      type: post.type,
      title: post.title,
      category: post.category,
      company_name: post.company_name || '',
      location: post.location || '苏州',
      budget_or_price: post.budget_or_price || '',
      description: post.description || '',
      tags: Array.isArray(post.tags) ? post.tags : [],
      images: Array.isArray(post.images) ? post.images : [],
      contact_name: post.contact_name || '',
      contact_phone: post.contact_phone || '',
      contact_wechat: post.contact_wechat || '',
      contact_email: post.contact_email || '',
      admin_contact: post.admin_wechat || ADMIN_CONTACT_WECHAT,
      is_contact_public: Boolean(post.is_contact_public),
    });
    setShowEditModal(true);
  };

  const toggleEditTag = (tag: string) => {
    setEditForm((prev) => {
      if (prev.tags.includes(tag)) return { ...prev, tags: prev.tags.filter((t) => t !== tag) };
      if (prev.tags.length >= 6) return prev;
      return { ...prev, tags: [...prev.tags, tag] };
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    setEditError('');
    if (!editForm.title.trim() || !editForm.description.trim() || !editForm.contact_name.trim() || !editForm.contact_phone.trim()) {
      setEditError('请填写所有必填字段');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/supply-demand/${post.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (res.ok) {
        setShowEditModal(false);
        showToast(json.message || '保存成功');
        fetchDetail();
      } else {
        setEditError(json.error || '保存失败');
      }
    } catch {
      setEditError('网络异常，请稍后重试');
    } finally {
      setSavingEdit(false);
    }
  };

  if (!authLoaded || loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
      </div>
    );
  }

  if (errorMsg || !post) {
    return (
      <div style={{ maxWidth: '720px', margin: '60px auto', textAlign: 'center', padding: '40px 24px', background: '#fff', borderRadius: '20px', border: '1px solid #e2e8f0' }}>
        <div style={{ fontSize: '44px', marginBottom: '12px' }}>🔍</div>
        <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
          {errorMsg || '未找到该供需资源'}
        </h2>
        <Link href="/supply-demand" style={{ display: 'inline-block', marginTop: '14px', padding: '10px 22px', borderRadius: '10px', background: '#2563eb', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>
          ← 返回连理供需汇
        </Link>
      </div>
    );
  }

  const isSupply = post.type === 'SUPPLY';
  const statusInfo = STATUS_META[post.status] || STATUS_META.PENDING;

  return (
    <div className="sdd-page">
      <div className="sdd-container">
        {/* Top Action Bar */}
        <div className="sdd-topbar">
          <Link href="/supply-demand" className="sdd-back-link">
            ← 返回连理供需汇
          </Link>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="sdd-share-btn" onClick={handleShare}>
              🔗 分享此资源（微信转发）
            </button>
            {(isAdmin || post.is_owner) && (
              <button type="button" className="sdd-edit-top-btn" onClick={openEditModal}>
                ✏️ 编辑
              </button>
            )}
          </div>
        </div>

        {/* Non-approved status banner */}
        {post.status !== 'APPROVED' && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: statusInfo.bg,
              color: statusInfo.color,
              border: `1px solid ${statusInfo.border}`,
              fontSize: '13.5px',
              fontWeight: 700,
            }}
          >
            当前状态：{statusInfo.label}
            {post.reject_reason ? `（拒绝原因：${post.reject_reason}）` : ''}
          </div>
        )}

        {/* Main Detail Card */}
        <div className="sdd-card">
          <div className={`sdd-header ${isSupply ? 'supply' : 'demand'}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <span className="h-type-chip">{isSupply ? '📦 供应资源' : '🔍 需求对接'}</span>
              <span className="h-cat-chip">编号 #{post.id}</span>
              <span className="h-cat-chip">{post.category}</span>
              {post.is_contact_public && <span className="h-public-chip">👁️ 公开直联</span>}
              {post.budget_or_price && <span className="h-budget-chip">💰 {post.budget_or_price}</span>}
            </div>
            <h1 className="sdd-title">{post.title}</h1>
            <div className="sdd-submeta">
              {(isAdmin || post.is_contact_public) && post.company_name && <span>🏢 {post.company_name}</span>}
              <span>📍 {post.location || '苏州'}</span>
              <span>🎓 {isAdmin || post.is_contact_public ? post.publisher_display_name : '大工认证校友发布'}</span>
              <span>📅 {formatDate(post.created_at)}</span>
              <span>👁️ {post.view_count || 0} 次浏览</span>
            </div>
          </div>

          <div className="sdd-body">
            {/* Description */}
            <div className="sdd-block">
              <div className="sdd-block-title">
                {isSupply ? '📄 供应资源详情' : '📄 合作需求详情'}
              </div>
              <div className="sdd-desc-text">{post.description}</div>

              {post.tags && post.tags.length > 0 && (
                <div className="sdd-tags">
                  {post.tags.map((t) => (
                    <span key={t} className="sdd-tag">#{t}</span>
                  ))}
                </div>
              )}
            </div>

            {/* Images Gallery (if any) */}
            {post.images && post.images.length > 0 && (
              <div className="sdd-block">
                <div className="sdd-block-title">🖼️ 相关图片展示（点击可放大查看）</div>
                <div className="sdd-images-grid">
                  {post.images.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className="sdd-img-item"
                      onClick={() => setLightboxImage(imgUrl)}
                    >
                      <img src={imgUrl} alt={`资源图片 ${idx + 1}`} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Admin Control Panel */}
            {isAdmin && (
              <div className="admin-panel">
                <div className="admin-panel-row">
                  <div style={{ fontSize: '13.5px', color: '#1e293b', flex: 1 }}>
                    <strong>🛡️ 管理员操作台：</strong>
                    {post.is_contact_public ? (
                      <span style={{ color: '#047857', fontWeight: 700 }}>已对外展示（注册会员可直接看到联系方式）</span>
                    ) : (
                      <span style={{ color: '#b45309', fontWeight: 700 }}>隐私模式（注册会员通过指派的管理员微信拉群）</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={togglingPublic}
                      className={`adm-btn ${post.is_contact_public ? 'warn' : 'primary'}`}
                      onClick={handleTogglePublic}
                    >
                      {togglingPublic ? '处理中...' : post.is_contact_public ? '🔒 取消对外展示' : '👁️ 对外展示'}
                    </button>
                    <button type="button" className="adm-btn outline" onClick={openEditModal}>
                      ✏️ 编辑
                    </button>
                    {post.status === 'APPROVED' || post.status === 'PENDING' ? (
                      <button type="button" disabled={actionLoading} className="adm-btn warn" onClick={() => handleStatusAction('close')}>
                        下架
                      </button>
                    ) : (
                      <button type="button" disabled={actionLoading} className="adm-btn success" onClick={() => handleStatusAction('reopen')}>
                        重新发布
                      </button>
                    )}
                    <button type="button" disabled={actionLoading} className="adm-btn danger" onClick={() => handleStatusAction('delete')}>
                      删除
                    </button>
                  </div>
                </div>

                <div className="admin-assign-row">
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e3a8a' }}>
                    🤝 本条指派对接管理员微信号：
                  </span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
                    <input
                      type="text"
                      className="assign-input"
                      value={adminContactInput}
                      onChange={(e) => setAdminContactInput(e.target.value)}
                      placeholder={`默认：${ADMIN_CONTACT_WECHAT}`}
                    />
                    <button
                      type="button"
                      disabled={savingAdminContact}
                      className="assign-save-btn"
                      onClick={handleSaveAdminContact}
                    >
                      {savingAdminContact ? '保存中...' : '💾 保存对接人'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Contact Block */}
            {post.is_contact_public && post.contact_phone ? (
              <div className="contact-unlocked-box">
                <div className="sdd-block-title" style={{ color: '#047857', borderColor: '#a7f3d0' }}>
                  📞 发布校友信息与联系方式（管理员已授权对外展示）
                </div>
                <div className="contact-rows">
                  <div className="contact-row">
                    <span className="contact-label">发布校友</span>
                    <div className="contact-val-actions">
                      <span className="contact-val">
                        {post.publisher_display_name}
                        {post.publisher_college
                          ? ` (${formatYear(post.publisher_enrollment_year)} ${post.publisher_college})`
                          : ''}
                      </span>
                      {post.publisher_alumni_id && (
                        <Link href={`/alumni/${post.publisher_alumni_id}`} className="alumni-link">
                          👤 查看校友名片 →
                        </Link>
                      )}
                    </div>
                  </div>
                  {post.company_name && (
                    <div className="contact-row">
                      <span className="contact-label">所属企业</span>
                      <span className="contact-val">{post.company_name}</span>
                    </div>
                  )}
                  <div className="contact-row">
                    <span className="contact-label">联系人</span>
                    <span className="contact-val">{post.contact_name}</span>
                  </div>
                  <div className="contact-row">
                    <span className="contact-label">联系电话</span>
                    <div className="contact-val-actions">
                      <span className="contact-val">{post.contact_phone}</span>
                      <a href={`tel:${post.contact_phone}`} className="mini-btn tel">📞 拨号</a>
                      <button type="button" className="mini-btn copy" onClick={() => copyToClipboard(post.contact_phone!, '手机号')}>📋 复制</button>
                    </div>
                  </div>
                  {post.contact_wechat && (
                    <div className="contact-row">
                      <span className="contact-label">微信号</span>
                      <div className="contact-val-actions">
                        <span className="contact-val">{post.contact_wechat}</span>
                        <button type="button" className="mini-btn copy" onClick={() => copyToClipboard(post.contact_wechat!, '微信号')}>📋 复制微信</button>
                      </div>
                    </div>
                  )}
                  {post.contact_email && (
                    <div className="contact-row">
                      <span className="contact-label">电子邮箱</span>
                      <span className="contact-val">{post.contact_email}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                {!isAdmin && (
                  <div className="bridge-box">
                    <div className="bridge-badge">🤝 校友会官方撮合 · 隐私保护对接</div>
                    <h3 className="bridge-title">对此条{isSupply ? '供应资源' : '合作需求'}有合作意向？</h3>
                    <p className="bridge-desc">
                      为保护发布校友个人隐私并提升合作效率，发布方联系方式由校友会管理员统一保管。点击下方按钮获取本条资源的专属对接管理员微信号，添加后管理员将为您<strong>拉群精准对接</strong>！
                    </p>
                    <button type="button" className="bridge-btn" onClick={() => setShowAdminContactModal(true)}>
                      📞 查看联系方式（联系管理员拉群对接）
                    </button>
                  </div>
                )}

                {(isAdmin || post.is_owner) && post.contact_phone && (
                  <div className="private-box">
                    <div className="sdd-block-title" style={{ color: '#92400e', borderColor: '#fde68a' }}>
                      {isAdmin ? '🔐 管理员专属视角：发布人实名与联系方式（当前未对外展示）' : '📝 我预留的联系方式（仅管理员与本人可见）'}
                    </div>
                    <div className="contact-rows">
                      <div className="contact-row">
                        <span className="contact-label" style={{ color: '#92400e' }}>发布校友</span>
                        <div className="contact-val-actions">
                          <span className="contact-val">
                            {post.publisher_display_name}
                            {post.publisher_college
                              ? ` (${formatYear(post.publisher_enrollment_year)} ${post.publisher_college})`
                              : ''}
                          </span>
                          {isAdmin && post.publisher_alumni_id && (
                            <Link href={`/alumni/${post.publisher_alumni_id}`} className="alumni-link">
                              查看名片 →
                            </Link>
                          )}
                        </div>
                      </div>
                      {post.company_name && (
                        <div className="contact-row">
                          <span className="contact-label" style={{ color: '#92400e' }}>所属企业</span>
                          <span className="contact-val">{post.company_name}</span>
                        </div>
                      )}
                      <div className="contact-row">
                        <span className="contact-label" style={{ color: '#92400e' }}>联系人</span>
                        <span className="contact-val">{post.contact_name}</span>
                      </div>
                      <div className="contact-row">
                        <span className="contact-label" style={{ color: '#92400e' }}>联系电话</span>
                        <div className="contact-val-actions">
                          <span className="contact-val">{post.contact_phone}</span>
                          <a href={`tel:${post.contact_phone}`} className="mini-btn tel">📞 拨号</a>
                          <button type="button" className="mini-btn warn-copy" onClick={() => copyToClipboard(post.contact_phone!, '手机号')}>📋 复制</button>
                        </div>
                      </div>
                      {post.contact_wechat && (
                        <div className="contact-row">
                          <span className="contact-label" style={{ color: '#92400e' }}>微信号</span>
                          <div className="contact-val-actions">
                            <span className="contact-val">{post.contact_wechat}</span>
                            <button type="button" className="mini-btn warn-copy" onClick={() => copyToClipboard(post.contact_wechat!, '微信号')}>📋 复制微信</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Owner quick actions (non-admin) */}
            {!isAdmin && post.is_owner && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
                <button type="button" className="adm-btn outline" onClick={openEditModal}>✏️ 编辑修改</button>
                {post.status === 'APPROVED' || post.status === 'PENDING' ? (
                  <button type="button" disabled={actionLoading} className="adm-btn warn" onClick={() => handleStatusAction('close')}>下架</button>
                ) : post.status === 'CLOSED' ? (
                  <button type="button" disabled={actionLoading} className="adm-btn success" onClick={() => handleStatusAction('reopen')}>重新上架</button>
                ) : null}
                <button type="button" disabled={actionLoading} className="adm-btn danger" onClick={() => handleStatusAction('delete')}>删除</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Admin WeChat Contact Modal */}
      {showAdminContactModal && (
        <div className="modal-overlay" onClick={() => setShowAdminContactModal(false)}>
          <div className="modal-card small" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head wechat">
              <button className="modal-close" onClick={() => setShowAdminContactModal(false)}>✕</button>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#fde68a', marginBottom: '4px' }}>
                大连理工大学苏州校友会 · 官方撮合服务
              </div>
              <h2 style={{ fontSize: '20px', fontWeight: 900, margin: 0 }}>🤝 联系管理员拉群对接</h2>
            </div>
            <div className="modal-body">
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px 14px', fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                <span style={{ color: '#64748b', fontSize: '12px', display: 'block', marginBottom: '4px' }}>意向对接资源</span>
                【{isSupply ? '供应' : '需求'} #{post.id}】{post.title}
              </div>

              <div className="wechat-box">
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#065f46', marginBottom: '6px' }}>💬 本条资源专属对接管理员微信号</div>
                <div className="wechat-num">{assignedWechat}</div>
                <div style={{ fontSize: '13px', color: '#047857', fontWeight: 600, marginBottom: '14px' }}>添加好友后，管理员将为您拉群对接双方！</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button type="button" className="wechat-copy-primary" onClick={() => copyToClipboard(assignedWechat, '管理员微信号')}>
                    📋 一键复制管理员微信号
                  </button>
                  <button
                    type="button"
                    className="wechat-copy-secondary"
                    onClick={() => {
                      const msg = `您好管理员，我对连理供需汇【编号#${post.id} ${isSupply ? '供应' : '需求'}：${post.title}】有对接意向，麻烦拉群对接！`;
                      copyToClipboard(msg, '对接备注消息');
                    }}
                  >
                    💬 复制对接备注（含编号 #{post.id}）
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <div className="modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="modal-card edit" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head edit-head">
              <button className="modal-close" onClick={() => setShowEditModal(false)}>✕</button>
              <h2 style={{ fontSize: '19px', fontWeight: 900, margin: 0 }}>✏️ 编辑供需信息（编号 #{post.id}）</h2>
            </div>
            <form className="modal-body" onSubmit={handleSaveEdit}>
              <div className="fg">
                <label className="fl">信息类型 *</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button type="button" className={`t-btn ${editForm.type === 'SUPPLY' ? 'act-s' : ''}`} onClick={() => setEditForm((p) => ({ ...p, type: 'SUPPLY' }))}>📦 供应</button>
                  <button type="button" className={`t-btn ${editForm.type === 'DEMAND' ? 'act-d' : ''}`} onClick={() => setEditForm((p) => ({ ...p, type: 'DEMAND' }))}>🔍 需求</button>
                </div>
              </div>
              <div className="fg">
                <label className="fl">标题 *</label>
                <input className="fi" value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} required />
              </div>
              <div className="row2">
                <div className="fg">
                  <label className="fl">行业分类 *</label>
                  <select className="fi" value={editForm.category} onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}>
                    {SUPPLY_DEMAND_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="fg">
                  <label className="fl">报价 / 预算</label>
                  <input className="fi" value={editForm.budget_or_price} onChange={(e) => setEditForm((p) => ({ ...p, budget_or_price: e.target.value }))} />
                </div>
              </div>
              <div className="row2">
                <div className="fg">
                  <label className="fl">所属企业</label>
                  <input className="fi" value={editForm.company_name} onChange={(e) => setEditForm((p) => ({ ...p, company_name: e.target.value }))} />
                </div>
                <div className="fg">
                  <label className="fl">所在地区</label>
                  <input className="fi" value={editForm.location} onChange={(e) => setEditForm((p) => ({ ...p, location: e.target.value }))} />
                </div>
              </div>
              <div className="fg">
                <label className="fl">详细说明 *</label>
                <textarea className="fi" rows={5} value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} required />
              </div>
              <div className="fg">
                <label className="fl">配图（最多 3 张，上传时自动压缩至 500KB 以内）</label>
                <SupplyDemandImageUploader
                  images={editForm.images}
                  onChange={(imgs) => setEditForm((p) => ({ ...p, images: imgs }))}
                />
              </div>
              <div className="fg">
                <label className="fl">标签</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {(editForm.type === 'SUPPLY' ? PRESET_SUPPLY_TAGS : PRESET_DEMAND_TAGS).map((t) => (
                    <button type="button" key={t} onClick={() => toggleEditTag(t)} style={{ padding: '4px 10px', borderRadius: '9999px', border: '1px solid #cbd5e1', background: editForm.tags.includes(t) ? '#2563eb' : '#fff', color: editForm.tags.includes(t) ? '#fff' : '#475569', fontSize: '12px', cursor: 'pointer' }}>
                      {editForm.tags.includes(t) ? '✓ ' : '+ '}{t}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input className="fi" placeholder="自定义标签..." value={customTagInput} onChange={(e) => setCustomTagInput(e.target.value)} />
                  <button type="button" onClick={() => { const t = customTagInput.trim(); if (t && !editForm.tags.includes(t) && editForm.tags.length < 6) { setEditForm((p) => ({ ...p, tags: [...p.tags, t] })); setCustomTagInput(''); } }} style={{ padding: '0 14px', borderRadius: '9px', border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>添加</button>
                </div>
              </div>
              <div className="row2">
                <div className="fg">
                  <label className="fl">联系人 *</label>
                  <input className="fi" value={editForm.contact_name} onChange={(e) => setEditForm((p) => ({ ...p, contact_name: e.target.value }))} required />
                </div>
                <div className="fg">
                  <label className="fl">联系电话 *</label>
                  <input className="fi" value={editForm.contact_phone} onChange={(e) => setEditForm((p) => ({ ...p, contact_phone: e.target.value }))} required />
                </div>
              </div>
              <div className="row2">
                <div className="fg">
                  <label className="fl">微信号</label>
                  <input className="fi" value={editForm.contact_wechat} onChange={(e) => setEditForm((p) => ({ ...p, contact_wechat: e.target.value }))} />
                </div>
                <div className="fg">
                  <label className="fl">电子邮箱</label>
                  <input className="fi" value={editForm.contact_email} onChange={(e) => setEditForm((p) => ({ ...p, contact_email: e.target.value }))} />
                </div>
              </div>
              {isAdmin && (
                <div className="row2">
                  <div className="fg">
                    <label className="fl">指派对接管理员微信号</label>
                    <input className="fi" value={editForm.admin_contact} onChange={(e) => setEditForm((p) => ({ ...p, admin_contact: e.target.value }))} />
                  </div>
                  <div className="fg">
                    <label className="fl">对外展示联系方式</label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 0', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer' }}>
                      <input type="checkbox" checked={editForm.is_contact_public} onChange={(e) => setEditForm((p) => ({ ...p, is_contact_public: e.target.checked }))} />
                      允许注册会员直接查看
                    </label>
                  </div>
                </div>
              )}
              {editError && <div style={{ color: '#dc2626', fontSize: '13px', fontWeight: 700 }}>{editError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" className="adm-btn outline" onClick={() => setShowEditModal(false)}>取消</button>
                <button type="submit" disabled={savingEdit} className="adm-btn primary">
                  {savingEdit ? '保存中...' : isAdmin ? '保存修改' : '保存并重新提交审核'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxImage && (
        <div className="lightbox-overlay" onClick={() => setLightboxImage(null)}>
          <button className="lightbox-close" onClick={() => setLightboxImage(null)}>✕</button>
          <img src={lightboxImage} alt="查看大图" className="lightbox-img" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {toastMsg && <div className="sdd-toast">{toastMsg}</div>}

      <style jsx>{`
        .sdd-page { min-height: 100vh; padding: 8px 0 48px; }
        .sdd-container { max-width: 860px; margin: 0 auto; }
        .sdd-topbar {
          display: flex; justify-content: space-between; align-items: center;
          gap: 12px; flex-wrap: wrap; margin-bottom: 18px;
        }
        .sdd-topbar :global(.sdd-back-link) {
          display: inline-flex; align-items: center; gap: 6px;
          color: #475569; font-size: 14px; font-weight: 700; text-decoration: none;
          padding: 8px 14px; border-radius: 10px; background: #fff; border: 1px solid #e2e8f0;
        }
        .sdd-share-btn {
          padding: 9px 18px; border-radius: 10px; border: none;
          background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff;
          font-size: 13.5px; font-weight: 700; cursor: pointer;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
        }
        .sdd-edit-top-btn {
          padding: 9px 16px; border-radius: 10px; border: 1px solid #cbd5e1;
          background: #fff; color: #1e293b; font-size: 13.5px; font-weight: 700; cursor: pointer;
        }
        .sdd-card {
          background: #ffffff; border-radius: 22px; overflow: hidden;
          border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
        }
        .sdd-header { padding: 28px 30px 24px; color: #ffffff; }
        .sdd-header.supply { background: linear-gradient(135deg, #064e3b 0%, #059669 100%); }
        .sdd-header.demand { background: linear-gradient(135deg, #78350f 0%, #d97706 100%); }
        .h-type-chip { background: rgba(255,255,255,0.22); padding: 4px 11px; border-radius: 9999px; font-size: 12px; font-weight: 800; }
        .h-cat-chip { background: rgba(0,0,0,0.22); padding: 4px 10px; border-radius: 8px; font-size: 12px; font-weight: 600; }
        .h-public-chip { background: #d1fae5; color: #065f46; padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 800; }
        .h-budget-chip { background: #fef08a; color: #854d0e; padding: 4px 10px; border-radius: 8px; font-size: 12px; font-weight: 800; }
        .sdd-title { font-size: 24px; font-weight: 900; line-height: 1.4; margin: 0 0 12px; }
        .sdd-submeta { display: flex; flex-wrap: wrap; gap: 16px; font-size: 13px; color: rgba(255,255,255,0.9); }
        .sdd-body { padding: 26px 28px 32px; background: #f8fafc; display: flex; flex-direction: column; gap: 18px; }
        .sdd-block { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 18px 20px; }
        .sdd-block-title { font-size: 14px; font-weight: 800; color: #1e3a8a; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px dashed #e2e8f0; }
        .sdd-desc-text { font-size: 15px; color: #334155; line-height: 1.85; white-space: pre-wrap; word-break: break-word; }
        .sdd-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
        .sdd-tag { font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 7px; background: #eff6ff; color: #1d4ed8; }

        /* Images Gallery */
        .sdd-images-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
        .sdd-img-item {
          aspect-ratio: 4 / 3; border-radius: 12px; overflow: hidden; cursor: zoom-in;
          border: 1px solid #e2e8f0; background: #f1f5f9; transition: transform 0.2s;
        }
        .sdd-img-item:hover { transform: scale(1.02); }
        .sdd-img-item img { width: 100%; height: 100%; object-fit: cover; display: block; }

        /* Admin Panel */
        .admin-panel {
          background: #fff; border: 1.5px solid #bfdbfe; border-radius: 16px; padding: 16px 18px;
          display: flex; flex-direction: column; gap: 12px;
        }
        .admin-panel-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
        .admin-assign-row {
          padding-top: 12px; border-top: 1px dashed #e2e8f0;
          display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        }
        .assign-input {
          flex: 1; min-width: 180px; padding: 8px 12px; border: 1px solid #cbd5e1;
          border-radius: 9px; font-size: 13.5px; font-weight: 700; color: #0f172a; background: #f8fafc;
        }
        .assign-save-btn {
          padding: 8px 16px; border-radius: 9px; border: none;
          background: #0f172a; color: #fde68a; font-size: 13px; font-weight: 700; cursor: pointer;
        }
        .adm-btn { padding: 8px 15px; border-radius: 9px; font-size: 13px; font-weight: 700; cursor: pointer; border: none; }
        .adm-btn.primary { background: #2563eb; color: #fff; }
        .adm-btn.success { background: #10b981; color: #fff; }
        .adm-btn.warn { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }
        .adm-btn.danger { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
        .adm-btn.outline { background: #fff; color: #334155; border: 1px solid #cbd5e1; }

        /* Contact Boxes */
        .bridge-box {
          background: linear-gradient(135deg, #ecfdf5 0%, #eff6ff 100%);
          border: 1.5px solid #6ee7b7; border-radius: 16px; padding: 24px 20px; text-align: center;
        }
        .bridge-badge { display: inline-block; background: #065f46; color: #d1fae5; font-size: 12px; font-weight: 800; padding: 4px 12px; border-radius: 9999px; margin-bottom: 10px; }
        .bridge-title { font-size: 18px; font-weight: 800; color: #0f172a; margin: 0 0 8px; }
        .bridge-desc { font-size: 13.5px; color: #475569; line-height: 1.7; margin: 0 auto 18px; max-width: 540px; }
        .bridge-btn {
          padding: 13px 28px; border-radius: 12px; border: none;
          background: linear-gradient(135deg, #059669 0%, #047857 100%);
          color: #fff; font-size: 15px; font-weight: 800; cursor: pointer;
          box-shadow: 0 6px 18px rgba(5, 150, 105, 0.3);
        }
        .contact-unlocked-box { background: #ecfdf5; border: 1.5px solid #6ee7b7; border-radius: 16px; padding: 18px 20px; }
        .private-box { background: #fffbeb; border: 1.5px solid #fde68a; border-radius: 16px; padding: 18px 20px; }
        .contact-rows { display: flex; flex-direction: column; gap: 10px; }
        .contact-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 14px; }
        .contact-label { color: #065f46; font-weight: 600; font-size: 13px; }
        .contact-val-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .contact-val { font-weight: 800; color: #0f172a; }
        .contact-val-actions :global(.alumni-link) {
          font-size: 12.5px; font-weight: 700; color: #2563eb; background: #fff;
          border: 1px solid #bfdbfe; padding: 3px 10px; border-radius: 7px; text-decoration: none;
        }
        .mini-btn { padding: 4px 10px; border-radius: 7px; font-size: 12px; font-weight: 700; cursor: pointer; text-decoration: none; border: none; }
        .mini-btn.tel { background: #10b981; color: #fff; }
        .mini-btn.copy { background: #fff; color: #047857; border: 1px solid #6ee7b7; }
        .mini-btn.warn-copy { background: #fff; color: #92400e; border: 1px solid #fcd34d; }

        /* Modals */
        .modal-overlay {
          position: fixed; inset: 0; background: rgba(15, 23, 42, 0.72);
          backdrop-filter: blur(8px); z-index: 9999; display: flex;
          align-items: center; justify-content: center; padding: 16px;
        }
        .modal-card { background: #fff; width: 100%; border-radius: 22px; overflow: hidden; max-height: 90vh; display: flex; flex-direction: column; box-shadow: 0 25px 60px rgba(0,0,0,0.35); }
        .modal-card.small { max-width: 470px; }
        .modal-card.edit { max-width: 660px; }
        .modal-head { padding: 22px 24px 18px; color: #fff; position: relative; }
        .modal-head.wechat { background: linear-gradient(135deg, #0b1a30 0%, #163664 60%, #047857 100%); }
        .modal-head.edit-head { background: linear-gradient(135deg, #0b1a30 0%, #1d4ed8 100%); }
        .modal-close {
          position: absolute; top: 14px; right: 14px; width: 32px; height: 32px;
          border-radius: 50%; border: none; background: rgba(255,255,255,0.2);
          color: #fff; font-size: 15px; cursor: pointer;
        }
        .modal-body { padding: 20px 22px 24px; overflow-y: auto; background: #f8fafc; display: flex; flex-direction: column; gap: 14px; }
        .wechat-box { background: #ecfdf5; border: 2px solid #34d399; border-radius: 16px; padding: 20px 18px; text-align: center; }
        .wechat-num { font-size: 28px; font-weight: 900; color: #047857; letter-spacing: 1.5px; font-family: monospace; user-select: all; margin-bottom: 6px; }
        .wechat-copy-primary { width: 100%; padding: 12px; border-radius: 11px; border: none; background: linear-gradient(135deg, #07c160, #059669); color: #fff; font-size: 14.5px; font-weight: 800; cursor: pointer; }
        .wechat-copy-secondary { width: 100%; padding: 10px; border-radius: 11px; border: 1.5px solid #6ee7b7; background: #fff; color: #047857; font-size: 13px; font-weight: 700; cursor: pointer; }

        .fg { margin-bottom: 10px; }
        .fl { display: block; font-size: 13px; font-weight: 700; color: #1e293b; margin-bottom: 5px; }
        .fi { width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 9px; font-size: 13.5px; color: #0f172a; background: #fff; font-family: inherit; }
        .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .t-btn { padding: 10px; border-radius: 10px; border: 2px solid #e2e8f0; background: #fff; font-weight: 700; cursor: pointer; }
        .t-btn.act-s { border-color: #10b981; background: #ecfdf5; color: #047857; }
        .t-btn.act-d { border-color: #f59e0b; background: #fffbeb; color: #b45309; }

        /* Lightbox */
        .lightbox-overlay {
          position: fixed; inset: 0; background: rgba(0,0,0,0.88); z-index: 10050;
          display: flex; align-items: center; justify-content: center; padding: 20px;
        }
        .lightbox-close {
          position: fixed; top: 18px; right: 18px; width: 40px; height: 40px;
          border-radius: 50%; border: none; background: rgba(255,255,255,0.2);
          color: #fff; font-size: 18px; cursor: pointer;
        }
        .lightbox-img { max-width: 95vw; max-height: 90vh; border-radius: 10px; object-fit: contain; }

        .sdd-toast {
          position: fixed; bottom: 32px; left: 50%; transform: translateX(-50%);
          background: rgba(15, 23, 42, 0.92); color: #fff; padding: 11px 24px;
          border-radius: 9999px; font-size: 13.5px; font-weight: 600; z-index: 100000;
        }

        @media (max-width: 680px) {
          .sdd-header { padding: 22px 18px 18px; }
          .sdd-title { font-size: 20px; }
          .sdd-body { padding: 18px 16px 24px; }
          .row2 { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
