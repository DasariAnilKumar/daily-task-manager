import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { Dialog } from './Dialog';
import {
  Plus, ClipboardList, Circle, Clock, CheckCircle2, XCircle,
  Search, MoreHorizontal, Edit, Trash2, ChevronLeft, ChevronRight,
  ChevronDown, ArrowUp, ArrowDown, Target, Link2, ExternalLink, FileText,
  X, Copy, Check, Globe, Calendar
} from 'lucide-react';

function safeParseLinks(linksData) {
  if (!linksData) return [];
  let links;
  try {
    links = Array.isArray(linksData) ? linksData : JSON.parse(linksData);
  } catch {
    links = [{ id: '1', label: 'Reference Link', url: linksData }];
  }
  return Array.isArray(links) ? links.filter(link => {
    try { return ['http:', 'https:'].includes(new URL(link?.url).protocol); } catch { return false; }
  }) : [];
}
const renderDescriptionWithLinks = (text) => {
  if (!text) return null;
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);

  return parts.map((part, index) => {
    if (part.match(urlRegex)) {
      return (
        <a
          key={index}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--primary-color)',
            textDecoration: 'underline',
            wordBreak: 'break-all',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {part}
          <ExternalLink size={12} style={{ display: 'inline', flexShrink: 0 }} />
        </a>
      );
    }
    return <span key={index}>{part}</span>;
  });
};

const priorityWeight = { High: 3, Medium: 2, Low: 1 };

const Tracker = () => {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filters and Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [priorityFilter, setPriorityFilter] = useState('All Priority');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [isPriorityDropdownOpen, setIsPriorityDropdownOpen] = useState(false);
  const statusDropdownRef = useRef(null);
  const priorityDropdownRef = useRef(null);

  const [requestedPage, setPage] = useState(1);
  const itemsPerPage = 7;

  // Sorting
  const [sortConfig, setSortConfig] = useState({ key: 'priority', direction: 'desc' });

  // Add / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add');
  const [currentItem, setCurrentItem] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    type: 'Feature',
    status: 'To Do',
    priority: 'Medium',
    description: '',
    initialLink: '',
    initialLinkLabel: ''
  });

  // Slide-Over Detail Drawer
  const [selectedItem, setSelectedItem] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [drawerDesc, setDrawerDesc] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [copiedLinkId, setCopiedLinkId] = useState(null);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  // Action Menu
  const [activeMenuId, setActiveMenuId] = useState(null);
  const menuRef = useRef(null);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setActiveMenuId(null);
      }
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target)) {
        setIsStatusDropdownOpen(false);
      }
      if (priorityDropdownRef.current && !priorityDropdownRef.current.contains(event.target)) {
        setIsPriorityDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard close for drawer and modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isDrawerOpen) setIsDrawerOpen(false);
        if (isModalOpen) return;
        setActiveMenuId(null);
        setIsStatusDropdownOpen(false);
        setIsPriorityDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen, isModalOpen]);

  const fetchItems = useCallback(async signal => {
    try {
      const response = await apiFetch('/api/tracker', { signal });
      const { items: fresh } = await response.json();
      if (signal?.aborted) return;
      setItems(fresh);
      setSelectedItem(current => current ? fresh.find(item => item.id === current.id) || null : null);
    } catch (requestError) {
      if (!signal?.aborted) setError(requestError.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => fetchItems(controller.signal), 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [fetchItems]);
  // Stats
  const stats = useMemo(() => {
    return {
      total: items.length,
      todo: items.filter(i => i.status === 'To Do').length,
      inProgress: items.filter(i => i.status === 'In Progress').length,
      done: items.filter(i => i.status === 'Done').length,
      blocked: items.filter(i => i.status === 'Blocked').length,
    };
  }, [items]);

  // Priority mapping for default sort


  // Filter and Sort Items
  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // Filter
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(item =>
        item.title.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q))
      );
    }
    if (statusFilter !== 'All Status') {
      result = result.filter(item => item.status === statusFilter);
    }
    if (priorityFilter !== 'All Priority') {
      result = result.filter(item => item.priority === priorityFilter);
    }

    // Sort
    result.sort((a, b) => {
      if (sortConfig.key === 'priority') {
        const diff = priorityWeight[a.priority] - priorityWeight[b.priority];
        return sortConfig.direction === 'asc' ? diff : -diff;
      }

      if (sortConfig.key === 'updated_at') {
        const dateA = new Date(a.updated_at || a.created_at || 0).getTime();
        const dateB = new Date(b.updated_at || b.created_at || 0).getTime();
        return sortConfig.direction === 'asc' ? dateA - dateB : dateB - dateA;
      }

      if (a[sortConfig.key] < b[sortConfig.key]) {
        return sortConfig.direction === 'asc' ? -1 : 1;
      }
      if (a[sortConfig.key] > b[sortConfig.key]) {
        return sortConfig.direction === 'asc' ? 1 : -1;
      }
      return 0;
    });

    if (sortConfig.key === 'priority') {
      result.sort((a, b) => {
        if (a.priority === b.priority) {
          const dateA = new Date(a.updated_at || a.created_at || 0).getTime();
          const dateB = new Date(b.updated_at || b.created_at || 0).getTime();
          return dateB - dateA;
        }
        return 0;
      });
    }

    return result;
  }, [items, search, statusFilter, priorityFilter, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(filteredAndSortedItems.length / itemsPerPage);
  const page = Math.min(requestedPage, Math.max(totalPages, 1));
  const paginatedItems = filteredAndSortedItems.slice(
    (page - 1) * itemsPerPage,
    page * itemsPerPage
  );


  // Handlers
  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const openAddModal = () => {
    setError('');
    setModalMode('add');
    setFormData({
      title: '',
      type: 'Feature',
      status: 'To Do',
      priority: 'Medium',
      description: '',
      initialLink: '',
      initialLinkLabel: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setError('');
    setModalMode('edit');
    setCurrentItem(item);
    setFormData({
      title: item.title,
      type: item.type,
      status: item.status,
      priority: item.priority,
      description: item.description || '',
      initialLink: '',
      initialLinkLabel: ''
    });
    setIsModalOpen(true);
    setActiveMenuId(null);
  };

  const openDrawer = (item) => {
    setSelectedItem(item);
    setDrawerDesc(item.description || '');
    setDrawerTitle(item.title || '');
    setIsEditingDesc(false);
    setIsEditingTitle(false);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setIsDrawerOpen(true);
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    setSelectedItem(null);
    setIsEditingDesc(false);
    setIsEditingTitle(false);
  };

  const handleModalSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      let linksPayload = undefined;
      if (modalMode === 'add' && formData.initialLink?.trim()) {
        linksPayload = [
          {
            id: crypto.randomUUID(),
            label: formData.initialLinkLabel?.trim() || 'Reference',
            url: /^https?:\/\//i.test(formData.initialLink.trim()) ? formData.initialLink.trim() : "https://" + formData.initialLink.trim()
          }
        ];
      }

      if (modalMode === 'add') {
        await apiFetch('/api/tracker', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: formData.title,
            type: formData.type,
            status: formData.status,
            priority: formData.priority,
            description: formData.description,
            links: linksPayload
          })
        });
      } else {
        await apiFetch(`/api/tracker/${currentItem.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: formData.title,
            type: formData.type,
            status: formData.status,
            priority: formData.priority,
            description: formData.description
          })
        });
      }
      setIsModalOpen(false);
      fetchItems();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this tracker item?')) {
      try {
        await apiFetch(`/api/tracker/${id}`, { method: 'DELETE' });
        if (selectedItem?.id === id) {
          closeDrawer();
        }
        fetchItems();
      } catch (err) {
        setError(err.message);
      }
    }
    setActiveMenuId(null);
  };

  const handleDirectUpdate = async (id, field, value) => {
    try {
      await apiFetch(`/api/tracker/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value })
      });
      fetchItems();
    } catch (err) {
      setError(err.message);
    }
    setActiveMenuId(null);
  };

  const handleSaveDrawerDescription = async () => {
    if (!selectedItem) return;
    try {
      await apiFetch(`/api/tracker/${selectedItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: drawerDesc })
      });
      setIsEditingDesc(false);
      fetchItems();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveDrawerTitle = async () => {
    if (!selectedItem || !drawerTitle.trim()) return;
    try {
      await apiFetch(`/api/tracker/${selectedItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: drawerTitle.trim() })
      });
      setIsEditingTitle(false);
      fetchItems();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddLinkToDrawer = async (e) => {
    e.preventDefault();
    if (!selectedItem || !newLinkUrl.trim()) return;

    let url = newLinkUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    const currentLinks = safeParseLinks(selectedItem.links);
    const updatedLinks = [
      ...currentLinks,
      {
        id: crypto.randomUUID(),
        label: newLinkLabel.trim() || 'Link',
        url: url
      }
    ];

    try {
      await apiFetch(`/api/tracker/${selectedItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({ links: updatedLinks }),
        headers: { 'If-Match': selectedItem.updated_at }
      });
      setNewLinkLabel('');
      setNewLinkUrl('');
      fetchItems();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemoveLinkFromDrawer = async (linkId) => {
    if (!selectedItem) return;
    const currentLinks = safeParseLinks(selectedItem.links);
    const updatedLinks = currentLinks.filter(l => l.id !== linkId);

    try {
      await apiFetch(`/api/tracker/${selectedItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({ links: updatedLinks }),
        headers: { 'If-Match': selectedItem.updated_at }
      });
      fetchItems();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCopyLink = (linkUrl, linkId) => {
    navigator.clipboard.writeText(linkUrl).then(() => {
      setCopiedLinkId(linkId);
      setTimeout(() => setCopiedLinkId(null), 2000);
    });
  };

  const getStatusColor = (val) => {
    if (val === 'To Do') return 'var(--primary-color)';
    if (val === 'In Progress') return 'var(--in-progress-color)';
    if (val === 'Done') return 'var(--done-color)';
    if (val === 'Blocked') return '#ef4444';
    return 'var(--text-muted)';
  };

  const getPriorityColor = (val) => {
    if (val === 'High') return '#ef4444';
    if (val === 'Medium') return 'var(--in-progress-color)';
    if (val === 'Low') return 'var(--done-color)';
    return 'var(--text-muted)';
  };

  // Styles
  const s = {
    container: {
      padding: '24px',
      color: 'var(--text-main)',
      height: '100%',
      overflowY: 'auto',
      boxSizing: 'border-box'
    },
    header: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '24px'
    },
    title: {
      margin: 0,
      fontSize: '28px',
      fontWeight: 'bold',
    },
    subtitle: {
      margin: '4px 0 0 0',
      color: 'var(--text-muted)',
      fontSize: '14px'
    },
    addButton: {
      backgroundColor: 'var(--primary-color)',
      color: 'white',
      border: 'none',
      padding: '10px 20px',
      borderRadius: '8px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      cursor: 'pointer',
      fontWeight: 'bold',
      fontSize: '14px',
      transition: 'background-color 0.2s'
    },
    statsRow: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, 1fr)',
      gap: '16px',
      marginBottom: '24px'
    },
    statCard: {
      backgroundColor: 'var(--bg-panel)',
      border: '1px solid var(--border-color)',
      borderRadius: '12px',
      padding: '16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    },
    statHeader: {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      fontSize: '14px',
      color: 'var(--text-muted)',
      fontWeight: '500'
    },
    statIcon: (color) => ({
      color: color,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }),
    statCount: {
      fontSize: '28px',
      fontWeight: 'bold',
      margin: 0
    },
    statSub: {
      fontSize: '12px',
      color: 'var(--text-muted)',
      margin: 0
    },
    filtersBar: {
      display: 'flex',
      gap: '12px',
      marginBottom: '20px',
      alignItems: 'center'
    },
    searchInputWrapper: {
      position: 'relative',
      flex: 1,
      maxWidth: '340px'
    },
    searchIcon: {
      position: 'absolute',
      left: '12px',
      top: '50%',
      transform: 'translateY(-50%)',
      color: 'var(--text-muted)',
      width: '18px',
      height: '18px'
    },
    input: {
      width: '100%',
      backgroundColor: 'var(--bg-panel)',
      border: '1px solid var(--border-color)',
      color: 'var(--text-main)',
      padding: '10px 12px 10px 38px',
      borderRadius: '10px',
      fontSize: '14px',
      boxSizing: 'border-box',
      outline: 'none',
      transition: 'border-color 0.2s'
    },
    customFilterBtn: (isActive) => ({
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '9px 14px',
      backgroundColor: 'var(--bg-panel)',
      border: isActive ? '1px solid rgba(99, 102, 241, 0.6)' : '1px solid var(--border-color)',
      borderRadius: '10px',
      color: isActive ? 'var(--text-main)' : 'var(--text-muted)',
      fontSize: '13px',
      fontWeight: 500,
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      outline: 'none'
    }),
    filterDropdownPopup: {
      position: 'absolute',
      top: 'calc(100% + 6px)',
      left: 0,
      backgroundColor: '#181a20',
      border: '1px solid #2e333d',
      borderRadius: '12px',
      boxShadow: '0 16px 36px rgba(0,0,0,0.65), 0 4px 12px rgba(0,0,0,0.3)',
      zIndex: 50,
      minWidth: '170px',
      padding: '6px',
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
      animation: 'fadeIn 0.15s ease'
    },
    filterDropdownItem: (isSelected) => ({
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 12px',
      borderRadius: '8px',
      border: 'none',
      background: isSelected ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
      color: isSelected ? 'var(--primary-color)' : 'var(--text-main)',
      fontSize: '13px',
      fontWeight: isSelected ? 600 : 400,
      cursor: 'pointer',
      textAlign: 'left',
      transition: 'background-color 0.15s'
    }),
    tableContainer: {
      backgroundColor: 'var(--bg-panel)',
      border: '1px solid var(--border-color)',
      borderRadius: '12px',
      overflow: 'visible'
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse',
      textAlign: 'left',
    },
    th: {
      padding: '16px',
      borderBottom: '1px solid var(--border-color)',
      color: 'var(--text-muted)',
      fontWeight: '500',
      fontSize: '14px',
      cursor: 'pointer',
      userSelect: 'none'
    },
    td: {
      padding: '16px',
      borderBottom: '1px solid var(--border-color)',
      fontSize: '14px',
      verticalAlign: 'middle'
    },
    tr: {
      borderBottom: '1px solid var(--border-color)',
      cursor: 'pointer',
      transition: 'background-color 0.15s ease'
    },
    titleCell: {
      display: 'flex',
      alignItems: 'center',
      gap: '12px'
    },
    typeIconWrapper: (type) => {
      let bg = '#3b82f633';

      if (type === 'Bug') { bg = '#ef444433'; }
      if (type === 'Task') { bg = '#f9731633'; }
      if (type === 'Improvement') { bg = '#a855f733'; }
      return {
        width: '40px',
        height: '40px',
        borderRadius: '8px',
        backgroundColor: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '20px',
        flexShrink: 0
      };
    },
    titleText: {
      fontWeight: '600',
      marginBottom: '4px',
      fontSize: '14px',
      color: 'var(--text-main)'
    },
    typeText: {
      fontSize: '12px',
      color: 'var(--text-muted)',
      display: 'flex',
      alignItems: 'center',
      gap: '8px'
    },
    metaBadge: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      fontSize: '11px',
      color: 'var(--text-muted)',
      backgroundColor: 'rgba(255, 255, 255, 0.05)',
      padding: '2px 6px',
      borderRadius: '4px',
      border: '1px solid var(--border-color)'
    },
    pill: (type, val) => {
      let color = 'var(--text-main)';
      let bg = 'transparent';
      let border = 'none';

      if (type === 'status') {
        border = '1px solid currentColor';
        if (val === 'To Do') color = 'var(--primary-color)';
        if (val === 'In Progress') color = 'var(--in-progress-color)';
        if (val === 'Done') color = 'var(--done-color)';
        if (val === 'Blocked') color = '#ef4444';
      }

      if (type === 'priority') {
        bg = 'var(--bg-dark)';
        if (val === 'High') color = '#ef4444';
        if (val === 'Medium') color = 'var(--in-progress-color)';
        if (val === 'Low') color = 'var(--done-color)';
      }

      return {
        display: 'inline-block',
        padding: '4px 12px',
        borderRadius: '999px',
        fontSize: '12px',
        fontWeight: '500',
        color,
        backgroundColor: bg,
        border,
        textAlign: 'center',
        whiteSpace: 'nowrap'
      };
    },
    actionBtn: {
      background: 'none',
      border: 'none',
      color: 'var(--text-muted)',
      cursor: 'pointer',
      padding: '6px',
      borderRadius: '6px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      transition: 'color 0.15s'
    },
    actionMenuPopup: {
      position: 'absolute',
      right: '0',
      top: 'calc(100% + 4px)',
      backgroundColor: '#181a20',
      border: '1px solid #2e333d',
      borderRadius: '12px',
      boxShadow: '0 16px 36px rgba(0,0,0,0.65), 0 4px 12px rgba(0,0,0,0.35)',
      zIndex: 50,
      minWidth: '190px',
      padding: '6px',
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
      animation: 'fadeIn 0.15s ease'
    },
    actionMenuItem: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      width: '100%',
      padding: '8px 12px',
      background: 'none',
      border: 'none',
      color: 'var(--text-main)',
      textAlign: 'left',
      cursor: 'pointer',
      fontSize: '13px',
      borderRadius: '8px',
      transition: 'background-color 0.15s'
    },
    actionMenuSubHeader: {
      padding: '6px 12px 2px',
      fontSize: '10px',
      fontWeight: 700,
      color: 'var(--text-muted)',
      textTransform: 'uppercase',
      letterSpacing: '0.08em'
    },
    actionMenuDivider: {
      height: '1px',
      backgroundColor: '#262933',
      margin: '4px 2px'
    },
    pagination: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '16px',
      borderTop: '1px solid var(--border-color)'
    },
    pageButtons: {
      display: 'flex',
      gap: '8px'
    },
    pageBtn: (active) => ({
      background: active ? 'var(--primary-color)' : 'var(--bg-dark)',
      color: active ? 'white' : 'var(--text-main)',
      border: '1px solid var(--border-color)',
      borderRadius: '6px',
      width: '32px',
      height: '32px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: 'pointer'
    }),
    modalOverlay: {
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.65)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100
    },
    modalContent: {
      backgroundColor: 'var(--bg-panel)',
      borderRadius: '12px',
      padding: '24px',
      width: '100%',
      maxWidth: '460px',
      border: '1px solid var(--border-color)',
      boxShadow: 'var(--shadow-xl)',
      maxHeight: '90vh',
      overflowY: 'auto'
    },
    formGroup: {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      marginBottom: '16px'
    },
    label: {
      fontSize: '13px',
      fontWeight: 500,
      color: 'var(--text-muted)'
    },
    modalInput: {
      width: '100%',
      backgroundColor: 'var(--bg-dark)',
      border: '1px solid var(--border-color)',
      color: 'var(--text-main)',
      padding: '10px 12px',
      borderRadius: '8px',
      fontSize: '14px',
      outline: 'none',
      boxSizing: 'border-box'
    },
    modalTextarea: {
      width: '100%',
      backgroundColor: 'var(--bg-dark)',
      border: '1px solid var(--border-color)',
      color: 'var(--text-main)',
      padding: '10px 12px',
      borderRadius: '8px',
      fontSize: '14px',
      outline: 'none',
      boxSizing: 'border-box',
      minHeight: '80px',
      fontFamily: 'inherit',
      resize: 'vertical'
    },
    modalActions: {
      display: 'flex',
      justifyContent: 'flex-end',
      gap: '12px',
      marginTop: '24px'
    },
    btnCancel: {
      background: 'transparent',
      border: '1px solid var(--border-color)',
      color: 'var(--text-main)',
      padding: '8px 16px',
      borderRadius: '8px',
      cursor: 'pointer'
    },
    btnSave: {
      backgroundColor: 'var(--primary-color)',
      border: 'none',
      color: 'white',
      padding: '8px 18px',
      borderRadius: '8px',
      fontWeight: 600,
      cursor: 'pointer'
    },
    emptyState: {
      padding: '48px',
      textAlign: 'center',
      color: 'var(--text-muted)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '16px'
    },
    drawerBackdrop: {
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.5)',
      backdropFilter: 'blur(2px)',
      zIndex: 90
    },
    drawer: {
      position: 'fixed',
      top: 0, right: 0, bottom: 0,
      width: '480px',
      maxWidth: '92vw',
      backgroundColor: 'var(--bg-sidebar)',
      borderLeft: '1px solid var(--border-color)',
      zIndex: 95,
      display: 'flex',
      flexDirection: 'column',
      boxShadow: 'var(--shadow-xl)',
      animation: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
    }
  };

  const getTypeIconProps = (type) => {
    switch (type) {
      case 'Bug': return { icon: '🐛', bg: '#ef444433' };
      case 'Task': return { icon: '📌', bg: '#f9731633' };
      case 'Improvement': return { icon: '✨', bg: '#a855f733' };
      default: return { icon: '📋', bg: '#3b82f633' };
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const renderSortIcon = (key) => {
    if (sortConfig.key !== key) return null;
    return sortConfig.direction === 'asc' ? <ArrowUp size={14} style={{ marginLeft: 4 }} /> : <ArrowDown size={14} style={{ marginLeft: 4 }} />;
  };

  return (
    <div style={s.container}>
      <style dangerouslySetInnerHTML={{
        __html: `
          @keyframes slideInRight {
            from { transform: translateX(100%); }
            to { transform: translateX(0); }
          }
          @keyframes fadeIn {
            from { opacity: 0; transform: translateY(-4px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `
      }} />

      {/* Header */}
      <div style={s.header}>
        <div>
          <h1 style={s.title}>Tracker</h1>
          <p style={s.subtitle}>Track and manage all team explorations and features</p>
        </div>
        <button style={s.addButton} onClick={openAddModal}>
          <Plus size={18} />
          Add Item
        </button>
      </div>

      {/* Stats Summary Cards */}
      <div style={s.statsRow}>
        <div style={s.statCard}>
          <div style={s.statHeader}>
            <div style={s.statIcon('#3b82f6')}><ClipboardList size={20} /></div>
            Total Items
          </div>
          <h2 style={s.statCount}>{stats.total}</h2>
          <p style={s.statSub}>All tracked items</p>
        </div>
        <div style={s.statCard}>
          <div style={s.statHeader}>
            <div style={s.statIcon('var(--todo-color)')}><Circle size={20} /></div>
            To Do
          </div>
          <h2 style={s.statCount}>{stats.todo}</h2>
          <p style={s.statSub}>Not started</p>
        </div>
        <div style={s.statCard}>
          <div style={s.statHeader}>
            <div style={s.statIcon('var(--in-progress-color)')}><Clock size={20} /></div>
            In Progress
          </div>
          <h2 style={s.statCount}>{stats.inProgress}</h2>
          <p style={s.statSub}>Currently working</p>
        </div>
        <div style={s.statCard}>
          <div style={s.statHeader}>
            <div style={s.statIcon('var(--done-color)')}><CheckCircle2 size={20} /></div>
            Done
          </div>
          <h2 style={s.statCount}>{stats.done}</h2>
          <p style={s.statSub}>Completed</p>
        </div>
        <div style={s.statCard}>
          <div style={s.statHeader}>
            <div style={s.statIcon('#ef4444')}><XCircle size={20} /></div>
            Blocked
          </div>
          <h2 style={s.statCount}>{stats.blocked}</h2>
          <p style={s.statSub}>Blocked items</p>
        </div>
      </div>

      {/* Filters Bar with Custom Designed Dropdowns */}
      <div style={s.filtersBar}>
        <div style={s.searchInputWrapper}>
          <Search style={s.searchIcon} />
          <input
            type="text"
            placeholder="Search items..."
            style={s.input}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {/* Custom Status Dropdown */}
        <div style={{ position: 'relative' }} ref={statusDropdownRef}>
          <button
            type="button"
            style={s.customFilterBtn(statusFilter !== 'All Status')}
            onClick={() => {
              setIsStatusDropdownOpen(!isStatusDropdownOpen);
              setIsPriorityDropdownOpen(false);
            }}
          >
            {statusFilter !== 'All Status' && (
              <span style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: getStatusColor(statusFilter)
              }} />
            )}
            <span>{statusFilter}</span>
            <ChevronDown size={14} style={{ opacity: 0.6, transform: isStatusDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
          </button>

          {isStatusDropdownOpen && (
            <div style={s.filterDropdownPopup}>
              {['All Status', 'To Do', 'In Progress', 'Done', 'Blocked'].map((status) => {
                const isSelected = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    style={s.filterDropdownItem(isSelected)}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                    onClick={() => {
                      setStatusFilter(status);
                      setIsStatusDropdownOpen(false);
                      setPage(1);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {status !== 'All Status' && (
                        <span style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          backgroundColor: getStatusColor(status)
                        }} />
                      )}
                      <span>{status}</span>
                    </div>
                    {isSelected && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Custom Priority Dropdown */}
        <div style={{ position: 'relative' }} ref={priorityDropdownRef}>
          <button
            type="button"
            style={s.customFilterBtn(priorityFilter !== 'All Priority')}
            onClick={() => {
              setIsPriorityDropdownOpen(!isPriorityDropdownOpen);
              setIsStatusDropdownOpen(false);
            }}
          >
            {priorityFilter !== 'All Priority' && (
              <span style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: getPriorityColor(priorityFilter)
              }} />
            )}
            <span>{priorityFilter}</span>
            <ChevronDown size={14} style={{ opacity: 0.6, transform: isPriorityDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
          </button>

          {isPriorityDropdownOpen && (
            <div style={s.filterDropdownPopup}>
              {['All Priority', 'High', 'Medium', 'Low'].map((priority) => {
                const isSelected = priorityFilter === priority;
                return (
                  <button
                    key={priority}
                    type="button"
                    style={s.filterDropdownItem(isSelected)}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                    onClick={() => {
                      setPriorityFilter(priority);
                      setIsPriorityDropdownOpen(false);
                      setPage(1);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {priority !== 'All Priority' && (
                        <span style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          backgroundColor: getPriorityColor(priority)
                        }} />
                      )}
                      <span>{priority}</span>
                    </div>
                    {isSelected && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Clear filters pill if any filter active */}
        {(statusFilter !== 'All Status' || priorityFilter !== 'All Priority' || search) && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter('All Status');
              setPriorityFilter('All Priority');
              setSearch('');
              setPage(1);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '8px 12px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '8px',
              color: '#ef4444',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              marginLeft: '4px'
            }}
          >
            <X size={13} /> Clear filters
          </button>
        )}
      </div>

      {/* Data Table */}
      <div style={s.tableContainer}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th} onClick={() => handleSort('title')}>
                <div style={{ display: 'flex', alignItems: 'center' }}>Title {renderSortIcon('title')}</div>
              </th>
              <th style={s.th} onClick={() => handleSort('status')}>
                <div style={{ display: 'flex', alignItems: 'center' }}>Status {renderSortIcon('status')}</div>
              </th>
              <th style={s.th} onClick={() => handleSort('priority')}>
                <div style={{ display: 'flex', alignItems: 'center' }}>Priority {renderSortIcon('priority')}</div>
              </th>
              <th style={s.th} onClick={() => handleSort('updated_at')}>
                <div style={{ display: 'flex', alignItems: 'center' }}>Updated {renderSortIcon('updated_at')}</div>
              </th>
              <th style={{ ...s.th, width: '60px', cursor: 'default' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" style={{ ...s.td, textAlign: 'center', padding: '32px' }}>Loading...</td>
              </tr>
            ) : paginatedItems.length === 0 ? (
              <tr>
                <td colSpan="5" style={s.td}>
                  <div style={s.emptyState}>
                    <Target size={48} opacity={0.5} />
                    <p style={{ margin: 0 }}>No tracker items match your filters. Add an item to get started!</p>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedItems.map(item => {
                const typeIcon = getTypeIconProps(item.type);
                const parsedLinks = safeParseLinks(item.links);
                const hasDesc = !!(item.description && item.description.trim());
                const isSelected = selectedItem?.id === item.id;

                return (
                  <tr
                    key={item.id}
                    style={{
                      ...s.tr,
                      backgroundColor: isSelected ? 'rgba(99, 102, 241, 0.08)' : 'transparent'
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-panel-hover)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                    onClick={() => openDrawer(item)}
                  >
                    <td style={s.td}>
                      <div style={s.titleCell}>
                        <div style={s.typeIconWrapper(item.type)}>
                          {typeIcon.icon}
                        </div>
                        <div>
                          <div style={s.titleText}>{item.title}</div>
                          <div style={s.typeText}>
                            <span>{item.type}</span>
                            {hasDesc && (
                              <span style={s.metaBadge} title="Has description notes">
                                <FileText size={11} /> Notes
                              </span>
                            )}
                            {parsedLinks.length > 0 && (
                              <span style={s.metaBadge} title={`${parsedLinks.length} source links`}>
                                <Link2 size={11} /> {parsedLinks.length} {parsedLinks.length === 1 ? 'source' : 'sources'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={s.td}>
                      <span style={s.pill('status', item.status)}>{item.status}</span>
                    </td>
                    <td style={s.td}>
                      <span style={s.pill('priority', item.priority)}>{item.priority}</span>
                    </td>
                    <td style={s.td}>
                      {formatDate(item.updated_at || item.created_at)}
                    </td>
                    <td style={{ ...s.td, position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        style={s.actionBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuId(activeMenuId === item.id ? null : item.id);
                        }}
                      >
                        <MoreHorizontal size={20} />
                      </button>

                      {/* Redesigned Sleek Action Menu */}
                      {activeMenuId === item.id && (
                        <div style={s.actionMenuPopup} ref={menuRef}>
                          <button
                            style={s.actionMenuItem}
                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)'}
                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                            onClick={() => {
                              openDrawer(item);
                              setActiveMenuId(null);
                            }}
                          >
                            <ExternalLink size={14} color="var(--primary-color)" />
                            <span style={{ fontWeight: 500 }}>View Details</span>
                          </button>

                          <button
                            style={s.actionMenuItem}
                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)'}
                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                            onClick={() => openEditModal(item)}
                          >
                            <Edit size={14} color="var(--text-muted)" />
                            <span>Quick Edit</span>
                          </button>

                          <div style={s.actionMenuDivider} />

                          <div style={s.actionMenuSubHeader}>Status</div>
                          {[
                            { label: 'To Do', color: 'var(--primary-color)' },
                            { label: 'In Progress', color: 'var(--in-progress-color)' },
                            { label: 'Done', color: 'var(--done-color)' },
                            { label: 'Blocked', color: '#ef4444' }
                          ].map(st => (
                            <button
                              key={st.label}
                              style={{
                                ...s.actionMenuItem,
                                justifyContent: 'space-between',
                                color: item.status === st.label ? 'var(--text-main)' : 'var(--text-muted)',
                                fontWeight: item.status === st.label ? 600 : 400
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)'}
                              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                              onClick={() => handleDirectUpdate(item.id, 'status', st.label)}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: st.color }} />
                                <span>{st.label}</span>
                              </div>
                              {item.status === st.label && <Check size={13} color="var(--primary-color)" />}
                            </button>
                          ))}

                          <div style={s.actionMenuDivider} />

                          <button
                            style={{
                              ...s.actionMenuItem,
                              color: '#ef4444'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)'}
                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                            onClick={() => handleDelete(item.id)}
                          >
                            <Trash2 size={14} />
                            <span>Delete Item</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Pagination */}
        {filteredAndSortedItems.length > 0 && (
          <div style={s.pagination}>
            <div style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
              Showing {(page - 1) * itemsPerPage + 1} to {Math.min(page * itemsPerPage, filteredAndSortedItems.length)} of {filteredAndSortedItems.length} items
            </div>
            <div style={s.pageButtons}>
              <button
                style={s.pageBtn(false)}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft size={16} />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  style={s.pageBtn(page === p)}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              ))}

              <button
                style={s.pageBtn(false)}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over Detail Drawer */}
      {isDrawerOpen && selectedItem && (
        <>
          <div style={s.drawerBackdrop} onClick={closeDrawer} />
          <div style={s.drawer}>
            {/* Drawer Top Navigation - No accidental delete button next to close */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={s.pill('status', selectedItem.status)}>{selectedItem.status}</span>
                <span style={s.pill('priority', selectedItem.priority)}>{selectedItem.priority}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  title="Close (Esc)"
                  style={s.actionBtn}
                  onClick={closeDrawer}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Drawer Scrollable Content */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* Title & Type */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <span style={s.typeIconWrapper(selectedItem.type)}>
                    {getTypeIconProps(selectedItem.type).icon}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {selectedItem.type.toUpperCase()}
                  </span>
                </div>

                {isEditingTitle ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input
                      type="text"
                      style={s.modalInput}
                      value={drawerTitle}
                      onChange={(e) => setDrawerTitle(e.target.value)}
                      autoFocus
                    />
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button style={s.btnSave} onClick={handleSaveDrawerTitle}>Save</button>
                      <button style={s.btnCancel} onClick={() => { setIsEditingTitle(false); setDrawerTitle(selectedItem.title); }}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{ fontSize: '20px', fontWeight: 'bold', lineHeight: 1.4, cursor: 'pointer' }}
                    onClick={() => setIsEditingTitle(true)}
                    title="Click to edit title"
                  >
                    {selectedItem.title}
                  </div>
                )}
              </div>

              {/* Status & Priority Quick Selectors */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                padding: '12px',
                backgroundColor: 'var(--bg-panel)',
                borderRadius: '10px',
                border: '1px solid var(--border-color)'
              }}>
                <div>
                  <label style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Status</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['To Do', 'In Progress', 'Done', 'Blocked'].map(st => {
                      const isCur = selectedItem.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleDirectUpdate(selectedItem.id, 'status', st)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: isCur ? `1px solid ${getStatusColor(st)}` : '1px solid var(--border-color)',
                            backgroundColor: isCur ? 'rgba(255,255,255,0.08)' : 'var(--bg-dark)',
                            color: isCur ? getStatusColor(st) : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: isCur ? 600 : 400,
                            cursor: 'pointer'
                          }}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Priority</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {['High', 'Medium', 'Low'].map(pr => {
                      const isCur = selectedItem.priority === pr;
                      return (
                        <button
                          key={pr}
                          type="button"
                          onClick={() => handleDirectUpdate(selectedItem.id, 'priority', pr)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: isCur ? `1px solid ${getPriorityColor(pr)}` : '1px solid var(--border-color)',
                            backgroundColor: isCur ? 'rgba(255,255,255,0.08)' : 'var(--bg-dark)',
                            color: isCur ? getPriorityColor(pr) : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: isCur ? 600 : 400,
                            cursor: 'pointer'
                          }}
                        >
                          {pr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Description / Notes Section */}
              <div style={{
                padding: '16px',
                backgroundColor: 'var(--bg-panel)',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '14px' }}>
                    <FileText size={16} color="var(--primary-color)" />
                    Description & Notes
                  </div>
                  {!isEditingDesc && (
                    <button
                      onClick={() => setIsEditingDesc(true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary-color)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      {selectedItem.description ? 'Edit' : '+ Add Notes'}
                    </button>
                  )}
                </div>

                {isEditingDesc ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <textarea
                      style={{ ...s.modalTextarea, minHeight: '120px' }}
                      placeholder="Enter specifications, notes, links, or context. URLs automatically become clickable..."
                      value={drawerDesc}
                      onChange={(e) => setDrawerDesc(e.target.value)}
                      autoFocus
                    />
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                      <button style={s.btnCancel} onClick={() => { setIsEditingDesc(false); setDrawerDesc(selectedItem.description || ''); }}>Cancel</button>
                      <button style={s.btnSave} onClick={handleSaveDrawerDescription}>Save Notes</button>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    fontSize: '14px',
                    lineHeight: 1.6,
                    color: selectedItem.description ? 'var(--text-main)' : 'var(--text-muted)',
                    whiteSpace: 'pre-wrap',
                    minHeight: '40px'
                  }}>
                    {selectedItem.description ? (
                      renderDescriptionWithLinks(selectedItem.description)
                    ) : (
                      <span style={{ fontStyle: 'italic', fontSize: '13px' }}>
                        No description or notes added yet. Click &quot;+ Add Notes&quot; to add specifications or context.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Reference Links & Sources Section */}
              <div style={{
                padding: '16px',
                backgroundColor: 'var(--bg-panel)',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '14px' }}>
                    <Link2 size={16} color="var(--primary-color)" />
                    Reference Sources & Links
                    <span style={{
                      fontSize: '11px',
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      padding: '1px 6px',
                      borderRadius: '10px'
                    }}>
                      {safeParseLinks(selectedItem.links).length}
                    </span>
                  </div>
                </div>

                {/* List of Attached Links */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {safeParseLinks(selectedItem.links).length === 0 ? (
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      No links attached yet. Add PRs, Figma links, docs, or research sources below.
                    </div>
                  ) : (
                    safeParseLinks(selectedItem.links).map((link) => {
                      const isCopied = copiedLinkId === link.id;
                      return (
                        <div
                          key={link.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            backgroundColor: 'var(--bg-dark)',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            gap: '8px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', flex: 1 }}>
                            <Globe size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <a
                                href={link.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '13px',
                                  fontWeight: 600,
                                  color: 'var(--primary-color)',
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                {link.label || 'Link'}
                                <ExternalLink size={11} />
                              </a>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {link.url}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                            <button
                              title={isCopied ? 'Copied!' : 'Copy URL'}
                              style={{ ...s.actionBtn, padding: '4px', color: isCopied ? 'var(--done-color)' : 'var(--text-muted)' }}
                              onClick={() => handleCopyLink(link.url, link.id)}
                            >
                              {isCopied ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                            <button
                              title="Remove Link"
                              style={{ ...s.actionBtn, padding: '4px', color: '#ef4444' }}
                              onClick={() => handleRemoveLinkFromDrawer(link.id)}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Form to Add Link */}
                <form
                  onSubmit={handleAddLinkToDrawer}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    marginTop: '8px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--border-color)'
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>+ Add Link / Source</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Label (e.g. PR, Figma)"
                      style={{ ...s.modalInput, padding: '8px 10px', fontSize: '13px' }}
                      value={newLinkLabel}
                      onChange={(e) => setNewLinkLabel(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="URL (https://...)"
                      style={{ ...s.modalInput, padding: '8px 10px', fontSize: '13px' }}
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      ...s.btnSave,
                      padding: '7px 12px',
                      fontSize: '12px',
                      alignSelf: 'flex-end',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Plus size={14} /> Add Source Link
                  </button>
                </form>
              </div>

              {/* Timestamp Details */}
              <div style={{
                fontSize: '12px',
                color: 'var(--text-muted)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                padding: '0 4px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Calendar size={13} />
                  <span>Created: {formatDateTime(selectedItem.created_at)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={13} />
                  <span>Last updated: {formatDateTime(selectedItem.updated_at || selectedItem.created_at)}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Modal */}
      {error && !isModalOpen && <p className="request-error" role="alert">{error} <button onClick={() => { setError(''); fetchItems(); }}>Reload</button></p>}
      {isModalOpen && (
        <Dialog label={modalMode === 'add' ? 'Add tracker item' : 'Edit tracker item'} onClose={() => { if (!saving) setIsModalOpen(false); }}>
          <div style={s.modalContent}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>{modalMode === 'add' ? 'Add New Item' : 'Edit Item'}</h2>
              <button style={s.actionBtn} onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {error && <p className="request-error" role="alert">{error}</p>}
            <form onSubmit={handleModalSubmit}>
              <div style={s.formGroup}>
                <label style={s.label}>Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Adobe response email sub tasks divide"
                  style={s.modalInput}
                  value={formData.title}
                  onChange={e => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={s.formGroup}>
                  <label style={s.label}>Type</label>
                  <select
                    style={s.modalInput}
                    value={formData.type}
                    onChange={e => setFormData({ ...formData, type: e.target.value })}
                  >
                    <option value="Feature">Feature</option>
                    <option value="Bug">Bug</option>
                    <option value="Task">Task</option>
                    <option value="Improvement">Improvement</option>
                  </select>
                </div>

                <div style={s.formGroup}>
                  <label style={s.label}>Priority</label>
                  <select
                    style={s.modalInput}
                    value={formData.priority}
                    onChange={e => setFormData({ ...formData, priority: e.target.value })}
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div style={s.formGroup}>
                <label style={s.label}>Status</label>
                <select
                  style={s.modalInput}
                  value={formData.status}
                  onChange={e => setFormData({ ...formData, status: e.target.value })}
                >
                  <option value="To Do">To Do</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Done">Done</option>
                  <option value="Blocked">Blocked</option>
                </select>
              </div>

              <div style={s.formGroup}>
                <label style={s.label}>Description & Notes (Optional)</label>
                <textarea
                  style={s.modalTextarea}
                  placeholder="Add details, background notes, or specifications..."
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              {modalMode === 'add' && (
                <div style={s.formGroup}>
                  <label style={s.label}>Reference Source / Link (Optional)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Label (e.g. Figma, PR)"
                      style={{ ...s.modalInput, fontSize: '13px' }}
                      value={formData.initialLinkLabel}
                      onChange={e => setFormData({ ...formData, initialLinkLabel: e.target.value })}
                    />
                    <input
                      type="text"
                      placeholder="URL (https://...)"
                      style={{ ...s.modalInput, fontSize: '13px' }}
                      value={formData.initialLink}
                      onChange={e => setFormData({ ...formData, initialLink: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div style={s.modalActions}>
                <button type="button" style={s.btnCancel} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" disabled={saving} style={s.btnSave}>{modalMode === 'add' ? 'Create Item' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default Tracker;
