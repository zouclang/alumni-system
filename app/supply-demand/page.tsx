'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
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
  images?: string[];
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

const EMPTY_FORM = {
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
};

export default function SupplyDemandPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [alumniProfile, setAlumniProfile] = useState<any>(null);

  const [activeTab, setActiveTab] = useState<'SUPPLY' | 'DEMAND' | 'MY'>('SUPPLY');
  const [posts, setPosts] = useState<SupplyDemandPost[]>([]);
  const [myPosts, setMyPosts] = useState<SupplyDemandPost[]>([]);
  const [supplyCount, setSupplyCount] = useState(0);
  const [demandCount, setDemandCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [myLoading, setMyLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');

  // Modals
  const [selectedPost, setSelectedPost] = useState<SupplyDemandPost | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [adminContactPost, setAdminContactPost] = useState<SupplyDemandPost | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [adminContactInput, setAdminContactInput] = useState(ADMIN_CONTACT_WECHAT);
  const [savingAdminContact, setSavingAdminContact] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [customTagInput, setCustomTagInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const pageSize = 12;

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

  // Require registered member authentication
  useEffect(() => {
    document.title = '连理供需汇 - 大工苏州校友供需资源对接平台';
    fetch(`/api/auth/me?t=${Date.now()}`)
      .then((res) => res.json())
      .then(async (data) => {
        if (!data.authenticated || !data.user) {
          router.replace('/login?redirect=/supply-demand');
          return;
        }
        setUser(data.user);
        setAuthLoaded(true);
        if (data.user.alumniId) {
          try {
            const aRes = await fetch(`/api/alumni/${data.user.alumniId}`);
            if (aRes.ok) {
              const aData = await aRes.json();
              setAlumniProfile(aData);
            }
          } catch {}
        }
      })
      .catch(() => {
        router.replace('/login?redirect=/supply-demand');
      });
  }, [router]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Fetch Supply / Demand posts
  const fetchPosts = useCallback(
    async (signal?: AbortSignal) => {
      if (!authLoaded || !user || activeTab === 'MY') return;
      setLoading(true);
      try {
        const params = new URLSearchParams({
          type: activeTab,
          page: String(page),
          pageSize: String(pageSize),
          ...(category && { category }),
          ...(debouncedSearch && { search: debouncedSearch }),
        });
        const res = await fetch(`/api/supply-demand?${params}`, { signal, cache: 'no-store' });
        if (res.status === 401) {
          router.replace('/login?redirect=/supply-demand');
          return;
        }
        const json = await res.json();
        if (res.ok) {
          setPosts(json.data || []);
          setTotal(json.total || 0);
          setSupplyCount(json.supplyCount ?? 0);
          setDemandCount(json.demandCount ?? 0);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [authLoaded, user, activeTab, page, category, debouncedSearch, router]
  );

  useEffect(() => {
    if (!authLoaded || !user || activeTab === 'MY') return;
    const ctrl = new AbortController();
    fetchPosts(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchPosts, authLoaded, user, activeTab]);

  // Fetch member's own posts
  const fetchMyPosts = useCallback(async () => {
    if (!user) return;
    setMyLoading(true);
    try {
      const res = await fetch(`/api/supply-demand/my?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setMyPosts(json.data || []);
      }
    } finally {
      setMyLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      fetchMyPosts();
    }
  }, [user, fetchMyPosts]);

  // Navigate to dedicated shareable single-resource page
  const handleOpenDetail = (post: SupplyDemandPost) => {
    router.push(`/supply-demand/${post.id}`);
  };

  // Quick share single resource link from card
  const handleSharePost = async (post: SupplyDemandPost, e: React.MouseEvent) => {
    e.stopPropagation();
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
    copyToClipboard(shareText, '单个资源分享链接');
  };

  // Admin save assigned coordinator WeChat for a specific post
  const handleSaveAdminContact = async (postId: number) => {
    if (!isAdmin) return;
    setSavingAdminContact(true);
    try {
      const nextVal = adminContactInput.trim() || ADMIN_CONTACT_WECHAT;
      const res = await fetch(`/api/supply-demand/${postId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_admin_contact', admin_contact: nextVal }),
      });
      const json = await res.json();
      if (res.ok) {
        const saved = json.admin_contact || nextVal;
        setAdminContactInput(saved);
        setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, admin_wechat: saved } : p)));
        setSelectedPost((prev) => (prev && prev.id === postId ? { ...prev, admin_wechat: saved } : prev));
        showToast(`✅ 已将本条对接管理员联系方式更新为：${saved}`);
      } else {
        alert(json.error || '保存失败');
      }
    } catch {
      alert('网络异常，请重试');
    } finally {
      setSavingAdminContact(false);
    }
  };

  // Open Admin Contact WeChat Modal (or open detail directly if admin opened public contact)
  const handleCardContactClick = (post: SupplyDemandPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (post.is_contact_public || isAdmin) {
      handleOpenDetail(post);
      return;
    }
    setAdminContactPost(post);
  };

  // Admin one-click toggle "对外展示"
  const handleTogglePublic = async (post: SupplyDemandPost, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!isAdmin) return;
    setTogglingId(post.id);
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
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, is_contact_public: updated, contact_via_admin: !updated } : p))
        );
        if (selectedPost?.id === post.id) {
          setSelectedPost((prev) =>
            prev ? { ...prev, is_contact_public: updated, contact_via_admin: !updated } : null
          );
        }
        showToast(
          updated
            ? '✅ 已开启对外展示：注册会员现可查看该条信息的详细资料与联系方式'
            : '🔒 已关闭对外展示：已恢复为管理员拉群对接模式'
        );
      } else {
        alert(json.error || '操作失败');
      }
    } catch {
      alert('网络异常，请重试');
    } finally {
      setTogglingId(null);
    }
  };

  // Open publish modal (new)
  const handleOpenPublish = (defaultType?: SupplyDemandType) => {
    if (!user) return;
    setEditingPostId(null);
    setFormError('');
    setCustomTagInput('');
    setForm({
      ...EMPTY_FORM,
      type: defaultType || (activeTab === 'DEMAND' ? 'DEMAND' : 'SUPPLY'),
      company_name: alumniProfile?.company || '',
      location: alumniProfile?.region || '苏州',
      contact_name: alumniProfile?.name || user?.realName || user?.real_name || '',
      contact_phone: alumniProfile?.phone || '',
      contact_wechat: alumniProfile?.wechat_id || '',
    });
    setShowPublishModal(true);
  };

  // Open edit modal (from My Posts)
  const handleOpenEdit = (post: SupplyDemandPost) => {
    setEditingPostId(post.id);
    setFormError('');
    setCustomTagInput('');
    setForm({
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
    });
    setShowPublishModal(true);
  };

  const toggleTag = (tag: string) => {
    setForm((prev) => {
      if (prev.tags.includes(tag)) {
        return { ...prev, tags: prev.tags.filter((t) => t !== tag) };
      }
      if (prev.tags.length >= 6) {
        showToast('最多选择 6 个标签');
        return prev;
      }
      return { ...prev, tags: [...prev.tags, tag] };
    });
  };

  const addCustomTag = () => {
    const t = customTagInput.trim();
    if (!t) return;
    if (form.tags.length >= 6) {
      showToast('最多添加 6 个标签');
      return;
    }
    if (!form.tags.includes(t)) {
      setForm((prev) => ({ ...prev, tags: [...prev.tags, t] }));
    }
    setCustomTagInput('');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.title.trim() || form.title.trim().length < 2) {
      setFormError('请填写 2-80 字的清晰标题');
      return;
    }
    if (!form.description.trim() || form.description.trim().length < 10) {
      setFormError('请填写至少 10 字的详细供需说明，方便校友精准对接');
      return;
    }
    if (!form.contact_name.trim() || !form.contact_phone.trim()) {
      setFormError('请填写联系人和联系电话（仅管理员对接使用，对外保密）');
      return;
    }

    setSubmitting(true);
    try {
      const url = editingPostId ? `/api/supply-demand/${editingPostId}` : '/api/supply-demand';
      const method = editingPostId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setShowPublishModal(false);
        showToast(json.message || '提交成功，等待管理员审核');
        await fetchMyPosts();
        if (json.status === 'APPROVED') {
          setActiveTab(form.type);
          fetchPosts();
        } else {
          setActiveTab('MY');
        }
        window.dispatchEvent(new Event('pendingCountUpdate'));
      } else {
        setFormError(json.error || '提交失败，请重试');
      }
    } catch {
      setFormError('网络异常，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMyPostAction = async (post: SupplyDemandPost, action: 'close' | 'reopen' | 'delete') => {
    if (action === 'delete') {
      if (!confirm(`确认永久删除「${post.title}」吗？`)) return;
      const res = await fetch(`/api/supply-demand/${post.id}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('已删除');
        fetchMyPosts();
        fetchPosts();
      } else {
        alert('删除失败');
      }
      return;
    }

    const res = await fetch(`/api/supply-demand/${post.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (res.ok) {
      showToast(action === 'close' ? '已下架该条信息' : json.message || '操作成功');
      fetchMyPosts();
      fetchPosts();
    } else {
      alert(json.error || '操作失败');
    }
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

  const isAdmin = user?.role === 'ADMIN';
  const totalPages = Math.ceil(total / pageSize);
  const myPendingOrRejectedCount = myPosts.filter((p) => p.status === 'PENDING' || p.status === 'REJECTED').length;

  if (!authLoaded) {
    return (
      <div className="loading-container">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <div className="sd-page">
      <div className="sd-container">
        {/* Hero Banner */}
        <div className="sd-hero">
          <div className="sd-hero-left">
            <div className="sd-hero-badge">大连理工大学苏州校友会 · 官方撮合对接平台</div>
            <h1 className="sd-hero-title">🔗 连理供需汇</h1>
            <p className="sd-hero-sub">
              注册校友专属供需资源对接板块 · 严审发布 · 全程隐私保护 · 管理员专属拉群精准撮合
            </p>
            <div className="sd-hero-stats">
              <span className="hero-stat-pill">📦 供应资源 <strong>{supplyCount}</strong></span>
              <span className="hero-stat-pill">🔍 需求对接 <strong>{demandCount}</strong></span>
              <span className="hero-stat-pill">🤝 管理员统一拉群对接</span>
            </div>
          </div>

          <div className="sd-hero-actions">
            <button className="hero-btn-primary" onClick={() => handleOpenPublish()}>
              ➕ 发布供需信息
            </button>
            <button
              className={`hero-btn-secondary ${activeTab === 'MY' ? 'active' : ''}`}
              onClick={() => setActiveTab('MY')}
            >
              📋 我的发布 ({myPosts.length})
            </button>
          </div>
        </div>

        {/* Official Matchmaking Explanation Banner */}
        <div className="match-rule-banner">
          <span className="match-rule-icon">🛡️</span>
          <div className="match-rule-text">
            <strong>校友隐私保护与官方撮合机制：</strong>
            <span>
              为保护发布方个人隐私、保障供需真实高效，所有供需发布默认隐藏发布人个人与联系方式。如您对某条资源有合作意向，点击
              <strong>「查看联系方式」</strong>
              获取本条资源的专属对接管理员微信号（默认 <strong>{ADMIN_CONTACT_WECHAT}</strong>），由管理员核实后为您<strong>拉群精准对接</strong>！
            </span>
          </div>
        </div>

        {/* Primary Separate Display Tabs: 供应 vs 需求 vs 我的发布 */}
        <div className="sd-tabs-bar">
          <button
            className={`sd-tab-card supply ${activeTab === 'SUPPLY' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('SUPPLY');
              setPage(1);
            }}
          >
            <div className="sd-tab-top">
              <span className="sd-tab-title">📦 供应资源</span>
              <span className="sd-tab-count">{supplyCount}</span>
            </div>
            <div className="sd-tab-desc">校友企业可提供的产品、技术、方案与优势资源</div>
          </button>

          <button
            className={`sd-tab-card demand ${activeTab === 'DEMAND' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('DEMAND');
              setPage(1);
            }}
          >
            <div className="sd-tab-top">
              <span className="sd-tab-title">🔍 需求对接</span>
              <span className="sd-tab-count">{demandCount}</span>
            </div>
            <div className="sd-tab-desc">校友企业正在寻找的采购、合作、渠道与支持</div>
          </button>

          <button
            className={`sd-tab-card my ${activeTab === 'MY' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('MY');
              fetchMyPosts();
            }}
          >
            <div className="sd-tab-top">
              <span className="sd-tab-title">📋 我的发布</span>
              <span className="sd-tab-count">
                {myPosts.length}
                {myPendingOrRejectedCount > 0 ? ` · ${myPendingOrRejectedCount}待处理` : ''}
              </span>
            </div>
            <div className="sd-tab-desc">查看审核进度、编辑修改或管理已发布供需</div>
          </button>
        </div>

        {/* Filter Bar (for SUPPLY / DEMAND views) */}
        {activeTab !== 'MY' && (
          <div className="sd-filter-bar">
            <div className="sd-search-wrap">
              <span className="sd-search-icon">🔎</span>
              <input
                type="text"
                className="sd-search-input"
                placeholder={
                  activeTab === 'SUPPLY'
                    ? '搜索供应资源标题、产品、服务或关键词...'
                    : '搜索合作需求标题、采购内容或关键词...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setDebouncedSearch(search.trim());
                    setPage(1);
                  }
                }}
              />
            </div>

            <select
              className="sd-category-select"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">全部行业分类</option>
              {SUPPLY_DEMAND_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {(search || category) && (
              <button
                className="sd-clear-btn"
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                  setCategory('');
                  setPage(1);
                }}
              >
                ✕ 重置
              </button>
            )}
          </div>
        )}

        {/* Content Area: Supply or Demand Grid */}
        {activeTab !== 'MY' ? (
          <>
            {loading ? (
              <div className="sd-state-box">
                <div className="spinner" />
                <p style={{ marginTop: '12px' }}>正在加载{activeTab === 'SUPPLY' ? '供应资源' : '需求信息'}...</p>
              </div>
            ) : posts.length === 0 ? (
              <div className="sd-state-box empty">
                <div style={{ fontSize: '44px', marginBottom: '12px' }}>
                  {activeTab === 'SUPPLY' ? '📦' : '🔍'}
                </div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#334155' }}>
                  暂无匹配的{activeTab === 'SUPPLY' ? '供应资源' : '合作需求'}
                </div>
                <p style={{ fontSize: '13.5px', color: '#64748b', marginTop: '6px' }}>
                  {search || category
                    ? '可以尝试切换分类或清空搜索关键词查看全部内容'
                    : '欢迎成为首位发布供需资源的校友，助力校友生态互通共赢！'}
                </p>
                <button className="empty-publish-btn" onClick={() => handleOpenPublish(activeTab)}>
                  ➕ 立即发布{activeTab === 'SUPPLY' ? '供应' : '需求'}
                </button>
              </div>
            ) : (
              <>
                <div className="sd-grid">
                  {posts.map((post) => {
                    const isSupply = post.type === 'SUPPLY';
                    return (
                      <div
                        key={post.id}
                        className={`sd-card ${isSupply ? 'supply' : 'demand'}`}
                        onClick={() => handleOpenDetail(post)}
                      >
                        <div className="sd-card-top">
                          <div className="sd-card-badges">
                            <span className={`type-pill ${isSupply ? 'supply' : 'demand'}`}>
                              {isSupply ? '📦 供应' : '🔍 需求'}
                            </span>
                            <span className="id-pill">#{post.id}</span>
                            <span className="cat-pill">{post.category}</span>
                            {post.is_contact_public && (
                              <span className="public-pill">👁️ 公开直联</span>
                            )}
                          </div>
                          {post.budget_or_price && (
                            <span className="budget-pill">{post.budget_or_price}</span>
                          )}
                        </div>

                        <h3 className="sd-card-title">{post.title}</h3>

                        <div className="sd-card-meta">
                          {(isAdmin || post.is_contact_public) && post.company_name && (
                            <span>🏢 {post.company_name}</span>
                          )}
                          <span>📍 {post.location || '苏州'}</span>
                          <span>
                            🎓 {isAdmin || post.is_contact_public ? post.publisher_display_name : '大工认证校友'}
                            {(isAdmin || post.is_contact_public) && post.publisher_college
                              ? ` · ${formatYear(post.publisher_enrollment_year)} ${post.publisher_college}`
                              : ''}
                          </span>
                          <span>📅 {formatDate(post.created_at)}</span>
                        </div>

                        <p className="sd-card-desc">{post.description}</p>

                        {post.images && post.images.length > 0 && (
                          <div className="sd-card-thumbs">
                            {post.images.slice(0, 3).map((url, idx) => (
                              <div key={`${url}-${idx}`} className="sd-card-thumb">
                                <img src={url} alt={`配图 ${idx + 1}`} />
                              </div>
                            ))}
                          </div>
                        )}

                        {isAdmin && post.contact_phone && (
                          <div className="admin-card-contact-strip">
                            <span>🔐 {post.contact_name} · {post.contact_phone}</span>
                            {post.contact_wechat && <span>💬 {post.contact_wechat}</span>}
                            <span style={{ color: '#1d4ed8' }}>🤝 对接人：{post.admin_wechat || ADMIN_CONTACT_WECHAT}</span>
                          </div>
                        )}

                        {post.tags && post.tags.length > 0 && (
                          <div className="sd-card-tags">
                            {post.tags.slice(0, 4).map((t) => (
                              <span key={t} className="sd-tag">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="sd-card-footer">
                          <span className="view-meta">👁️ {post.view_count || 0}</span>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="card-share-btn"
                              onClick={(e) => handleSharePost(post, e)}
                              title="复制单个资源分享链接"
                            >
                              🔗 分享
                            </button>
                            {isAdmin ? (
                              <button
                                type="button"
                                disabled={togglingId === post.id}
                                className={`admin-toggle-btn ${post.is_contact_public ? 'is-public' : ''}`}
                                onClick={(e) => handleTogglePublic(post, e)}
                              >
                                {togglingId === post.id
                                  ? '处理中...'
                                  : post.is_contact_public
                                  ? '🔒 取消对外展示'
                                  : '👁️ 对外展示'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`card-contact-btn ${post.is_contact_public ? 'direct' : ''}`}
                                onClick={(e) => handleCardContactClick(post, e)}
                              >
                                {post.is_contact_public ? '📞 查看联系方式' : '📞 查看联系方式'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="sd-pagination">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="page-btn"
                    >
                      上一页
                    </button>
                    <span className="page-info">
                      第 {page} / {totalPages} 页（共 {total} 条）
                    </span>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="page-btn"
                    >
                      下一页
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          /* MY POSTS TAB */
          <div className="my-posts-wrap">
            <div className="my-posts-header">
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  我发布的供需信息 ({myPosts.length})
                </h2>
                <p style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>
                  新发布或修改后的供需信息需经管理员审核通过后对外展示；您的个人联系方式全程保密，仅管理员用于拉群对接
                </p>
              </div>
              <button className="empty-publish-btn" style={{ marginTop: 0 }} onClick={() => handleOpenPublish()}>
                ➕ 发布新供需
              </button>
            </div>

            {myLoading ? (
              <div className="sd-state-box">
                <div className="spinner" />
              </div>
            ) : myPosts.length === 0 ? (
              <div className="sd-state-box empty">
                <div style={{ fontSize: '42px', marginBottom: '10px' }}>📝</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#475569' }}>您还没有发布过供需信息</div>
                <p style={{ fontSize: '13px', color: '#64748b', marginTop: '6px' }}>
                  点击上方“发布新供需”，把您的优势资源或合作需求提交给管理员审核发布吧！
                </p>
              </div>
            ) : (
              <div className="my-posts-list">
                {myPosts.map((post) => {
                  const st = STATUS_META[post.status] || STATUS_META.PENDING;
                  const isSupply = post.type === 'SUPPLY';
                  return (
                    <div key={post.id} className="my-post-card">
                      <div className="my-post-main">
                        <div className="my-post-badges">
                          <span className={`type-pill ${isSupply ? 'supply' : 'demand'}`}>
                            {isSupply ? '📦 供应' : '🔍 需求'}
                          </span>
                          <span className="id-pill">#{post.id}</span>
                          <span
                            className="status-pill"
                            style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}` }}
                          >
                            {st.label}
                          </span>
                          <span className="cat-pill">{post.category}</span>
                          <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                            提交于 {formatDate(post.created_at)} · 浏览 {post.view_count || 0} 次
                          </span>
                        </div>

                        <h3 className="my-post-title" onClick={() => handleOpenDetail(post)}>
                          {post.title}
                        </h3>
                        <p className="my-post-desc">{post.description}</p>

                        {post.status === 'REJECTED' && post.reject_reason && (
                          <div className="reject-box">
                            <strong>拒绝原因：</strong>
                            {post.reject_reason}
                          </div>
                        )}
                      </div>

                      <div className="my-post-actions">
                        <button className="my-act-btn view" onClick={() => handleOpenDetail(post)}>
                          查看
                        </button>
                        <button className="my-act-btn edit" onClick={() => handleOpenEdit(post)}>
                          {post.status === 'REJECTED' ? '修改重提' : '编辑'}
                        </button>
                        {post.status === 'APPROVED' || post.status === 'PENDING' ? (
                          <button className="my-act-btn close" onClick={() => handleMyPostAction(post, 'close')}>
                            下架
                          </button>
                        ) : post.status === 'CLOSED' ? (
                          <button className="my-act-btn reopen" onClick={() => handleMyPostAction(post, 'reopen')}>
                            重新上架
                          </button>
                        ) : null}
                        <button className="my-act-btn del" onClick={() => handleMyPostAction(post, 'delete')}>
                          删除
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* DETAIL MODAL */}
      {selectedPost && (
        <div className="sd-modal-overlay" onClick={() => setSelectedPost(null)}>
          <div className="sd-modal-card detail" onClick={(e) => e.stopPropagation()}>
            <div className={`sd-modal-header ${selectedPost.type === 'SUPPLY' ? 'supply' : 'demand'}`}>
              <button className="sd-modal-close" onClick={() => setSelectedPost(null)} aria-label="关闭">
                ✕
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <span className="modal-type-chip">
                  {selectedPost.type === 'SUPPLY' ? '📦 供应资源' : '🔍 需求对接'}
                </span>
                <span className="modal-cat-chip">编号 #{selectedPost.id}</span>
                <span className="modal-cat-chip">{selectedPost.category}</span>
                {selectedPost.budget_or_price && (
                  <span className="modal-budget-chip">💰 {selectedPost.budget_or_price}</span>
                )}
              </div>
              <h2 className="sd-modal-title">{selectedPost.title}</h2>
              <div className="sd-modal-submeta">
                {(isAdmin || selectedPost.is_contact_public) && selectedPost.company_name && (
                  <span>🏢 {selectedPost.company_name}</span>
                )}
                <span>📍 {selectedPost.location || '苏州'}</span>
                <span>
                  🎓 {isAdmin || selectedPost.is_contact_public ? selectedPost.publisher_display_name : '大工认证校友发布'}
                </span>
                <span>📅 {formatDate(selectedPost.created_at)}</span>
                <span>👁️ {selectedPost.view_count || 0} 次浏览</span>
              </div>
            </div>

            <div className="sd-modal-body">
              {detailLoading ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>加载中...</div>
              ) : (
                <>
                  {/* Description */}
                  <div className="detail-block">
                    <div className="detail-block-title">
                      {selectedPost.type === 'SUPPLY' ? '📄 供应资源详情' : '📄 合作需求详情'}
                    </div>
                    <div className="detail-desc-text">{selectedPost.description}</div>

                    {selectedPost.tags && selectedPost.tags.length > 0 && (
                      <div className="sd-card-tags" style={{ marginTop: '14px', marginBottom: 0 }}>
                        {selectedPost.tags.map((t) => (
                          <span key={t} className="sd-tag">
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Admin Quick Control Bar inside Detail Modal */}
                  {isAdmin && (
                    <div className="admin-control-bar">
                      <div className="admin-control-row">
                        <div style={{ fontSize: '13.5px', color: '#1e293b', lineHeight: 1.5, flex: 1 }}>
                          <strong>🛡️ 会员展示权限控制：</strong>
                          {selectedPost.is_contact_public ? (
                            <span style={{ color: '#047857', fontWeight: 700 }}>
                              已开启「对外展示」— 注册会员可直接查看发布人信息与联系方式
                            </span>
                          ) : (
                            <span style={{ color: '#b45309', fontWeight: 700 }}>
                              默认隐私模式 — 注册会员点击查看联系方式将弹出指派的管理员微信拉群
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={togglingId === selectedPost.id}
                          className={`admin-toggle-btn lg ${selectedPost.is_contact_public ? 'is-public' : ''}`}
                          onClick={() => handleTogglePublic(selectedPost)}
                        >
                          {togglingId === selectedPost.id
                            ? '切换中...'
                            : selectedPost.is_contact_public
                            ? '🔒 取消对外展示'
                            : '👁️ 对外展示给注册会员'}
                        </button>
                      </div>

                      <div className="admin-assign-row">
                        <label className="admin-assign-label">🤝 本条指派对接管理员联系方式（微信号）：</label>
                        <div className="admin-assign-input-group">
                          <input
                            type="text"
                            className="admin-assign-input"
                            value={adminContactInput}
                            onChange={(e) => setAdminContactInput(e.target.value)}
                            placeholder={`默认：${ADMIN_CONTACT_WECHAT}`}
                          />
                          <button
                            type="button"
                            className="admin-assign-save-btn"
                            disabled={savingAdminContact}
                            onClick={() => handleSaveAdminContact(selectedPost.id)}
                          >
                            {savingAdminContact ? '保存中...' : '💾 保存对接人'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Contact Section */}
                  {selectedPost.is_contact_public && selectedPost.contact_phone ? (
                    <div className="contact-unlocked-box">
                      <div className="detail-block-title" style={{ color: '#047857', borderColor: '#a7f3d0' }}>
                        📞 发布校友信息与联系方式（管理员已授权对外展示）
                      </div>
                      <div className="contact-rows">
                        <div className="contact-row">
                          <span className="contact-label" style={{ color: '#065f46' }}>发布校友</span>
                          <div className="contact-val-actions">
                            <span className="contact-val">
                              {selectedPost.publisher_display_name}
                              {selectedPost.publisher_college
                                ? ` (${formatYear(selectedPost.publisher_enrollment_year)} ${selectedPost.publisher_college})`
                                : ''}
                            </span>
                            {selectedPost.publisher_alumni_id && (
                              <Link href={`/alumni/${selectedPost.publisher_alumni_id}`} className="alumni-card-link">
                                👤 查看校友名片 →
                              </Link>
                            )}
                          </div>
                        </div>
                        {selectedPost.company_name && (
                          <div className="contact-row">
                            <span className="contact-label" style={{ color: '#065f46' }}>所属企业</span>
                            <span className="contact-val">{selectedPost.company_name}</span>
                          </div>
                        )}
                        <div className="contact-row">
                          <span className="contact-label" style={{ color: '#065f46' }}>联系人</span>
                          <span className="contact-val">{selectedPost.contact_name}</span>
                        </div>
                        <div className="contact-row">
                          <span className="contact-label" style={{ color: '#065f46' }}>联系电话</span>
                          <div className="contact-val-actions">
                            <span className="contact-val">{selectedPost.contact_phone}</span>
                            <a href={`tel:${selectedPost.contact_phone}`} className="mini-btn tel">
                              📞 拨号
                            </a>
                            <button
                              type="button"
                              className="mini-btn green-copy"
                              onClick={() => copyToClipboard(selectedPost.contact_phone!, '手机号')}
                            >
                              📋 复制
                            </button>
                          </div>
                        </div>
                        {selectedPost.contact_wechat && (
                          <div className="contact-row">
                            <span className="contact-label" style={{ color: '#065f46' }}>微信号</span>
                            <div className="contact-val-actions">
                              <span className="contact-val">{selectedPost.contact_wechat}</span>
                              <button
                                type="button"
                                className="mini-btn green-copy"
                                onClick={() => copyToClipboard(selectedPost.contact_wechat!, '微信号')}
                              >
                                📋 复制微信
                              </button>
                            </div>
                          </div>
                        )}
                        {selectedPost.contact_email && (
                          <div className="contact-row">
                            <span className="contact-label" style={{ color: '#065f46' }}>电子邮箱</span>
                            <div className="contact-val-actions">
                              <span className="contact-val">{selectedPost.contact_email}</span>
                              <button
                                type="button"
                                className="mini-btn green-copy"
                                onClick={() => copyToClipboard(selectedPost.contact_email!, '邮箱')}
                              >
                                📋 复制
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Admin-facilitated Connection CTA Box (for regular members when not public) */}
                      {!isAdmin && (
                        <div className="admin-bridge-box">
                          <div className="bridge-badge">🤝 校友会官方撮合 · 隐私保护对接</div>
                          <h4 className="bridge-title">对此条{selectedPost.type === 'SUPPLY' ? '供应资源' : '合作需求'}有对接意向？</h4>
                          <p className="bridge-desc">
                            为保护发布校友个人隐私并提升合作成功率，发布方个人信息与联系方式不直接公开。点击下方按钮获取管理员微信，添加后管理员将为您<strong>拉群对接</strong>！
                          </p>
                          <button
                            type="button"
                            className="bridge-cta-btn"
                            onClick={() => setAdminContactPost(selectedPost)}
                          >
                            📞 查看联系方式（联系管理员拉群对接）
                          </button>
                        </div>
                      )}

                      {/* Private Info Panel — ONLY rendered if backend returned private fields (ADMIN or Post Owner) */}
                      {(isAdmin || selectedPost.is_owner) && selectedPost.contact_phone && (
                        <div className="admin-private-box">
                          <div className="detail-block-title" style={{ color: '#92400e', borderColor: '#fde68a' }}>
                            {isAdmin ? '🔐 管理员专属视角：发布人实名与联系方式（当前未对外展示）' : '📝 我预留的对接信息（仅管理员与本人可见，对外保密）'}
                          </div>
                          <div className="contact-rows">
                            <div className="contact-row">
                              <span className="contact-label">发布校友</span>
                              <div className="contact-val-actions">
                                <span className="contact-val">
                                  {selectedPost.publisher_display_name}
                                  {selectedPost.publisher_college
                                    ? ` (${formatYear(selectedPost.publisher_enrollment_year)} ${selectedPost.publisher_college})`
                                    : ''}
                                </span>
                                {isAdmin && selectedPost.publisher_alumni_id && (
                                  <Link href={`/alumni/${selectedPost.publisher_alumni_id}`} className="alumni-card-link">
                                    查看名片 →
                                  </Link>
                                )}
                              </div>
                            </div>
                            {selectedPost.company_name && (
                              <div className="contact-row">
                                <span className="contact-label">所属企业</span>
                                <span className="contact-val">{selectedPost.company_name}</span>
                              </div>
                            )}
                            <div className="contact-row">
                              <span className="contact-label">联系人</span>
                              <span className="contact-val">{selectedPost.contact_name}</span>
                            </div>
                            <div className="contact-row">
                              <span className="contact-label">联系电话</span>
                              <div className="contact-val-actions">
                                <span className="contact-val">{selectedPost.contact_phone}</span>
                                <a href={`tel:${selectedPost.contact_phone}`} className="mini-btn tel">
                                  📞 拨号
                                </a>
                                <button
                                  type="button"
                                  className="mini-btn copy"
                                  onClick={() => copyToClipboard(selectedPost.contact_phone!, '手机号')}
                                >
                                  📋 复制
                                </button>
                              </div>
                            </div>
                            {selectedPost.contact_wechat && (
                              <div className="contact-row">
                                <span className="contact-label">微信号</span>
                                <div className="contact-val-actions">
                                  <span className="contact-val">{selectedPost.contact_wechat}</span>
                                  <button
                                    type="button"
                                    className="mini-btn copy"
                                    onClick={() => copyToClipboard(selectedPost.contact_wechat!, '微信号')}
                                  >
                                    📋 复制微信
                                  </button>
                                </div>
                              </div>
                            )}
                            {selectedPost.contact_email && (
                              <div className="contact-row">
                                <span className="contact-label">电子邮箱</span>
                                <span className="contact-val">{selectedPost.contact_email}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADMIN WECHAT CONTACT MODAL (Popped when clicking "查看联系方式") */}
      {adminContactPost && (() => {
        const assignedWechat = adminContactPost.admin_wechat || ADMIN_CONTACT_WECHAT;
        return (
          <div className="sd-modal-overlay top-layer" onClick={() => setAdminContactPost(null)}>
            <div className="sd-modal-card admin-contact" onClick={(e) => e.stopPropagation()}>
              <div className="sd-modal-header admin-contact-head">
                <button className="sd-modal-close" onClick={() => setAdminContactPost(null)} aria-label="关闭">
                  ✕
                </button>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#fde68a', marginBottom: '6px', letterSpacing: '0.5px' }}>
                  大连理工大学苏州校友会 · 官方撮合服务
                </div>
                <h2 className="sd-modal-title" style={{ fontSize: '20px' }}>
                  🤝 联系管理员拉群对接
                </h2>
              </div>

              <div className="sd-modal-body" style={{ gap: '14px' }}>
                {/* Target Post Reference */}
                <div className="target-ref-box">
                  <div className="target-ref-label">意向对接信息</div>
                  <div className="target-ref-title">
                    <span className={`type-pill ${adminContactPost.type === 'SUPPLY' ? 'supply' : 'demand'}`} style={{ marginRight: '6px' }}>
                      {adminContactPost.type === 'SUPPLY' ? '供应' : '需求'}
                    </span>
                    <span className="id-pill" style={{ marginRight: '6px' }}>#{adminContactPost.id}</span>
                    {adminContactPost.title}
                  </div>
                </div>

                {/* Highlighted Admin WeChat Box */}
                <div className="wechat-hero-box">
                  <div className="wechat-hero-label">💬 本条资源专属对接管理员微信号</div>
                  <div className="wechat-hero-number">{assignedWechat}</div>
                  <div className="wechat-hero-sub">添加好友后，管理员将为您拉群对接双方！</div>

                  <div className="wechat-btn-group">
                    <button
                      type="button"
                      className="wechat-btn-primary"
                      onClick={() => copyToClipboard(assignedWechat, '管理员微信号')}
                    >
                      📋 一键复制管理员微信号
                    </button>
                    <button
                      type="button"
                      className="wechat-btn-secondary"
                      onClick={() => {
                        const typeStr = adminContactPost.type === 'SUPPLY' ? '供应' : '需求';
                        const msg = `您好管理员，我对连理供需汇【编号#${adminContactPost.id} ${typeStr}：${adminContactPost.title}】有对接意向，麻烦拉群对接！`;
                        copyToClipboard(msg, '对接备注消息');
                      }}
                    >
                      💬 复制对接备注（含编号 #{adminContactPost.id}）
                    </button>
                  </div>
                </div>

                {/* 3-Step Matchmaking Flow */}
                <div className="steps-guide-box">
                  <div className="steps-guide-title">📌 三步完成高效对接</div>
                  <ol className="steps-guide-list">
                    <li>
                      点击上方按钮复制管理员微信号 <strong>{assignedWechat}</strong>，打开微信搜索添加好友；
                    </li>
                    <li>
                      备注或发送供需编号 <strong>#{adminContactPost.id}</strong> 及您的合作意向说明；
                    </li>
                    <li>
                      管理员与发布校友核实确认后，将第一时间<strong>组建微信沟通群</strong>，促成精准对接！
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* PUBLISH / EDIT MODAL */}
      {showPublishModal && user && (
        <div className="sd-modal-overlay" onClick={() => setShowPublishModal(false)}>
          <div className="sd-modal-card publish" onClick={(e) => e.stopPropagation()}>
            <div className="sd-modal-header publish">
              <button className="sd-modal-close" onClick={() => setShowPublishModal(false)} aria-label="关闭">
                ✕
              </button>
              <h2 className="sd-modal-title" style={{ fontSize: '20px' }}>
                {editingPostId ? '✏️ 编辑供需信息' : '➕ 发布供需信息'}
              </h2>
              <p style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>
                由管理员审核后公开发布；您的个人与联系方式对外严格保密，由管理员撮合拉群
              </p>
            </div>

            <form className="sd-modal-body" onSubmit={handleSubmitForm}>
              {/* Supply vs Demand Toggle */}
              <div className="form-group">
                <label className="form-label">信息类型 *</label>
                <div className="type-selector-grid">
                  <button
                    type="button"
                    className={`type-select-btn supply ${form.type === 'SUPPLY' ? 'active' : ''}`}
                    onClick={() => setForm((p) => ({ ...p, type: 'SUPPLY' }))}
                  >
                    <strong>📦 我要发布供应</strong>
                    <span>我有产品 / 技术 / 服务 / 优势资源</span>
                  </button>
                  <button
                    type="button"
                    className={`type-select-btn demand ${form.type === 'DEMAND' ? 'active' : ''}`}
                    onClick={() => setForm((p) => ({ ...p, type: 'DEMAND' }))}
                  >
                    <strong>🔍 我要发布需求</strong>
                    <span>我在寻找采购 / 供应商 / 合作 / 资金</span>
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">标题 *</label>
                <input
                  type="text"
                  className="form-input"
                  maxLength={80}
                  placeholder={
                    form.type === 'SUPPLY'
                      ? '例如：提供精密五金CNC加工 / 企业AI智能化落地方案咨询'
                      : '例如：诚寻苏州地区注塑模具优质供应商 / 寻找新能源汽车渠道合作'
                  }
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label">所属行业分类 *</label>
                  <select
                    className="form-input"
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    required
                  >
                    {SUPPLY_DEMAND_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    {form.type === 'SUPPLY' ? '报价 / 校友优惠（选填）' : '预算范围（选填）'}
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={form.type === 'SUPPLY' ? '如：校友专享85折 / 面议' : '如：10-30万 / 面议'}
                    value={form.budget_or_price}
                    onChange={(e) => setForm((p) => ({ ...p, budget_or_price: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label">所属企业 / 机构（选填 · 仅管理员可见）</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="仅用于管理员核实与对接，不公开展示"
                    value={form.company_name}
                    onChange={(e) => setForm((p) => ({ ...p, company_name: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">所在地区</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="默认：苏州"
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">
                  {form.type === 'SUPPLY' ? '供应资源详细说明 *' : '需求背景与合作要求 *'}
                </label>
                <textarea
                  className="form-textarea"
                  rows={5}
                  placeholder={
                    form.type === 'SUPPLY'
                      ? '请详细介绍您的核心产品/服务优势、适用场景及可提供的合作方式（请勿在正文中填写个人手机或微信号，平台将由管理员统一拉群对接）...'
                      : '请详细描述您的具体需求、技术/交付要求及合作方式（请勿在正文中填写个人手机或微信号，平台将由管理员统一拉群对接）...'
                  }
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  required
                />
              </div>

              {/* Images Upload (max 3, compressed <= 500KB) */}
              <div className="form-group">
                <label className="form-label">相关图片（选填 · 最多 3 张，上传自动压缩至 500KB 以内）</label>
                <SupplyDemandImageUploader
                  images={form.images}
                  onChange={(imgs) => setForm((p) => ({ ...p, images: imgs }))}
                />
              </div>

              {/* Tags */}
              <div className="form-group">
                <label className="form-label">特色标签（最多选 6 个）</label>
                <div className="preset-tags">
                  {(form.type === 'SUPPLY' ? PRESET_SUPPLY_TAGS : PRESET_DEMAND_TAGS).map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      className={`preset-tag-btn ${form.tags.includes(tag) ? 'selected' : ''}`}
                      onClick={() => toggleTag(tag)}
                    >
                      {form.tags.includes(tag) ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="输入自定义标签后点击添加..."
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                  />
                  <button type="button" className="add-tag-btn" onClick={addCustomTag}>
                    添加
                  </button>
                </div>
                {form.tags.length > 0 && (
                  <div className="sd-card-tags" style={{ marginTop: '8px', marginBottom: 0 }}>
                    {form.tags.map((t) => (
                      <span
                        key={t}
                        className="sd-tag removable"
                        onClick={() => toggleTag(t)}
                        title="点击移除"
                      >
                        #{t} ✕
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Private Contact Info (Admin Only) */}
              <div className="contact-form-box">
                <div className="contact-form-title">
                  🔒 您的真实联系方式（仅管理员审核与拉群对接使用，绝不向其他会员展示）
                </div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label">联系人姓名 *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="请输入联系人姓名"
                      value={form.contact_name}
                      onChange={(e) => setForm((p) => ({ ...p, contact_name: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">联系电话 *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="请输入手机号"
                      value={form.contact_phone}
                      onChange={(e) => setForm((p) => ({ ...p, contact_phone: e.target.value }))}
                      required
                    />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">微信号（推荐填写，方便管理员拉群）</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="方便管理员快速拉群对接"
                      value={form.contact_wechat}
                      onChange={(e) => setForm((p) => ({ ...p, contact_wechat: e.target.value }))}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">电子邮箱（选填）</label>
                    <input
                      type="email"
                      className="form-input"
                      placeholder="选填"
                      value={form.contact_email}
                      onChange={(e) => setForm((p) => ({ ...p, contact_email: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              {formError && <div className="form-error">{formError}</div>}

              <div className="audit-notice-box">
                🛡️ <strong>审核与撮合说明：</strong>
                {isAdmin
                  ? '您当前为管理员身份，提交后将直接发布上线。'
                  : '提交后将进入校友会管理员审核队列，审核通过后立即在「连理供需汇」匿名展示；有意向校友将通过管理员微信拉群与您对接。'}
              </div>

              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowPublishModal(false)}>
                  取消
                </button>
                <button type="submit" className="btn-submit" disabled={submitting}>
                  {submitting ? '提交中...' : editingPostId ? '保存并重新提交审核' : '提交审核并发布'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && <div className="sd-toast">{toastMsg}</div>}

      <style jsx>{`
        .sd-page {
          min-height: 100vh;
          padding: 8px 0 48px;
        }
        .sd-container {
          max-width: 1180px;
          margin: 0 auto;
        }

        /* Hero */
        .sd-hero {
          background: linear-gradient(135deg, #0b1a30 0%, #163664 55%, #1d4ed8 100%);
          border-radius: 22px;
          padding: 30px 32px;
          color: #ffffff;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 24px;
          flex-wrap: wrap;
          box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
          margin-bottom: 16px;
        }
        .sd-hero-left {
          flex: 1;
          min-width: 260px;
        }
        .sd-hero-badge {
          display: inline-block;
          background: rgba(217, 163, 75, 0.22);
          border: 1px solid rgba(251, 191, 36, 0.55);
          color: #fde68a;
          font-size: 12px;
          font-weight: 700;
          padding: 4px 12px;
          border-radius: 9999px;
          margin-bottom: 10px;
          letter-spacing: 0.4px;
        }
        .sd-hero-title {
          font-size: 28px;
          font-weight: 900;
          margin: 0 0 8px;
          letter-spacing: -0.4px;
        }
        .sd-hero-sub {
          font-size: 14px;
          color: #cbd5e1;
          margin: 0 0 16px;
          line-height: 1.6;
        }
        .sd-hero-stats {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }
        .hero-stat-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 13px;
          border-radius: 9999px;
          font-size: 13px;
          font-weight: 600;
          background: rgba(255, 255, 255, 0.12);
          border: 1px solid rgba(255, 255, 255, 0.2);
          color: #f8fafc;
        }
        .hero-stat-pill strong {
          font-weight: 800;
          color: #fde68a;
        }
        .sd-hero-actions {
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 170px;
        }
        .hero-btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 12px 22px;
          border-radius: 12px;
          border: none;
          background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
          color: #ffffff;
          font-size: 14.5px;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(245, 158, 11, 0.35);
          transition: all 0.2s;
        }
        .hero-btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(245, 158, 11, 0.45);
        }
        .hero-btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 10px 20px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.3);
          background: rgba(255, 255, 255, 0.12);
          color: #ffffff;
          font-size: 13.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s;
        }
        .hero-btn-secondary:hover,
        .hero-btn-secondary.active {
          background: rgba(255, 255, 255, 0.24);
        }

        /* Official Matchmaking Banner */
        .match-rule-banner {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          background: linear-gradient(135deg, #f0fdf4 0%, #eff6ff 100%);
          border: 1px solid #a7f3d0;
          border-radius: 14px;
          padding: 13px 18px;
          margin-bottom: 18px;
          font-size: 13.5px;
          color: #1e293b;
          line-height: 1.65;
        }
        .match-rule-icon {
          font-size: 18px;
          line-height: 1.4;
        }
        .match-rule-text strong {
          color: #065f46;
        }

        /* Primary Separate Tabs */
        .sd-tabs-bar {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 14px;
          margin-bottom: 20px;
        }
        .sd-tab-card {
          text-align: left;
          background: #ffffff;
          border: 2px solid #e2e8f0;
          border-radius: 16px;
          padding: 16px 20px;
          cursor: pointer;
          transition: all 0.2s ease;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
        }
        .sd-tab-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.06);
        }
        .sd-tab-card.supply.active {
          border-color: #10b981;
          background: linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%);
          box-shadow: 0 6px 20px rgba(16, 185, 129, 0.14);
        }
        .sd-tab-card.demand.active {
          border-color: #f59e0b;
          background: linear-gradient(135deg, #fffbeb 0%, #ffffff 100%);
          box-shadow: 0 6px 20px rgba(245, 158, 11, 0.15);
        }
        .sd-tab-card.my.active {
          border-color: #3b82f6;
          background: linear-gradient(135deg, #eff6ff 0%, #ffffff 100%);
          box-shadow: 0 6px 20px rgba(59, 130, 246, 0.14);
        }
        .sd-tab-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 5px;
        }
        .sd-tab-title {
          font-size: 17px;
          font-weight: 800;
          color: #0f172a;
        }
        .sd-tab-card.supply.active .sd-tab-title { color: #047857; }
        .sd-tab-card.demand.active .sd-tab-title { color: #b45309; }
        .sd-tab-card.my.active .sd-tab-title { color: #1d4ed8; }
        .sd-tab-count {
          font-size: 12.5px;
          font-weight: 800;
          padding: 2px 10px;
          border-radius: 9999px;
          background: #f1f5f9;
          color: #475569;
        }
        .sd-tab-card.supply.active .sd-tab-count { background: #10b981; color: #ffffff; }
        .sd-tab-card.demand.active .sd-tab-count { background: #f59e0b; color: #ffffff; }
        .sd-tab-card.my.active .sd-tab-count { background: #3b82f6; color: #ffffff; }
        .sd-tab-desc {
          font-size: 12.5px;
          color: #64748b;
          line-height: 1.45;
        }

        /* Filters */
        .sd-filter-bar {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          background: #ffffff;
          padding: 14px 16px;
          border-radius: 16px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03);
          margin-bottom: 22px;
        }
        .sd-search-wrap {
          position: relative;
          flex: 1;
          min-width: 220px;
          display: flex;
          align-items: center;
        }
        .sd-search-icon {
          position: absolute;
          left: 12px;
          font-size: 14px;
          pointer-events: none;
        }
        .sd-search-input {
          width: 100%;
          padding: 10px 14px 10px 36px;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          font-size: 14px;
          outline: none;
          background: #f8fafc;
          color: #0f172a;
        }
        .sd-search-input:focus {
          background: #ffffff;
          border-color: #3b82f6;
        }
        .sd-category-select {
          padding: 10px 14px;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          font-size: 14px;
          color: #0f172a;
          background: #ffffff;
          cursor: pointer;
          min-width: 170px;
        }
        .sd-clear-btn {
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #64748b;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }

        /* Cards Grid */
        .sd-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
          gap: 18px;
          margin-bottom: 28px;
        }
        .sd-card {
          background: #ffffff;
          border-radius: 18px;
          padding: 20px 22px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 3px 12px rgba(0, 0, 0, 0.04);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          transition: all 0.22s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .sd-card.supply {
          border-top: 4px solid #10b981;
        }
        .sd-card.demand {
          border-top: 4px solid #f59e0b;
        }
        .sd-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 12px 28px rgba(15, 23, 42, 0.1);
        }
        .sd-card.supply:hover { border-color: #10b981; }
        .sd-card.demand:hover { border-color: #f59e0b; }

        .sd-card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 12px;
          flex-wrap: wrap;
        }
        .sd-card-badges {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .type-pill {
          font-size: 11.5px;
          font-weight: 800;
          padding: 3px 9px;
          border-radius: 9999px;
        }
        .type-pill.supply {
          background: #d1fae5;
          color: #065f46;
        }
        .type-pill.demand {
          background: #fef3c7;
          color: #92400e;
        }
        .id-pill {
          font-size: 11.5px;
          font-weight: 800;
          padding: 3px 8px;
          border-radius: 7px;
          background: #0f172a;
          color: #fde68a;
        }
        .cat-pill {
          font-size: 11.5px;
          font-weight: 600;
          padding: 3px 9px;
          border-radius: 8px;
          background: #f1f5f9;
          color: #475569;
        }
        .budget-pill {
          font-size: 12px;
          font-weight: 800;
          color: #dc2626;
          background: #fef2f2;
          padding: 3px 9px;
          border-radius: 8px;
          border: 1px solid #fecaca;
        }
        .sd-card-title {
          font-size: 16.5px;
          font-weight: 800;
          color: #0f172a;
          line-height: 1.4;
          margin: 0 0 8px;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .sd-card-meta {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          font-size: 12.5px;
          color: #64748b;
          font-weight: 500;
          margin-bottom: 10px;
        }
        .sd-card-desc {
          font-size: 13.5px;
          color: #475569;
          line-height: 1.65;
          margin: 0 0 12px;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
          flex: 1;
        }
        .sd-card-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 12px;
        }
        .sd-tag {
          font-size: 11.5px;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 6px;
          background: #eff6ff;
          color: #1d4ed8;
        }
        .sd-tag.removable {
          cursor: pointer;
          background: #dbeafe;
        }
        .sd-card-footer {
          margin-top: auto;
          padding-top: 12px;
          border-top: 1px dashed #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }
        .view-meta {
          font-size: 12px;
          color: #94a3b8;
        }
        .card-contact-btn {
          padding: 6px 13px;
          border-radius: 9px;
          border: 1px solid #bfdbfe;
          background: #eff6ff;
          color: #1d4ed8;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .card-contact-btn:hover {
          background: #2563eb;
          color: #ffffff;
          border-color: #2563eb;
        }
        .card-contact-btn.direct {
          background: #ecfdf5;
          color: #047857;
          border-color: #6ee7b7;
        }
        .card-contact-btn.direct:hover {
          background: #059669;
          color: #ffffff;
          border-color: #059669;
        }
        .card-share-btn {
          padding: 6px 10px;
          border-radius: 9px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #475569;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .card-share-btn:hover {
          background: #eff6ff;
          color: #1d4ed8;
          border-color: #bfdbfe;
        }
        .sd-card-thumbs {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 7px;
          margin-bottom: 12px;
        }
        .sd-card-thumb {
          aspect-ratio: 4 / 3;
          border-radius: 8px;
          overflow: hidden;
          border: 1px solid #e2e8f0;
          background: #f1f5f9;
        }
        .sd-card-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .public-pill {
          font-size: 11px;
          font-weight: 800;
          padding: 3px 8px;
          border-radius: 9999px;
          background: #ecfdf5;
          color: #047857;
          border: 1px solid #6ee7b7;
        }
        .admin-card-contact-strip {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          padding: 7px 10px;
          margin-bottom: 10px;
          border-radius: 8px;
          background: #fffbeb;
          border: 1px solid #fde68a;
          font-size: 12px;
          font-weight: 700;
          color: #92400e;
        }
        .admin-toggle-btn {
          padding: 6px 13px;
          border-radius: 9px;
          border: none;
          background: linear-gradient(135deg, #2563eb, #1d4ed8);
          color: #ffffff;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(37, 99, 235, 0.25);
          transition: all 0.18s ease;
        }
        .admin-toggle-btn:hover {
          opacity: 0.92;
          transform: translateY(-1px);
        }
        .admin-toggle-btn.is-public {
          background: #fef3c7;
          color: #b45309;
          border: 1px solid #fcd34d;
          box-shadow: none;
        }
        .admin-toggle-btn.lg {
          padding: 9px 18px;
          font-size: 13.5px;
          white-space: nowrap;
        }
        .admin-toggle-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .admin-control-bar {
          background: #ffffff;
          border: 1.5px solid #bfdbfe;
          border-radius: 14px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .admin-control-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .admin-assign-row {
          padding-top: 12px;
          border-top: 1px dashed #e2e8f0;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .admin-assign-label {
          font-size: 12.5px;
          font-weight: 700;
          color: #1e3a8a;
        }
        .admin-assign-input-group {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .admin-assign-input {
          flex: 1;
          min-width: 180px;
          padding: 8px 12px;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          font-size: 13.5px;
          font-weight: 700;
          color: #0f172a;
          background: #f8fafc;
          outline: none;
        }
        .admin-assign-input:focus {
          background: #ffffff;
          border-color: #2563eb;
        }
        .admin-assign-save-btn {
          padding: 8px 16px;
          border-radius: 9px;
          border: none;
          background: #0f172a;
          color: #fde68a;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .admin-assign-save-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .contact-unlocked-box {
          background: #ecfdf5;
          border: 1.5px solid #6ee7b7;
          border-radius: 16px;
          padding: 16px 18px;
        }
        .contact-unlocked-box :global(.alumni-card-link) {
          font-size: 12.5px;
          font-weight: 700;
          color: #2563eb;
          background: #ffffff;
          border: 1px solid #bfdbfe;
          padding: 3px 10px;
          border-radius: 7px;
          text-decoration: none;
        }
        .mini-btn.tel {
          background: #10b981;
          color: #ffffff;
          border: none;
          text-decoration: none;
        }
        .mini-btn.green-copy {
          background: #ffffff;
          color: #047857;
          border: 1px solid #6ee7b7;
        }

        /* Empty / Loading */
        .sd-state-box {
          text-align: center;
          padding: 64px 24px;
          background: #ffffff;
          border-radius: 20px;
          border: 1px dashed #cbd5e1;
          color: #64748b;
        }
        .empty-publish-btn {
          margin-top: 16px;
          padding: 10px 22px;
          border-radius: 12px;
          border: none;
          background: linear-gradient(135deg, #2563eb, #1d4ed8);
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
        }

        /* Pagination */
        .sd-pagination {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 14px;
          margin-top: 8px;
        }
        .page-btn {
          padding: 8px 16px;
          border-radius: 10px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #1e293b;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .page-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .page-info {
          font-size: 13px;
          color: #64748b;
        }

        /* My Posts */
        .my-posts-wrap {
          background: #ffffff;
          border-radius: 20px;
          padding: 24px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 3px 12px rgba(0, 0, 0, 0.03);
        }
        .my-posts-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 20px;
          padding-bottom: 16px;
          border-bottom: 1px solid #f1f5f9;
        }
        .my-posts-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .my-post-card {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 18px;
          padding: 18px 20px;
          border-radius: 14px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          flex-wrap: wrap;
        }
        .my-post-main {
          flex: 1;
          min-width: 240px;
        }
        .my-post-badges {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 8px;
        }
        .status-pill {
          font-size: 11.5px;
          font-weight: 700;
          padding: 2px 9px;
          border-radius: 9999px;
        }
        .my-post-title {
          font-size: 16px;
          font-weight: 800;
          color: #0f172a;
          margin: 0 0 6px;
          cursor: pointer;
        }
        .my-post-title:hover {
          color: #2563eb;
        }
        .my-post-desc {
          font-size: 13.5px;
          color: #475569;
          margin: 0;
          line-height: 1.6;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .reject-box {
          margin-top: 10px;
          padding: 9px 12px;
          border-radius: 8px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #b91c1c;
          font-size: 13px;
        }
        .my-post-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          align-items: center;
        }
        .my-act-btn {
          padding: 7px 13px;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #334155;
        }
        .my-act-btn.edit { color: #1d4ed8; border-color: #bfdbfe; background: #eff6ff; }
        .my-act-btn.close { color: #b45309; border-color: #fde68a; background: #fffbeb; }
        .my-act-btn.reopen { color: #047857; border-color: #a7f3d0; background: #ecfdf5; }
        .my-act-btn.del { color: #dc2626; border-color: #fecaca; background: #fef2f2; }

        /* Modals */
        .sd-modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.72);
          backdrop-filter: blur(8px);
          z-index: 9999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .sd-modal-overlay.top-layer {
          z-index: 10050;
        }
        .sd-modal-card {
          background: #ffffff;
          width: 100%;
          border-radius: 22px;
          overflow: hidden;
          max-height: 90vh;
          display: flex;
          flex-direction: column;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.35);
        }
        .sd-modal-card.detail { max-width: 620px; }
        .sd-modal-card.publish { max-width: 680px; }
        .sd-modal-card.admin-contact { max-width: 480px; }

        .sd-modal-header {
          padding: 24px 26px 20px;
          color: #ffffff;
          position: relative;
        }
        .sd-modal-header.supply {
          background: linear-gradient(135deg, #064e3b 0%, #059669 100%);
        }
        .sd-modal-header.demand {
          background: linear-gradient(135deg, #78350f 0%, #d97706 100%);
        }
        .sd-modal-header.publish {
          background: linear-gradient(135deg, #0b1a30 0%, #1d4ed8 100%);
        }
        .sd-modal-header.admin-contact-head {
          background: linear-gradient(135deg, #0b1a30 0%, #163664 60%, #047857 100%);
        }
        .sd-modal-close {
          position: absolute;
          top: 16px;
          right: 16px;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          border: none;
          background: rgba(255, 255, 255, 0.18);
          color: #ffffff;
          font-size: 16px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .sd-modal-close:hover { background: rgba(255, 255, 255, 0.32); }

        .modal-type-chip {
          background: rgba(255, 255, 255, 0.22);
          padding: 3px 10px;
          border-radius: 9999px;
          font-size: 12px;
          font-weight: 800;
        }
        .modal-cat-chip {
          background: rgba(0, 0, 0, 0.22);
          padding: 3px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
        }
        .modal-budget-chip {
          background: #fef08a;
          color: #854d0e;
          padding: 3px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 800;
        }
        .sd-modal-title {
          font-size: 20px;
          font-weight: 900;
          line-height: 1.4;
          margin: 0;
          padding-right: 28px;
        }
        .sd-modal-submeta {
          margin-top: 10px;
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          font-size: 12.5px;
          color: rgba(255, 255, 255, 0.88);
        }

        .sd-modal-body {
          padding: 22px 24px 26px;
          overflow-y: auto;
          background: #f8fafc;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .detail-block {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          padding: 16px 18px;
        }
        .detail-block-title {
          font-size: 13.5px;
          font-weight: 800;
          color: #1e3a8a;
          margin-bottom: 10px;
          padding-bottom: 8px;
          border-bottom: 1px dashed #e2e8f0;
        }
        .detail-desc-text {
          font-size: 14.5px;
          color: #334155;
          line-height: 1.8;
          white-space: pre-wrap;
          word-break: break-word;
        }

        /* Official Admin Matchmaking CTA in Detail Modal */
        .admin-bridge-box {
          background: linear-gradient(135deg, #ecfdf5 0%, #eff6ff 100%);
          border: 1.5px solid #6ee7b7;
          border-radius: 16px;
          padding: 20px;
          text-align: center;
        }
        .bridge-badge {
          display: inline-block;
          background: #065f46;
          color: #d1fae5;
          font-size: 12px;
          font-weight: 800;
          padding: 4px 12px;
          border-radius: 9999px;
          margin-bottom: 10px;
        }
        .bridge-title {
          font-size: 17px;
          font-weight: 800;
          color: #0f172a;
          margin: 0 0 8px;
        }
        .bridge-desc {
          font-size: 13.5px;
          color: #475569;
          line-height: 1.65;
          margin: 0 0 16px;
        }
        .bridge-cta-btn {
          width: 100%;
          max-width: 340px;
          padding: 12px 22px;
          border-radius: 12px;
          border: none;
          background: linear-gradient(135deg, #059669 0%, #047857 100%);
          color: #ffffff;
          font-size: 14.5px;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(5, 150, 105, 0.3);
          transition: all 0.2s;
        }
        .bridge-cta-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 22px rgba(5, 150, 105, 0.4);
        }

        /* Admin / Owner Private Info Box */
        .admin-private-box {
          background: #fffbeb;
          border: 1.5px solid #fde68a;
          border-radius: 14px;
          padding: 15px 18px;
        }
        .admin-private-box :global(.alumni-card-link) {
          font-size: 12.5px;
          font-weight: 700;
          color: #2563eb;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          padding: 3px 10px;
          border-radius: 7px;
          text-decoration: none;
        }
        .contact-rows {
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .contact-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          font-size: 13.5px;
        }
        .contact-label {
          color: #92400e;
          font-weight: 600;
          font-size: 13px;
        }
        .contact-val-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .contact-val {
          font-weight: 800;
          color: #0f172a;
        }
        .mini-btn {
          padding: 3px 9px;
          border-radius: 6px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          border: 1px solid #fcd34d;
          background: #ffffff;
          color: #92400e;
        }

        /* Admin WeChat Contact Modal Body */
        .target-ref-box {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 12px 14px;
        }
        .target-ref-label {
          font-size: 11.5px;
          color: #64748b;
          font-weight: 700;
          margin-bottom: 5px;
        }
        .target-ref-title {
          font-size: 14.5px;
          font-weight: 800;
          color: #0f172a;
          line-height: 1.45;
        }
        .wechat-hero-box {
          background: linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 100%);
          border: 2px solid #34d399;
          border-radius: 16px;
          padding: 20px 18px;
          text-align: center;
        }
        .wechat-hero-label {
          font-size: 13px;
          font-weight: 800;
          color: #065f46;
          margin-bottom: 6px;
        }
        .wechat-hero-number {
          font-size: 28px;
          font-weight: 900;
          color: #047857;
          letter-spacing: 1.5px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          user-select: all;
          margin-bottom: 6px;
        }
        .wechat-hero-sub {
          font-size: 13px;
          color: #047857;
          font-weight: 600;
          margin-bottom: 16px;
        }
        .wechat-btn-group {
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .wechat-btn-primary {
          width: 100%;
          padding: 12px 16px;
          border-radius: 11px;
          border: none;
          background: linear-gradient(135deg, #07c160 0%, #059669 100%);
          color: #ffffff;
          font-size: 14.5px;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(5, 150, 105, 0.3);
        }
        .wechat-btn-secondary {
          width: 100%;
          padding: 10px 14px;
          border-radius: 11px;
          border: 1.5px solid #6ee7b7;
          background: #ffffff;
          color: #047857;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .steps-guide-box {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 14px 16px;
        }
        .steps-guide-title {
          font-size: 13px;
          font-weight: 800;
          color: #1e3a8a;
          margin-bottom: 8px;
        }
        .steps-guide-list {
          padding-left: 18px;
          font-size: 13px;
          color: #475569;
          line-height: 1.75;
          margin: 0;
        }
        .steps-guide-list strong {
          color: #0f172a;
        }

        /* Publish Form */
        .form-group { margin-bottom: 14px; }
        .form-label {
          display: block;
          font-size: 13.5px;
          font-weight: 700;
          color: #1e293b;
          margin-bottom: 6px;
        }
        .form-input, .form-textarea {
          width: 100%;
          padding: 10px 13px;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          font-size: 14px;
          color: #0f172a;
          background: #ffffff;
          outline: none;
          font-family: inherit;
        }
        .form-input:focus, .form-textarea:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
        }
        .form-row-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        .type-selector-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .type-select-btn {
          text-align: left;
          padding: 12px 14px;
          border-radius: 12px;
          border: 2px solid #e2e8f0;
          background: #ffffff;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .type-select-btn strong { font-size: 14.5px; color: #0f172a; }
        .type-select-btn span { font-size: 12px; color: #64748b; }
        .type-select-btn.supply.active {
          border-color: #10b981;
          background: #ecfdf5;
        }
        .type-select-btn.supply.active strong { color: #047857; }
        .type-select-btn.demand.active {
          border-color: #f59e0b;
          background: #fffbeb;
        }
        .type-select-btn.demand.active strong { color: #b45309; }

        .preset-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }
        .preset-tag-btn {
          padding: 5px 11px;
          border-radius: 9999px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .preset-tag-btn.selected {
          background: #2563eb;
          color: #ffffff;
          border-color: #2563eb;
        }
        .add-tag-btn {
          padding: 0 16px;
          border-radius: 10px;
          border: 1px solid #bfdbfe;
          background: #eff6ff;
          color: #1d4ed8;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .contact-form-box {
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 14px;
          padding: 14px 16px;
        }
        .contact-form-title {
          font-size: 13px;
          font-weight: 700;
          color: #1e3a8a;
          margin-bottom: 12px;
        }
        .audit-notice-box {
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          border-radius: 10px;
          padding: 11px 14px;
          font-size: 13px;
          color: #1e40af;
          line-height: 1.5;
        }
        .form-error {
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #dc2626;
          padding: 10px 14px;
          border-radius: 10px;
          font-size: 13.5px;
          font-weight: 600;
        }
        .form-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-top: 4px;
        }
        .btn-cancel {
          padding: 11px 20px;
          border-radius: 10px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
        }
        .btn-submit {
          padding: 11px 24px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #2563eb, #1d4ed8);
          color: #ffffff;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
        }
        .btn-submit:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .sd-toast {
          position: fixed;
          bottom: 32px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(15, 23, 42, 0.92);
          color: #ffffff;
          padding: 11px 24px;
          border-radius: 9999px;
          font-size: 13.5px;
          font-weight: 600;
          z-index: 100000;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
        }

        @media (max-width: 720px) {
          .sd-hero { padding: 22px 18px; }
          .sd-hero-title { font-size: 23px; }
          .sd-hero-actions { width: 100%; flex-direction: row; }
          .hero-btn-primary, .hero-btn-secondary { flex: 1; padding: 10px 12px; font-size: 13.5px; }
          .sd-grid { grid-template-columns: 1fr; }
          .form-row-2, .type-selector-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
