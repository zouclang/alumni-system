'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AlumniForm from '@/components/AlumniForm';
import MatchmakingDetailModal from '@/components/MatchmakingDetailModal';
import SupplyDemandImageUploader from '@/components/SupplyDemandImageUploader';
import {
  ADMIN_CONTACT_WECHAT,
  SUPPLY_DEMAND_CATEGORIES,
  PRESET_SUPPLY_TAGS,
  PRESET_DEMAND_TAGS,
} from '@/lib/supply-demand';

export default function PermissionsPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'REGISTRATION' | 'CONTACT' | 'CORRECTION' | 'MATCHMAKING' | 'SUPPLY_DEMAND'>('REGISTRATION');
  const [contactRequests, setContactRequests] = useState<any[]>([]);
  const [correctionRequests, setCorrectionRequests] = useState<any[]>([]);
  const [rejectingRequest, setRejectingRequest] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [hasAutoSwitched, setHasAutoSwitched] = useState(false);
  const [pendingCounts, setPendingCounts] = useState({ registration: 0, contact: 0, correction: 0, matchmaking: 0, supplyDemand: 0 });
  const processedIdsRef = useRef<Set<string>>(new Set());

  // Supply & Demand admin state
  const [sdSubTab, setSdSubTab] = useState<'PENDING' | 'APPROVED' | 'HISTORY'>('PENDING');
  const [sdTypeFilter, setSdTypeFilter] = useState<'' | 'SUPPLY' | 'DEMAND'>('');
  const [sdPosts, setSdPosts] = useState<any[]>([]);
  const [sdCounts, setSdCounts] = useState({ pending: 0, approved: 0, history: 0 });
  const [sdActionLoading, setSdActionLoading] = useState(false);
  const [sdRejectModal, setSdRejectModal] = useState<any>(null);
  const [sdRejectReason, setSdRejectReason] = useState('');
  const [sdAdminContacts, setSdAdminContacts] = useState<Record<number, string>>({});
  const [sdSavedContactId, setSdSavedContactId] = useState<number | null>(null);
  const [sdEditingPost, setSdEditingPost] = useState<any>(null);
  const [sdEditForm, setSdEditForm] = useState({
    type: 'SUPPLY',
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
  const [sdEditCustomTag, setSdEditCustomTag] = useState('');
  const [sdLightboxImg, setSdLightboxImg] = useState<string | null>(null);

  // Matchmaking admin state
  const [mmSubTab, setMmSubTab] = useState<'pending' | 'approved'>('pending');
  const [mmPendingList, setMmPendingList] = useState<any[]>([]);
  const [mmApprovedList, setMmApprovedList] = useState<any[]>([]);
  const [mmActionLoading, setMmActionLoading] = useState(false);
  const [mmRejectModal, setMmRejectModal] = useState<any>(null);
  const [mmRejectReason, setMmRejectReason] = useState('');
  const [viewingMmAlumniId, setViewingMmAlumniId] = useState<number | null>(null);
  
  const formatDateTime = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      const isoStr = dateStr.includes(' ') && !dateStr.includes('Z') && !dateStr.includes('+')
        ? dateStr.replace(' ', 'T') + 'Z' 
        : dateStr.includes('T') && !dateStr.includes('Z') && !dateStr.includes('+')
          ? dateStr + 'Z'
          : dateStr;
      const d = new Date(isoStr);
      return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) {
      return dateStr;
    }
  };

  const formatYear = (y: any) => {
    if (!y) return '';
    const s = String(y).trim();
    const m = s.match(/^(19\d\d|20\d\d)\d?$/);
    if (m) return m[1];
    return s;
  };

  useEffect(() => {
    fetch('/api/auth/me')
      .then(res => res.json())
      .then(data => {
        if (!data.authenticated || data.user?.role !== 'ADMIN') {
          router.replace('/admin');
        } else {
          fetchAll();
        }
      })
      .catch(() => router.replace('/admin'));
  }, []);

  useEffect(() => {
    if (!hasAutoSwitched && loading === false) {
      if (users.length === 0) {
        if (contactRequests.length > 0) {
          setActiveTab('CONTACT');
          setHasAutoSwitched(true);
        } else if (correctionRequests.length > 0) {
          setActiveTab('CORRECTION');
          setHasAutoSwitched(true);
        }
      } else {
        setHasAutoSwitched(true); // Don't switch if we have registrations
      }
    }
  }, [users, contactRequests, correctionRequests, loading, hasAutoSwitched]);

  // Refetch active tab if it's not the initial load or user manually switched
  useEffect(() => {
    if (activeTab === 'CONTACT' && contactRequests.length === 0 && !loading) fetchContactRequests();
    if (activeTab === 'CORRECTION' && correctionRequests.length === 0 && !loading) fetchCorrectionRequests();
  }, [activeTab]);

  const fetchAll = async () => {
    setLoading(true);
    await Promise.all([
      fetchUsers(true),
      fetchContactRequests(true),
      fetchCorrectionRequests(true),
      fetchPendingCounts()
    ]);
    setLoading(false);
  };

  const fetchPendingCounts = async () => {
    try {
      const res = await fetch(`/api/admin/users/pending-count?detail=1&t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setPendingCounts({
          registration: data.registration || 0,
          contact: data.contact || 0,
          correction: data.correction || 0,
          matchmaking: data.matchmaking || 0,
          supplyDemand: data.supplyDemand || 0,
        });
        window.dispatchEvent(new Event('pendingCountUpdate'));
      }
    } catch (err) {}
  };

  const fetchSdData = async (status: 'PENDING' | 'APPROVED' | 'HISTORY' = sdSubTab, type: '' | 'SUPPLY' | 'DEMAND' = sdTypeFilter) => {
    try {
      const params = new URLSearchParams({ status, ...(type ? { type } : {}) });
      const res = await fetch(`/api/admin/supply-demand?${params}&t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const list = data.posts || [];
        setSdPosts(list);
        const contactMap: Record<number, string> = {};
        list.forEach((p: any) => {
          contactMap[p.id] = p.admin_contact || '13913536653';
        });
        setSdAdminContacts(contactMap);
        if (data.counts) setSdCounts(data.counts);
      }
    } catch {}
  };

  const handleSdAction = async (id: number, action: 'approve' | 'reject' | 'close' | 'reopen', reject_reason?: string) => {
    setSdActionLoading(true);
    try {
      const payload: any = { id, action, reject_reason };
      if ((action === 'approve' || action === 'reopen') && sdAdminContacts[id] !== undefined) {
        payload.admin_contact = sdAdminContacts[id];
      }
      const res = await fetch('/api/admin/supply-demand', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSdRejectModal(null);
        setSdRejectReason('');
        await Promise.all([fetchSdData(sdSubTab, sdTypeFilter), fetchPendingCounts()]);
      } else {
        const d = await res.json();
        alert(d.error || '操作失败');
      }
    } catch {
      alert('网络错误，请重试');
    } finally {
      setSdActionLoading(false);
    }
  };

  const handleSdSaveAdminContact = async (id: number) => {
    setSdActionLoading(true);
    try {
      const nextVal = (sdAdminContacts[id] || '').trim() || '13913536653';
      const res = await fetch('/api/admin/supply-demand', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'update_admin_contact', admin_contact: nextVal }),
      });
      if (res.ok) {
        const data = await res.json();
        const saved = data.admin_contact || nextVal;
        setSdAdminContacts((prev) => ({ ...prev, [id]: saved }));
        setSdPosts((prev) => prev.map((p) => (p.id === id ? { ...p, admin_contact: saved } : p)));
        setSdSavedContactId(id);
        setTimeout(() => setSdSavedContactId((cur) => (cur === id ? null : cur)), 2000);
      } else {
        const d = await res.json();
        alert(d.error || '保存失败');
      }
    } catch {
      alert('网络错误，请重试');
    } finally {
      setSdActionLoading(false);
    }
  };

  const handleSdTogglePublic = async (item: any) => {
    setSdActionLoading(true);
    try {
      const nextPublic = !Boolean(item.is_contact_public);
      const res = await fetch('/api/admin/supply-demand', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, action: 'toggle_public', is_contact_public: nextPublic }),
      });
      if (res.ok) {
        setSdPosts((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, is_contact_public: nextPublic ? 1 : 0 } : p))
        );
      } else {
        const d = await res.json();
        alert(d.error || '操作失败');
      }
    } catch {
      alert('网络错误，请重试');
    } finally {
      setSdActionLoading(false);
    }
  };

  const openSdEditModal = (item: any) => {
    setSdEditingPost(item);
    setSdEditCustomTag('');
    setSdEditForm({
      type: item.type || 'SUPPLY',
      title: item.title || '',
      category: item.category || SUPPLY_DEMAND_CATEGORIES[0],
      company_name: item.company_name || '',
      location: item.location || '苏州',
      budget_or_price: item.budget_or_price || '',
      description: item.description || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      images: Array.isArray(item.images) ? item.images : [],
      contact_name: item.contact_name || '',
      contact_phone: item.contact_phone || '',
      contact_wechat: item.contact_wechat || '',
      contact_email: item.contact_email || '',
      admin_contact: sdAdminContacts[item.id] ?? item.admin_contact ?? ADMIN_CONTACT_WECHAT,
      is_contact_public: Boolean(item.is_contact_public),
    });
  };

  const handleSdSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sdEditingPost) return;
    setSdActionLoading(true);
    try {
      const res = await fetch('/api/admin/supply-demand', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sdEditingPost.id,
          action: 'edit',
          ...sdEditForm,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSdEditingPost(null);
        await fetchSdData(sdSubTab, sdTypeFilter);
      } else {
        alert(data.error || '保存失败');
      }
    } catch {
      alert('网络错误，请重试');
    } finally {
      setSdActionLoading(false);
    }
  };

  const handleSdDelete = async (id: number, title: string) => {
    if (!confirm(`确认永久删除供需信息「${title}」吗？此操作不可撤销。`)) return;
    setSdActionLoading(true);
    try {
      const res = await fetch('/api/admin/supply-demand', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        await Promise.all([fetchSdData(sdSubTab, sdTypeFilter), fetchPendingCounts()]);
      } else {
        alert('删除失败');
      }
    } catch {
      alert('网络错误');
    } finally {
      setSdActionLoading(false);
    }
  };

  const fetchMmData = async (tab: 'pending' | 'approved' = 'pending') => {
    try {
      const res = await fetch(`/api/admin/matchmaking?tab=${tab}`);
      const data = await res.json();
      if (tab === 'pending') setMmPendingList(data.applications || []);
      else setMmApprovedList(data.members || []);
    } catch {}
  };

  const handleMmAction = async (action: 'approve' | 'reject', alumni_id: number, reject_reason?: string) => {
    setMmActionLoading(true);
    const res = await fetch('/api/admin/matchmaking', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ action, alumni_id, reject_reason }),
    });
    if (res.ok) { fetchMmData('pending'); fetchPendingCounts(); setMmRejectModal(null); setMmRejectReason(''); }
    else { const d = await res.json(); alert(d.error || '操作失败'); }
    setMmActionLoading(false);
  };

  const handleMmRemove = async (alumni_id: number, name: string) => {
    if (!confirm(`确认将「${name}」移出喜结连理板块？移出后其信息将不再参与匹配。`)) return;
    setMmActionLoading(true);
    const res = await fetch('/api/admin/matchmaking', {
      method: 'DELETE', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ alumni_id }),
    });
    if (res.ok) { fetchMmData('approved'); fetchPendingCounts(); }
    else { const d = await res.json(); alert(d.error || '操作失败'); }
    setMmActionLoading(false);
  };

  const fetchUsers = async (skipLoading = false) => {
    if (!skipLoading) setLoading(true);
    try {
      const res = await fetch(`/api/admin/users?status=PENDING&t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      // Filter out ADMIN users and already-processed IDs to prevent reappearance on stale refetch
      const filtered = (data as any[]).filter((u: any) => 
        u.role !== 'ADMIN' && 
        !processedIdsRef.current.has(`REG-${String(u.id)}`) &&
        !processedIdsRef.current.has(`REG-${String(u.user_id)}`) &&
        !processedIdsRef.current.has(`REG-${String(u.alumni_id)}`)
      );
      setUsers(filtered);
    } catch (err) {
      setError('无法加载用户列表');
    } finally {
      if (!skipLoading) setLoading(false);
    }
  };

  const fetchContactRequests = async (skipLoading = false) => {
    try {
      const res = await fetch(`/api/contact-requests?status=PENDING&t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      const filtered = data.filter((r: any) => !processedIdsRef.current.has(`CON-${String(r.id)}`));
      setContactRequests(filtered);
    } catch (err) {
      setError('无法加载对接申请');
    }
  };

  const fetchCorrectionRequests = async (skipLoading = false) => {
    try {
      const res = await fetch(`/api/corrections?status=PENDING&t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      const filtered = data.filter((r: any) => !processedIdsRef.current.has(`COR-${String(r.id)}`));
      setCorrectionRequests(filtered);
    } catch (err) {
      setError('无法加载纠正申请');
    }
  };

  const handleStatusUpdate = async (userId: number | string, status: string) => {
    const sId = String(userId);
    let removedUser: any = null;

    // 1. Instant optimistic UI update (0ms delay)
    processedIdsRef.current.add(`REG-${sId}`);
    setUsers(prev => {
      removedUser = prev.find(u => String(u.id) === sId || String(u.user_id) === sId || String(u.alumni_id) === sId);
      if (removedUser) {
        if (removedUser.id) processedIdsRef.current.add(`REG-${String(removedUser.id)}`);
        if (removedUser.user_id) processedIdsRef.current.add(`REG-${String(removedUser.user_id)}`);
        if (removedUser.alumni_id) processedIdsRef.current.add(`REG-${String(removedUser.alumni_id)}`);
      }
      return prev.filter(u => 
        String(u.id) !== sId && 
        String(u.user_id) !== sId && 
        String(u.alumni_id) !== sId
      );
    });

    setPendingCounts(prev => ({
      ...prev,
      registration: Math.max(0, prev.registration - 1)
    }));

    window.dispatchEvent(new Event('pendingCountUpdate'));

    // 2. Background API call
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: Number(userId), status }),
      });
      if (res.ok) {
        setTimeout(() => {
          fetchUsers(true);
          fetchPendingCounts();
        }, 1000);
      } else {
        if (removedUser) setUsers(prev => [removedUser, ...prev]);
        alert('操作失败');
      }
    } catch (err) {
      if (removedUser) setUsers(prev => [removedUser, ...prev]);
      alert('操作失败');
    }
  };

  const handleContactAudit = async (requestId: number | string, status: string, remark?: string) => {
    const sId = String(requestId);
    let removedReq: any = null;

    // Instant optimistic UI update
    processedIdsRef.current.add(`CON-${sId}`);
    setContactRequests(prev => {
      removedReq = prev.find(req => String(req.id) === sId);
      return prev.filter(req => String(req.id) !== sId);
    });

    setPendingCounts(prev => ({
      ...prev,
      contact: Math.max(0, prev.contact - 1)
    }));

    window.dispatchEvent(new Event('pendingCountUpdate'));

    try {
      const res = await fetch(`/api/contact-requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, adminRemark: remark }),
      });
      if (res.ok) {
        setTimeout(() => {
          fetchContactRequests(true);
          fetchPendingCounts();
        }, 1000);
        setRejectingRequest(null);
        setRejectReason('');
      } else {
        if (removedReq) setContactRequests(prev => [removedReq, ...prev]);
        alert('审核失败');
      }
    } catch (err) {
      if (removedReq) setContactRequests(prev => [removedReq, ...prev]);
      alert('操作失败');
    }
  };

  const handleCorrectionAudit = async (requestId: number | string, status: string, remark?: string) => {
    const sId = String(requestId);
    let removedReq: any = null;

    // Instant optimistic UI update
    processedIdsRef.current.add(`COR-${sId}`);
    setCorrectionRequests(prev => {
      removedReq = prev.find(req => String(req.id) === sId);
      return prev.filter(req => String(req.id) !== sId);
    });

    setPendingCounts(prev => ({
      ...prev,
      correction: Math.max(0, prev.correction - 1)
    }));

    window.dispatchEvent(new Event('pendingCountUpdate'));

    try {
      const res = await fetch(`/api/corrections/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, adminRemark: remark }),
      });
      if (res.ok) {
        setTimeout(() => {
          fetchCorrectionRequests(true);
          fetchPendingCounts();
        }, 1000);
        setRejectingRequest(null);
        setRejectReason('');
      } else {
        if (removedReq) setCorrectionRequests(prev => [removedReq, ...prev]);
        alert('审核失败');
      }
    } catch (err) {
      if (removedReq) setCorrectionRequests(prev => [removedReq, ...prev]);
      alert('操作失败');
    }
  };

  const handleRemoveCouncil = async (userId: number) => {
    if (!confirm('确定移除该理事会员权限吗？这也会清除其校友记录中的职务信息。')) return;
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, removeCouncil: true }),
      });
      if (res.ok) fetchUsers();
    } catch (err) {
      alert('操作失败');
    }
  };

  // users state now directly contains only pending non-admin registrations (filtered at fetch time)
  const pendingUsers = users;
  
  return (
    <div className="permissions-page">
      <div className="page-header">
        <div>
          <h1>🔐 审核管理</h1>
          <p>管理校友注册申请、对接需求、资料纠正及成员权限</p>
        </div>
      </div>

      <div className="tabs">
        <button 
          className={`tab-btn ${activeTab === 'REGISTRATION' ? 'active' : ''}`}
          onClick={() => setActiveTab('REGISTRATION')}
        >
          <span>注册审核</span>
          <span className="count-badge">{pendingCounts.registration}</span>
        </button>
        <button 
          className={`tab-btn ${activeTab === 'CONTACT' ? 'active' : ''}`}
          onClick={() => setActiveTab('CONTACT')}
        >
          <span>对接审核</span>
          <span className="count-badge">{pendingCounts.contact}</span>
        </button>
        <button 
          className={`tab-btn ${activeTab === 'CORRECTION' ? 'active' : ''}`}
          onClick={() => setActiveTab('CORRECTION')}
        >
          <span>信息纠正</span>
          <span className="count-badge">{pendingCounts.correction}</span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'MATCHMAKING' ? 'active' : ''}`}
          onClick={() => { setActiveTab('MATCHMAKING'); fetchMmData(mmSubTab); }}
        >
          <span>💞 喜结连理</span>
          {pendingCounts.matchmaking > 0 && <span className="count-badge">{pendingCounts.matchmaking}</span>}
        </button>
        <button
          className={`tab-btn ${activeTab === 'SUPPLY_DEMAND' ? 'active' : ''}`}
          onClick={() => { setActiveTab('SUPPLY_DEMAND'); fetchSdData(sdSubTab, sdTypeFilter); }}
        >
          <span>🔗 供需审核</span>
          <span className="count-badge">{pendingCounts.supplyDemand}</span>
        </button>
      </div>

      {error && <div className="error-msg">{error}</div>}

      {activeTab === 'REGISTRATION' && (
        <div className="section">
          <h2 className="section-title">待审核注册申请 ({pendingUsers.length})</h2>
          {pendingUsers.length === 0 ? (
            <p className="empty-msg">暂时没有待审核的注册请求</p>
          ) : (
            <div className="user-grid">
              {pendingUsers.map(u => (
                <div key={u.id} className="user-card pending">
                  <div className="user-info" style={{ flex: 1 }}>
                    <div className="user-main">
                      <span className="user-name-link" onClick={() => setSelectedUser(u)}>
                        {u.name || u.username}
                      </span>
                      <span className="status-badge pending">待审核</span>
                    </div>
                    <div className="user-sub">
                      {u.college || '未填写学院'} · {u.enrollment_year ? `${formatYear(u.enrollment_year)}级` : '未填写年级'}
                    </div>
                    <div className="user-time">申请时间: {formatDateTime(u.created_at)}</div>
                  </div>
                  <div className="user-actions">
                    <button onClick={() => handleStatusUpdate(u.id, 'APPROVED')} className="action-btn approve">批准</button>
                    <button onClick={() => handleStatusUpdate(u.id, 'REJECTED')} className="action-btn reject">拒绝</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'CONTACT' && (
        <div className="section">
          <h2 className="section-title">待审核对接申请 ({contactRequests.length})</h2>
          {contactRequests.length === 0 ? (
            <p className="empty-msg">暂时没有待审核的对接申请</p>
          ) : (
            <div className="user-grid">
              {contactRequests.map(req => (
                <div key={req.id} className="user-card contact">
                  <div className="user-info" style={{ flex: 1 }}>
                    <div className="user-main" style={{ marginBottom: '8px' }}>
                      <span className="requester-name">
                        {req.requester_real_name || req.requester_username}
                      </span>
                      <span style={{ margin: '0 8px', color: '#94a3b8' }}>➔</span>
                      <span className="target-name" style={{ color: '#60a5fa', fontWeight: 700 }}>{req.target_name}</span>
                    </div>
                    <div className="reason-box">
                      <span className="reason-label">对接理由：</span>
                      {req.reason}
                    </div>
                    <div className="user-time" style={{ marginTop: '8px' }}>提交时间: {formatDateTime(req.created_at)}</div>
                  </div>
                  <div className="user-actions" style={{ marginLeft: '20px' }}>
                    <button onClick={() => handleContactAudit(req.id, 'APPROVED')} className="action-btn approve">通过</button>
                    <button onClick={() => setRejectingRequest(req)} className="action-btn reject">拒绝</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'CORRECTION' && (
        <div className="section">
          <h2 className="section-title">待审核资料纠正 ({correctionRequests.length})</h2>
          {correctionRequests.length === 0 ? (
            <p className="empty-msg">暂时没有待审核的资料纠正申请</p>
          ) : (
            <div className="user-grid">
              {correctionRequests.map(req => (
                <div key={req.id} className="user-card correction">
                  <div className="user-info" style={{ flex: 1 }}>
                    <div className="user-main" style={{ marginBottom: '8px' }}>
                      <span className="requester-name">
                        {req.requester_real_name || req.requester_username}
                      </span>
                      <span style={{ margin: '0 8px', color: '#94a3b8' }}>纠正</span>
                      <span className="target-name" style={{ color: '#60a5fa', fontWeight: 700 }}>{req.target_name}</span>
                    </div>
                    <div className="reason-box">
                      <span className="reason-label">纠正内容：</span>
                      {req.content}
                    </div>
                    <div className="user-time" style={{ marginTop: '8px' }}>提交时间: {formatDateTime(req.created_at)}</div>
                  </div>
                  <div className="user-actions" style={{ marginLeft: '20px' }}>
                    <button onClick={() => handleCorrectionAudit(req.id, 'APPROVED')} className="action-btn approve">通过</button>
                    <button onClick={() => setRejectingRequest(req)} className="action-btn reject">拒绝</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Matchmaking Tab Content */}
      {activeTab === 'MATCHMAKING' && (
        <div className="section">
          <h2 className="section-title">💞 喜结连理管理</h2>
          {/* Sub-tabs */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
            <button 
              onClick={() => { setMmSubTab('pending'); fetchMmData('pending'); }} 
              style={{ 
                padding: '8px 20px', 
                borderRadius: '12px', 
                border: '1px solid ' + (mmSubTab === 'pending' ? '#ef4444' : 'rgba(255,255,255,0.12)'),
                background: mmSubTab === 'pending' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.05)', 
                color: mmSubTab === 'pending' ? '#fca5a5' : '#94a3b8', 
                cursor: 'pointer', 
                fontWeight: 700, 
                fontSize: '14px',
                transition: 'all 0.2s'
              }}
            >
              待审核申请 ({mmPendingList.length})
            </button>
            <button 
              onClick={() => { setMmSubTab('approved'); fetchMmData('approved'); }} 
              style={{ 
                padding: '8px 20px', 
                borderRadius: '12px', 
                border: '1px solid ' + (mmSubTab === 'approved' ? '#ef4444' : 'rgba(255,255,255,0.12)'),
                background: mmSubTab === 'approved' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.05)', 
                color: mmSubTab === 'approved' ? '#fca5a5' : '#94a3b8', 
                cursor: 'pointer', 
                fontWeight: 700, 
                fontSize: '14px',
                transition: 'all 0.2s'
              }}
            >
              已通过成员 ({mmApprovedList.length})
            </button>
          </div>

          {/* Pending sub-tab */}
          {mmSubTab === 'pending' && (
            mmPendingList.length === 0 ? (
              <p className="empty-msg">暂时没有待审核的喜结连理申请</p>
            ) : (
              <div className="user-grid">
                {mmPendingList.map(item => (
                  <div key={item.id} className="user-card pending">
                    <div className="user-info" style={{ flex: 1 }}>
                      <div className="user-main">
                        <span 
                          className="user-name-link" 
                          onClick={() => setViewingMmAlumniId(item.alumni_id || item.id)}
                          title="点击查看喜结连理相亲档案与择偶标准"
                        >
                          {item.name}
                        </span>
                        <span className="status-badge pending">待审核</span>
                      </div>
                      <div className="user-sub">
                        {item.college || '未填写学院'} · {item.enrollment_year ? `${formatYear(item.enrollment_year)}级` : '未填写年级'}
                        {item.gender ? ` · ${item.gender === 'M' ? '男' : item.gender === 'F' ? '女' : item.gender}` : ''}
                      </div>
                      <div style={{ marginTop: '8px', fontSize: '13px', display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ 
                          color: '#34d399', 
                          fontWeight: 600, 
                          background: 'rgba(16, 185, 129, 0.15)', 
                          padding: '3px 10px', 
                          borderRadius: '8px', 
                          border: '1px solid rgba(16, 185, 129, 0.3)' 
                        }}>
                          💬 微信号: <strong>{item.wechat_id || '未填写'}</strong>
                        </span>
                        {item.phone && (
                          <span style={{ color: '#93c5fd', fontSize: '13px' }}>
                            📱 手机: {item.phone}
                          </span>
                        )}
                      </div>
                      <div className="user-time" style={{ marginTop: '8px' }}>申请时间: {formatDateTime(item.created_at)}</div>
                    </div>
                    <div className="user-actions" style={{ marginLeft: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setViewingMmAlumniId(item.alumni_id || item.id)}
                        className="action-btn"
                        style={{ background: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.35)' }}
                        title="查看个人自身条件与期望择偶标准（只读）"
                      >
                        🔍 相亲档案
                      </button>
                      <button 
                        onClick={() => handleMmAction('approve', item.alumni_id)} 
                        disabled={mmActionLoading} 
                        className="action-btn approve"
                      >
                        批准入驻
                      </button>
                      <button 
                        onClick={() => setMmRejectModal(item)} 
                        disabled={mmActionLoading} 
                        className="action-btn reject"
                      >
                        拒绝
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Approved sub-tab */}
          {mmSubTab === 'approved' && (
            mmApprovedList.length === 0 ? (
              <p className="empty-msg">暂时没有已通过的喜结连理成员</p>
            ) : (
              <div className="user-grid">
                {mmApprovedList.map(item => (
                  <div key={item.id} className="user-card" style={{ borderLeft: '4px solid #10b981' }}>
                    <div className="user-info" style={{ flex: 1 }}>
                      <div className="user-main">
                        <span 
                          className="user-name-link" 
                          onClick={() => setViewingMmAlumniId(item.alumni_id || item.id)}
                          title="点击查看喜结连理相亲档案与择偶标准"
                        >
                          {item.name}
                        </span>
                        <span style={{ 
                          fontSize: '11px', 
                          padding: '3px 8px', 
                          borderRadius: '6px', 
                          fontWeight: 700, 
                          background: item.profile_completed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                          color: item.profile_completed ? '#34d399' : '#fbbf24',
                          border: '1px solid ' + (item.profile_completed ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)')
                        }}>
                          {item.profile_completed ? '✅ 择偶条件已完善' : '⚠️ 尚未完善条件'}
                        </span>
                      </div>
                      <div className="user-sub">
                        {item.college || '未填写学院'} · {item.enrollment_year ? `${formatYear(item.enrollment_year)}级` : '未填写年级'}
                        {item.gender ? ` · ${item.gender === 'M' ? '男' : item.gender === 'F' ? '女' : item.gender}` : ''}
                      </div>
                      <div style={{ marginTop: '8px', fontSize: '13px', display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ 
                          color: '#34d399', 
                          fontWeight: 600, 
                          background: 'rgba(16, 185, 129, 0.15)', 
                          padding: '3px 10px', 
                          borderRadius: '8px' 
                        }}>
                          💬 微信号: {item.wechat_id || '未填写'}
                        </span>
                        {item.phone && (
                          <span style={{ color: '#93c5fd' }}>
                            📱 手机: {item.phone}
                          </span>
                        )}
                      </div>
                      <div className="user-time" style={{ marginTop: '8px' }}>入驻时间: {formatDateTime(item.approved_at)}</div>
                    </div>
                    <div className="user-actions" style={{ marginLeft: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setViewingMmAlumniId(item.alumni_id || item.id)}
                        className="action-btn"
                        style={{ background: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.35)' }}
                        title="查看个人自身条件与期望择偶标准（只读）"
                      >
                        🔍 相亲档案
                      </button>
                      <button 
                        onClick={() => handleMmRemove(item.alumni_id, item.name)} 
                        disabled={mmActionLoading} 
                        className="action-btn reject"
                        title="移出后该校友不再参与匹配，可重新申请"
                      >
                        移出板块
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {/* Supply & Demand Audit Tab Content */}
      {activeTab === 'SUPPLY_DEMAND' && (
        <div className="section">
          <h2 className="section-title">🔗 连理供需汇审核与管理</h2>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                onClick={() => { setSdSubTab('PENDING'); fetchSdData('PENDING', sdTypeFilter); }}
                style={{
                  padding: '8px 18px', borderRadius: '12px', cursor: 'pointer', fontWeight: 700, fontSize: '14px',
                  border: '1px solid ' + (sdSubTab === 'PENDING' ? '#f59e0b' : 'rgba(255,255,255,0.12)'),
                  background: sdSubTab === 'PENDING' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(255,255,255,0.05)',
                  color: sdSubTab === 'PENDING' ? '#fcd34d' : '#94a3b8',
                }}
              >
                ⏳ 待审核 ({sdCounts.pending})
              </button>
              <button
                onClick={() => { setSdSubTab('APPROVED'); fetchSdData('APPROVED', sdTypeFilter); }}
                style={{
                  padding: '8px 18px', borderRadius: '12px', cursor: 'pointer', fontWeight: 700, fontSize: '14px',
                  border: '1px solid ' + (sdSubTab === 'APPROVED' ? '#10b981' : 'rgba(255,255,255,0.12)'),
                  background: sdSubTab === 'APPROVED' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.05)',
                  color: sdSubTab === 'APPROVED' ? '#6ee7b7' : '#94a3b8',
                }}
              >
                ✅ 已发布 ({sdCounts.approved})
              </button>
              <button
                onClick={() => { setSdSubTab('HISTORY'); fetchSdData('HISTORY', sdTypeFilter); }}
                style={{
                  padding: '8px 18px', borderRadius: '12px', cursor: 'pointer', fontWeight: 700, fontSize: '14px',
                  border: '1px solid ' + (sdSubTab === 'HISTORY' ? '#64748b' : 'rgba(255,255,255,0.12)'),
                  background: sdSubTab === 'HISTORY' ? 'rgba(148, 163, 184, 0.2)' : 'rgba(255,255,255,0.05)',
                  color: sdSubTab === 'HISTORY' ? '#e2e8f0' : '#94a3b8',
                }}
              >
                📁 已拒绝/已下架 ({sdCounts.history})
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {([['', '全部'], ['SUPPLY', '📦 仅供应'], ['DEMAND', '🔍 仅需求']] as const).map(([val, lbl]) => (
                <button
                  key={val || 'all'}
                  onClick={() => { setSdTypeFilter(val); fetchSdData(sdSubTab, val); }}
                  style={{
                    padding: '6px 14px', borderRadius: '10px', cursor: 'pointer', fontWeight: 600, fontSize: '13px',
                    border: '1px solid ' + (sdTypeFilter === val ? '#3b82f6' : 'rgba(255,255,255,0.12)'),
                    background: sdTypeFilter === val ? 'rgba(59, 130, 246, 0.25)' : 'rgba(255,255,255,0.04)',
                    color: sdTypeFilter === val ? '#93c5fd' : '#94a3b8',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {sdPosts.length === 0 ? (
            <p className="empty-msg">
              {sdSubTab === 'PENDING' ? '暂时没有待审核的供需信息' : sdSubTab === 'APPROVED' ? '暂无已发布的供需信息' : '暂无已拒绝或已下架记录'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {sdPosts.map((item) => {
                const isSupply = item.type === 'SUPPLY';
                return (
                  <div
                    key={item.id}
                    className="user-card"
                    style={{
                      alignItems: 'flex-start',
                      flexDirection: 'column',
                      gap: '14px',
                      borderLeft: `4px solid ${isSupply ? '#10b981' : '#f59e0b'}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1, minWidth: '280px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                          <span style={{
                            fontSize: '12px', fontWeight: 800, padding: '3px 10px', borderRadius: '9999px',
                            background: isSupply ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                            color: isSupply ? '#34d399' : '#fbbf24',
                            border: `1px solid ${isSupply ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
                          }}>
                            {isSupply ? '📦 供应' : '🔍 需求'}
                          </span>
                          <span style={{ fontSize: '12px', fontWeight: 800, padding: '3px 9px', borderRadius: '6px', background: 'rgba(251, 191, 36, 0.2)', color: '#fde68a', border: '1px solid rgba(251, 191, 36, 0.35)' }}>
                            编号 #{item.id}
                          </span>
                          <span style={{ fontSize: '12px', padding: '3px 9px', borderRadius: '6px', background: 'rgba(255,255,255,0.08)', color: '#cbd5e1' }}>
                            {item.category}
                          </span>
                          {item.budget_or_price && (
                            <span style={{ fontSize: '12px', padding: '3px 9px', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', fontWeight: 700 }}>
                              💰 {item.budget_or_price}
                            </span>
                          )}
                          <span style={{
                            fontSize: '11.5px', padding: '3px 9px', borderRadius: '6px', fontWeight: 700,
                            background: item.is_contact_public ? 'rgba(59, 130, 246, 0.22)' : 'rgba(148, 163, 184, 0.16)',
                            color: item.is_contact_public ? '#93c5fd' : '#cbd5e1',
                            border: `1px solid ${item.is_contact_public ? 'rgba(59, 130, 246, 0.45)' : 'rgba(148, 163, 184, 0.25)'}`,
                          }}>
                            {item.is_contact_public ? '👁️ 已对注册会员公开详情' : '🛡️ 隐私模式（管理员拉群对接）'}
                          </span>
                          {item.status === 'REJECTED' && <span className="status-badge rejected">已拒绝</span>}
                          {item.status === 'CLOSED' && (
                            <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '6px', background: 'rgba(148,163,184,0.2)', color: '#cbd5e1', fontWeight: 700 }}>已下架</span>
                          )}
                        </div>

                        <div style={{ fontSize: '18px', fontWeight: 800, color: '#ffffff', marginBottom: '6px' }}>
                          {item.title}
                        </div>

                        <div style={{ fontSize: '13px', color: '#94a3b8', display: 'flex', gap: '14px', flexWrap: 'wrap', marginBottom: '10px' }}>
                          <span>👤 发布校友：<strong style={{ color: '#e2e8f0' }}>{item.publisher_name || item.publisher_username || '管理员'}</strong>{item.publisher_college ? ` (${formatYear(item.publisher_enrollment_year)}级 ${item.publisher_college})` : ''}</span>
                          {item.company_name && <span>🏢 {item.company_name}</span>}
                          <span>📍 {item.location || '苏州'}</span>
                          <span>🕒 {formatDateTime(item.created_at)}</span>
                        </div>

                        <div className="reason-box" style={{ marginTop: 0, whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>
                          {item.description}
                        </div>

                        {Array.isArray(item.images) && item.images.length > 0 && (
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}>
                            {item.images.map((imgUrl: string, idx: number) => (
                              <img
                                key={`${imgUrl}-${idx}`}
                                src={imgUrl}
                                alt={`配图 ${idx + 1}`}
                                onClick={() => setSdLightboxImg(imgUrl)}
                                style={{
                                  width: '96px',
                                  height: '72px',
                                  objectFit: 'cover',
                                  borderRadius: '8px',
                                  border: '1px solid rgba(255,255,255,0.2)',
                                  cursor: 'zoom-in',
                                }}
                              />
                            ))}
                          </div>
                        )}

                        <div style={{ marginTop: '10px', fontSize: '13px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                          <span style={{ background: 'rgba(59,130,246,0.16)', color: '#93c5fd', padding: '4px 10px', borderRadius: '8px', border: '1px solid rgba(59,130,246,0.3)' }}>
                            📞 发布人联系：{item.contact_name} · {item.contact_phone}
                          </span>
                          {item.contact_wechat && (
                            <span style={{ background: 'rgba(16,185,129,0.16)', color: '#6ee7b7', padding: '4px 10px', borderRadius: '8px', border: '1px solid rgba(16,185,129,0.3)' }}>
                              💬 微信：{item.contact_wechat}
                            </span>
                          )}
                          {item.contact_email && (
                            <span style={{ background: 'rgba(255,255,255,0.08)', color: '#cbd5e1', padding: '4px 10px', borderRadius: '8px' }}>
                              ✉️ {item.contact_email}
                            </span>
                          )}
                        </div>

                        {/* Assign coordinator admin WeChat for this post */}
                        <div style={{
                          marginTop: '12px', padding: '10px 12px', borderRadius: '10px',
                          background: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(251, 191, 36, 0.25)',
                          display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'
                        }}>
                          <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#fde68a', whiteSpace: 'nowrap' }}>
                            🤝 指派对接管理员微信号：
                          </span>
                          <input
                            type="text"
                            value={sdAdminContacts[item.id] ?? item.admin_contact ?? '13913536653'}
                            onChange={(e) => setSdAdminContacts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                            placeholder="默认：13913536653"
                            style={{
                              padding: '6px 10px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)',
                              background: 'rgba(30, 41, 59, 0.9)', color: '#ffffff', fontSize: '13px', fontWeight: 700,
                              minWidth: '180px', outline: 'none'
                            }}
                          />
                          <button
                            type="button"
                            disabled={sdActionLoading}
                            onClick={() => handleSdSaveAdminContact(item.id)}
                            style={{
                              padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(251, 191, 36, 0.45)',
                              background: 'rgba(251, 191, 36, 0.18)', color: '#fde68a', fontSize: '12.5px',
                              fontWeight: 700, cursor: 'pointer'
                            }}
                          >
                            💾 保存对接人
                          </button>
                          {sdSavedContactId === item.id && (
                            <span style={{ fontSize: '12px', color: '#34d399', fontWeight: 700 }}>✓ 已保存</span>
                          )}
                        </div>

                        {item.reject_reason && (
                          <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', fontSize: '13px' }}>
                            拒绝原因：{item.reject_reason}
                          </div>
                        )}
                      </div>

                      <div className="user-actions" style={{ flexWrap: 'wrap' }}>
                        <button
                          onClick={() => openSdEditModal(item)}
                          disabled={sdActionLoading}
                          className="action-btn"
                          style={{
                            background: 'rgba(139, 92, 246, 0.22)',
                            color: '#c4b5fd',
                            border: '1px solid rgba(139, 92, 246, 0.45)',
                          }}
                        >
                          ✏️ 编辑
                        </button>
                        <Link
                          href={`/supply-demand/${item.id}`}
                          className="action-btn"
                          style={{
                            background: 'rgba(255, 255, 255, 0.08)',
                            color: '#e2e8f0',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          🔗 详情页
                        </Link>
                        <button
                          onClick={() => handleSdTogglePublic(item)}
                          disabled={sdActionLoading}
                          className="action-btn"
                          style={{
                            background: item.is_contact_public ? 'rgba(245, 158, 11, 0.2)' : 'rgba(59, 130, 246, 0.22)',
                            color: item.is_contact_public ? '#fcd34d' : '#93c5fd',
                            border: `1px solid ${item.is_contact_public ? 'rgba(245, 158, 11, 0.45)' : 'rgba(59, 130, 246, 0.45)'}`,
                          }}
                          title="开启后，注册会员可直接查看该条信息的发布人实名与联系方式；关闭后恢复由管理员拉群对接"
                        >
                          {item.is_contact_public ? '🔒 取消对外展示' : '👁️ 对外展示'}
                        </button>
                        {item.status === 'PENDING' && (
                          <>
                            <button
                              onClick={() => handleSdAction(item.id, 'approve')}
                              disabled={sdActionLoading}
                              className="action-btn approve"
                            >
                              ✅ 批准发布
                            </button>
                            <button
                              onClick={() => { setSdRejectModal(item); setSdRejectReason(''); }}
                              disabled={sdActionLoading}
                              className="action-btn reject"
                            >
                              拒绝
                            </button>
                          </>
                        )}
                        {(item.status === 'APPROVED' || item.status === 'PENDING') && (
                          <button
                            onClick={() => handleSdAction(item.id, 'close')}
                            disabled={sdActionLoading}
                            className="action-btn reject"
                          >
                            下架
                          </button>
                        )}
                        {(item.status === 'REJECTED' || item.status === 'CLOSED') && (
                          <button
                            onClick={() => handleSdAction(item.id, 'reopen')}
                            disabled={sdActionLoading}
                            className="action-btn approve"
                          >
                            重新发布
                          </button>
                        )}
                        <button
                          onClick={() => handleSdDelete(item.id, item.title)}
                          disabled={sdActionLoading}
                          className="action-btn remove"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectingRequest && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2 className="modal-title">拒绝申请</h2>
              <button className="close-btn" onClick={() => setRejectingRequest(null)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', color: '#4b5563', marginBottom: '16px' }}>
                请向 <strong>{rejectingRequest.requester_real_name || rejectingRequest.requester_username}</strong> 提供拒绝理由：
              </p>
              <textarea
                className="form-textarea"
                placeholder="请输入拒绝理由..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ width: '100%', minHeight: '100px', marginBottom: '20px', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', color: '#1e293b' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button className="btn btn-outline" onClick={() => setRejectingRequest(null)}>取消</button>
                <button 
                  className="btn btn-primary" 
                  onClick={() => {
                    if (activeTab === 'CONTACT') handleContactAudit(rejectingRequest.id, 'REJECTED', rejectReason);
                    else if (activeTab === 'CORRECTION') handleCorrectionAudit(rejectingRequest.id, 'REJECTED', rejectReason);
                    else handleStatusUpdate(rejectingRequest.id, 'REJECTED');
                  }}
                  disabled={!rejectReason.trim()}
                >
                  确认拒绝
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Supply & Demand Admin Edit Modal */}
      {sdEditingPost && (
        <div className="modal-overlay" onClick={() => setSdEditingPost(null)}>
          <div className="modal-content" style={{ maxWidth: '680px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">✏️ 编辑供需资源（编号 #{sdEditingPost.id}）</h2>
              <button className="close-btn" onClick={() => setSdEditingPost(null)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <form onSubmit={handleSdSaveEdit} style={{ padding: '20px 26px 26px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setSdEditForm((p) => ({ ...p, type: 'SUPPLY' }))}
                  style={{
                    padding: '10px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer',
                    border: sdEditForm.type === 'SUPPLY' ? '2px solid #10b981' : '1px solid rgba(255,255,255,0.15)',
                    background: sdEditForm.type === 'SUPPLY' ? 'rgba(16,185,129,0.2)' : 'rgba(15,23,42,0.5)',
                    color: sdEditForm.type === 'SUPPLY' ? '#6ee7b7' : '#94a3b8',
                  }}
                >
                  📦 供应资源
                </button>
                <button
                  type="button"
                  onClick={() => setSdEditForm((p) => ({ ...p, type: 'DEMAND' }))}
                  style={{
                    padding: '10px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer',
                    border: sdEditForm.type === 'DEMAND' ? '2px solid #f59e0b' : '1px solid rgba(255,255,255,0.15)',
                    background: sdEditForm.type === 'DEMAND' ? 'rgba(245,158,11,0.2)' : 'rgba(15,23,42,0.5)',
                    color: sdEditForm.type === 'DEMAND' ? '#fcd34d' : '#94a3b8',
                  }}
                >
                  🔍 需求对接
                </button>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>标题 *</label>
                <input
                  value={sdEditForm.title}
                  onChange={(e) => setSdEditForm((p) => ({ ...p, title: e.target.value }))}
                  required
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>行业分类 *</label>
                  <select
                    value={sdEditForm.category}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, category: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  >
                    {SUPPLY_DEMAND_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>报价 / 预算</label>
                  <input
                    value={sdEditForm.budget_or_price}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, budget_or_price: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>所属企业</label>
                  <input
                    value={sdEditForm.company_name}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, company_name: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>所在地区</label>
                  <input
                    value={sdEditForm.location}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, location: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>详细说明 *</label>
                <textarea
                  rows={5}
                  value={sdEditForm.description}
                  onChange={(e) => setSdEditForm((p) => ({ ...p, description: e.target.value }))}
                  required
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', fontSize: '14px', lineHeight: 1.65 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                  配图（最多 3 张，上传时自动压缩至 500KB 以内）
                </label>
                <SupplyDemandImageUploader
                  dark
                  images={sdEditForm.images}
                  onChange={(imgs) => setSdEditForm((p) => ({ ...p, images: imgs }))}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>标签</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {(sdEditForm.type === 'SUPPLY' ? PRESET_SUPPLY_TAGS : PRESET_DEMAND_TAGS).map((t) => {
                    const selected = sdEditForm.tags.includes(t);
                    return (
                      <button
                        type="button"
                        key={t}
                        onClick={() =>
                          setSdEditForm((p) => ({
                            ...p,
                            tags: selected ? p.tags.filter((x) => x !== t) : p.tags.length < 6 ? [...p.tags, t] : p.tags,
                          }))
                        }
                        style={{
                          padding: '4px 10px', borderRadius: '9999px', fontSize: '12px', cursor: 'pointer',
                          border: selected ? '1px solid #3b82f6' : '1px solid rgba(255,255,255,0.18)',
                          background: selected ? '#3b82f6' : 'rgba(15,23,42,0.5)',
                          color: selected ? '#fff' : '#cbd5e1',
                        }}
                      >
                        {selected ? '✓ ' : '+ '}{t}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    placeholder="添加自定义标签..."
                    value={sdEditCustomTag}
                    onChange={(e) => setSdEditCustomTag(e.target.value)}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '13px' }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const t = sdEditCustomTag.trim();
                      if (t && !sdEditForm.tags.includes(t) && sdEditForm.tags.length < 6) {
                        setSdEditForm((p) => ({ ...p, tags: [...p.tags, t] }));
                        setSdEditCustomTag('');
                      }
                    }}
                    style={{ padding: '0 14px', borderRadius: '8px', border: '1px solid rgba(59,130,246,0.5)', background: 'rgba(59,130,246,0.2)', color: '#93c5fd', fontWeight: 700, cursor: 'pointer' }}
                  >
                    添加
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>发布人联系人 *</label>
                  <input
                    value={sdEditForm.contact_name}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, contact_name: e.target.value }))}
                    required
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>发布人电话 *</label>
                  <input
                    value={sdEditForm.contact_phone}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, contact_phone: e.target.value }))}
                    required
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>发布人微信号</label>
                  <input
                    value={sdEditForm.contact_wechat}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, contact_wechat: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>发布人邮箱</label>
                  <input
                    value={sdEditForm.contact_email}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, contact_email: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '14px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', paddingTop: '8px', borderTop: '1px dashed rgba(255,255,255,0.15)' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#fde68a', marginBottom: '6px' }}>指派对接管理员微信号</label>
                  <input
                    value={sdEditForm.admin_contact}
                    onChange={(e) => setSdEditForm((p) => ({ ...p, admin_contact: e.target.value }))}
                    placeholder={`默认：${ADMIN_CONTACT_WECHAT}`}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(251,191,36,0.35)', color: '#fde68a', fontSize: '14px', fontWeight: 700 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#93c5fd', marginBottom: '6px' }}>对外展示联系方式</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 0', color: '#e2e8f0', fontSize: '13.5px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={sdEditForm.is_contact_public}
                      onChange={(e) => setSdEditForm((p) => ({ ...p, is_contact_public: e.target.checked }))}
                    />
                    允许注册会员直接查看
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setSdEditingPost(null)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={sdActionLoading}>
                  {sdActionLoading ? '保存中...' : '💾 保存修改'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Lightbox for Supply & Demand Images */}
      {sdLightboxImg && (
        <div className="modal-overlay" onClick={() => setSdLightboxImg(null)} style={{ zIndex: 2000 }}>
          <img
            src={sdLightboxImg}
            alt="查看大图"
            style={{ maxWidth: '92vw', maxHeight: '90vh', borderRadius: '12px', objectFit: 'contain' }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Supply & Demand Reject Modal */}
      {sdRejectModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h2 className="modal-title">拒绝供需发布</h2>
              <button className="close-btn" onClick={() => { setSdRejectModal(null); setSdRejectReason(''); }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', color: '#cbd5e1', marginBottom: '12px' }}>
                供需标题：<strong style={{ color: '#ffffff' }}>{sdRejectModal.title}</strong>
              </p>
              <textarea
                className="form-textarea"
                placeholder="请输入拒绝理由（将展示给发布校友，方便其修改重提）..."
                value={sdRejectReason}
                onChange={(e) => setSdRejectReason(e.target.value)}
                style={{ width: '100%', minHeight: '100px', marginBottom: '20px', padding: '12px', borderRadius: '8px' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button className="btn btn-outline" onClick={() => { setSdRejectModal(null); setSdRejectReason(''); }}>取消</button>
                <button
                  className="btn"
                  style={{ background: '#ef4444', color: '#fff' }}
                  onClick={() => handleSdAction(sdRejectModal.id, 'reject', sdRejectReason)}
                  disabled={sdActionLoading}
                >
                  确认拒绝
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Matchmaking Reject Modal */}
      {mmRejectModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h2 className="modal-title">拒绝入驻申请</h2>
              <button className="close-btn" onClick={() => { setMmRejectModal(null); setMmRejectReason(''); }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', color: '#cbd5e1', marginBottom: '16px' }}>
                申请人：<strong style={{ color: '#ffffff' }}>{mmRejectModal.name}</strong>
              </p>
              <textarea
                className="form-textarea"
                placeholder="请输入拒绝原因（可选，将展示给校友）..."
                value={mmRejectReason}
                onChange={(e) => setMmRejectReason(e.target.value)}
                style={{ width: '100%', minHeight: '100px', marginBottom: '20px', padding: '12px', borderRadius: '8px' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button className="btn btn-outline" onClick={() => { setMmRejectModal(null); setMmRejectReason(''); }}>取消</button>
                <button 
                  className="btn"
                  style={{ background: '#ef4444', color: '#fff' }}
                  onClick={() => handleMmAction('reject', mmRejectModal.alumni_id, mmRejectReason)}
                  disabled={mmActionLoading}
                >
                  确认拒绝
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedUser && (
        <AlumniForm
          initial={{
            ...selectedUser,
            id: selectedUser.alumni_id || selectedUser.id,
            userId: selectedUser.user_id || selectedUser.userId || (selectedUser.alumni_id ? selectedUser.id : undefined),
            status: selectedUser.status || selectedUser.user_status,
            experiences: selectedUser.experiences || [],
            registration: selectedUser.registration || ((selectedUser.user_id || selectedUser.userId || (selectedUser.id && selectedUser.alumni_id)) ? {
              isRegistered: selectedUser.user_status === 'APPROVED' || selectedUser.status === 'APPROVED',
              userId: selectedUser.user_id || selectedUser.userId || selectedUser.id,
              status: selectedUser.user_status || selectedUser.status,
              role: selectedUser.role || 'USER'
            } : undefined)
          }}
          onClose={() => setSelectedUser(null)}
          onSaved={() => {
            setSelectedUser(null);
            fetchUsers(true);
            fetchMmDashboard();
          }}
          onApprove={selectedUser?.status?.toUpperCase() === 'PENDING' ? async () => {
            await handleStatusUpdate(selectedUser.id, 'APPROVED');
            setSelectedUser(null);
          } : undefined}
          onReject={selectedUser?.status?.toUpperCase() === 'PENDING' ? async () => {
             await handleStatusUpdate(selectedUser.id, 'REJECTED');
             setSelectedUser(null);
          } : undefined}
        />
      )}

      {/* Matchmaking Read-Only Detail Modal */}
      {viewingMmAlumniId && (
        <MatchmakingDetailModal
          alumniId={viewingMmAlumniId}
          onClose={() => setViewingMmAlumniId(null)}
          onOpenEditAlumni={(a) => setSelectedUser(a)}
        />
      )}

      <style jsx>{`
        .permissions-page { 
          padding: 40px; 
          max-width: 1400px; 
          margin: 0 auto; 
          min-height: 100vh; 
          color: #f1f5f9;
          background: #0f172a;
          box-shadow: 0 0 100px rgba(0,0,0,0.5);
        }
        .page-header { margin-bottom: 40px; }
        .page-header h1 { font-size: 32px; font-weight: 800; color: #ffffff; margin-bottom: 8px; letter-spacing: -0.5px; text-shadow: 0 2px 4px rgba(0,0,0,0.2); }
        .page-header p { color: #cbd5e1; font-size: 16px; }
        
        .tabs { 
          display: flex; 
          flex-wrap: wrap;
          gap: 10px; 
          margin-bottom: 40px; 
          padding: 6px;
          background: rgba(15, 23, 42, 0.5);
          backdrop-filter: blur(10px);
          border-radius: 18px;
          border: 1px solid rgba(255, 255, 255, 0.05);
          width: fit-content;
          max-width: 100%;
        }
        .tab-btn { 
          padding: 10px 24px; 
          border-radius: 14px;
          border: none;
          background: transparent;
          color: #94a3b8; 
          font-size: 14px; 
          font-weight: 700; 
          cursor: pointer; 
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .tab-btn:hover { 
          color: #ffffff; 
          background: rgba(255, 255, 255, 0.05);
        }
        .tab-btn.active { 
          color: #ffffff; 
          background: #3b82f6;
          box-shadow: 0 4px 15px rgba(59, 130, 246, 0.4);
        }
        .count-badge {
          background: rgba(255, 255, 255, 0.15);
          color: #ffffff;
          padding: 2px 8px;
          border-radius: 20px;
          font-size: 11px;
          font-weight: 800;
        }
        .tab-btn.active .count-badge {
          background: rgba(255, 255, 255, 0.25);
        }

        .section-title { font-size: 22px; font-weight: 700; color: #ffffff; margin-bottom: 24px; display: flex; align-items: center; gap: 10px; }
        .user-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 24px; }
        .user-card { 
          background: rgba(30, 41, 59, 0.85);
          backdrop-filter: blur(12px);
          border-radius: 20px; 
          padding: 24px; 
          display: flex; 
          justify-content: space-between; 
          align-items: center;
          border: 1px solid rgba(255,255,255,0.12);
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.2);
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .user-card:hover { transform: translateY(-4px); border-color: rgba(96, 165, 250, 0.5); box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3); }
        
        .reason-box { 
          background: rgba(0,0,0,0.2); 
          padding: 12px; 
          border-radius: 8px; 
          font-size: 14px; 
          color: #cbd5e1; 
          border: 1px solid rgba(255,255,255,0.05); 
          margin-top: 12px;
        }
        .reason-label { color: #94a3b8; font-size: 12px; display: block; margin-bottom: 4px; }
        
        .user-name-link { font-size: 18px; font-weight: 700; color: #60a5fa; cursor: pointer; transition: color 0.2s; }
        .user-name-link:hover { color: #93c5fd; text-decoration: underline; }
        .requester-name { font-size: 16px; font-weight: 700; color: #f8fafc; }
        .target-name { font-size: 16px; font-weight: 700; color: #60a5fa; }
        
        .status-badge { font-size: 11px; padding: 4px 10px; border-radius: 6px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
        .status-badge.pending { background: rgba(245, 158, 11, 0.25); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }
        .status-badge.rejected { background: rgba(239, 68, 68, 0.25); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4); }
        
        .role-tag { font-size: 11px; background: rgba(59, 130, 246, 0.2); color: #60a5fa; padding: 4px 10px; border-radius: 6px; border: 1px solid rgba(59, 130, 246, 0.3); font-weight: 800; }
        
        .user-sub { color: #cbd5e1; font-size: 14px; margin-top: 4px; }
        .user-time { color: #94a3b8; font-size: 12px; margin-top: 8px; }
        
        .user-actions { display: flex; gap: 12px; }
        .action-btn { padding: 10px 20px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer; border: none; transition: all 0.2s; }
        .approve { background: #10b981; color: white; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3); }
        .approve:hover { background: #059669; transform: scale(1.05); }
        .reject { background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); }
        .reject:hover { background: rgba(239, 68, 68, 0.25); }
        .remove { background: rgba(255,255,255,0.08); color: #cbd5e1; }
        
        .modal-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.8); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 1000; }
        .modal-content { 
          background: rgba(30, 41, 59, 0.95); 
          backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 28px; 
          width: 90%; 
          overflow: hidden; 
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.6); 
        }
        .modal-header { padding: 24px 30px; border-bottom: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; }
        .modal-title { font-size: 20px; font-weight: 800; color: #ffffff; }
        .close-btn { 
          background: none; 
          border: none; 
          color: #94a3b8; 
          cursor: pointer; 
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 6px;
          border-radius: 8px;
          transition: all 0.2s; 
        }
        .close-btn:hover { 
          background: rgba(255, 255, 255, 0.1);
          color: #ffffff; 
        }
        .modal-content p { color: #cbd5e1 !important; }
        .modal-content textarea { 
          background: rgba(15, 23, 42, 0.6) !important; 
          color: #ffffff !important; 
          border: 1px solid rgba(255,255,255,0.1) !important;
        }
        .modal-content textarea:focus {
          border-color: #3b82f6 !important;
          background: rgba(15, 23, 42, 0.8) !important;
        }
        
        .empty-msg { 
          color: #cbd5e1; 
          font-style: italic; 
          font-size: 16px; 
          text-align: center; 
          padding: 60px 40px; 
          background: rgba(255,255,255,0.03); 
          border-radius: 24px; 
          border: 2px dashed rgba(255,255,255,0.1); 
          margin: 20px 0;
        }
        .error-msg { background: rgba(239, 68, 68, 0.15); color: #f87171; padding: 18px; border-radius: 14px; margin-bottom: 24px; border: 1px solid rgba(239, 68, 68, 0.3); font-weight: 500; }
        .mt-40 { margin-top: 40px; }
        
        .btn { padding: 12px 24px; border-radius: 14px; font-weight: 700; cursor: pointer; transition: all 0.2s; font-size: 14px; }
        .btn-primary { background: #3b82f6; color: white; border: none; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3); }
        .btn-primary:hover { background: #2563eb; transform: translateY(-2px); }
        .btn-outline { 
          background: #ffffff !important; 
          color: #1e293b !important; 
          border: none !important;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
        }
        .btn-outline:hover { 
          background: #f1f5f9 !important; 
          transform: translateY(-2px);
        }
      `}</style>
    </div>
  );
}
