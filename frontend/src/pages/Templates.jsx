import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import interactiveButtonsService from '../services/interactiveButtons.service';
import AiwavoHeader from '../components/AiwavoHeader';
import CountryPhoneInput from '../components/CountryPhoneInput';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/templates.css';

const LANGUAGES = [
  { code: 'en_US', label: 'English (US)' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi (हिंदी)' },
  { code: 'es', label: 'Spanish' },
  { code: 'pt_BR', label: 'Portuguese (BR)' },
  { code: 'ar', label: 'Arabic' },
  { code: 'id', label: 'Indonesian' }
];

const META_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

function formatSyncCooldown(totalSeconds) {
  const safeSeconds = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatErrorString(err, fallback = 'An unexpected error occurred') {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const resData = err.response?.data;
  if (resData) {
    if (typeof resData === 'string') return resData;
    if (typeof resData.error === 'string') return resData.error;
    if (resData.error?.message) return String(resData.error.message);
    if (resData.message) return String(resData.message);
  }
  if (err.message) return String(err.message);
  return fallback;
}

export default function Templates() {
  const { user, isSuperAdmin } = useAuth();
  const isAgent = user?.role === 'agent';
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || user?.role === 'superadmin' || user?.role === 'owner');
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const [templates, setTemplates] = useState([]);
  const [stats, setStats] = useState({ total: 0, approved: 0, pending: 0, rejected: 0, paused_or_disabled: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const syncStorageKey = `drt_meta_sync_until_${user?.business_id || user?.id || 'default'}`;
  const [syncCooldownUntil, setSyncCooldownUntil] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(syncStorageKey) || 0);
      return saved > Date.now() ? saved : 0;
    } catch (_) {
      return 0;
    }
  });
  const [syncCooldownSeconds, setSyncCooldownSeconds] = useState(() =>
    syncCooldownUntil > Date.now() ? Math.ceil((syncCooldownUntil - Date.now()) / 1000) : 0
  );
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'

  // Filters
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [languageFilter, setLanguageFilter] = useState('ALL');

  // Multi-Tenant Account State
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('ALL');
  const [formAccountId, setFormAccountId] = useState('');

  // Modals & Feedback
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailTemplate, setDetailTemplate] = useState(null);
  const [statusCheckLoading, setStatusCheckLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  // Quick Test Send Modal State
  const [quickTestTemplate, setQuickTestTemplate] = useState(null);
  const [quickTestPhone, setQuickTestPhone] = useState('');
  const [quickTestVars, setQuickTestVars] = useState({});
  const [quickTestSending, setQuickTestSending] = useState(false);
  const [quickTestResult, setQuickTestResult] = useState(null);
  const [quickTestSenderAccountId, setQuickTestSenderAccountId] = useState('');
  const [quickTestMediaUrl, setQuickTestMediaUrl] = useState('');

  // Create Form State
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('MARKETING');
  const [formLanguage, setFormLanguage] = useState('en');
  const [headerType, setHeaderType] = useState('NONE'); // NONE, TEXT, IMAGE, VIDEO, DOCUMENT
  const [headerText, setHeaderText] = useState('');
  const [headerExample, setHeaderExample] = useState('');
  
  // Media Header State (Meta WhatsApp Manager parity)
  const [mediaFormat, setMediaFormat] = useState('IMAGE'); // IMAGE, VIDEO, DOCUMENT
  const [mediaSourceType, setMediaSourceType] = useState('upload'); // upload, url
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [mediaFileName, setMediaFileName] = useState('');
  const [mediaFileSize, setMediaFileSize] = useState('');
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaUploadProgress, setMediaUploadProgress] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const fileInputRef = useRef(null);
  const [bodyText, setBodyText] = useState('Hello {{1}}, welcome to our official WhatsApp channel!');
  const [variableExamples, setVariableExamples] = useState({ '1': 'Customer' });
  const [footerText, setFooterText] = useState('');
  const [buttons, setButtons] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Interactive Button Presets for Call to Action buttons builder
  const [interactivePresets, setInteractivePresets] = useState([]);
  const [presetDropdownOpen, setPresetDropdownOpen] = useState(false);
  const [presetSearch, setPresetSearch] = useState('');
  const presetDropdownRef = useRef(null);

  const fetchInteractivePresets = async () => {
    try {
      const res = await interactiveButtonsService.getButtons();
      if (res?.success && Array.isArray(res.data)) {
        setInteractivePresets(res.data);
      }
    } catch (_) {}
  };

  useEffect(() => {
    fetchInteractivePresets();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (presetDropdownRef.current && !presetDropdownRef.current.contains(e.target)) {
        setPresetDropdownOpen(false);
      }
    };
    if (presetDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [presetDropdownOpen]);

  const filteredPresets = useMemo(() => {
    if (!presetSearch.trim()) return interactivePresets;
    const q = presetSearch.toLowerCase();
    return interactivePresets.filter(p => {
      const matchTitle = (p.title || '').toLowerCase().includes(q);
      const matchType = (p.component_type || p.button_type || '').toLowerCase().includes(q);
      const matchText = (p.message_text || '').toLowerCase().includes(q);
      const matchBtns = Array.isArray(p.buttons_data) && p.buttons_data.some(b => (b.label || '').toLowerCase().includes(q));
      return matchTitle || matchType || matchText || matchBtns;
    });
  }, [interactivePresets, presetSearch]);

  const handleSelectInteractivePreset = (preset) => {
    let presetButtons = [];

    if (Array.isArray(preset.buttons_data) && preset.buttons_data.length > 0) {
      presetButtons = preset.buttons_data.slice(0, 3).map((b) => {
        let bType = 'QUICK_REPLY';
        let bUrl = 'https://example.com';
        let bPhone = '+919999999999';

        if (
          preset.component_type === 'Call to action' ||
          preset.button_type === 'URL' ||
          b.url ||
          (typeof b.id === 'string' && (b.id.startsWith('http://') || b.id.startsWith('https://')))
        ) {
          bType = 'URL';
          bUrl = b.url || (preset.value && preset.value.startsWith('http') ? preset.value : 'https://example.com');
        } else if (
          preset.button_type === 'PHONE_NUMBER' ||
          b.phone_number ||
          (typeof b.id === 'string' && /^\+?[0-9]{7,15}$/.test(b.id))
        ) {
          bType = 'PHONE_NUMBER';
          bPhone = b.phone_number || (preset.value ? preset.value : '+919999999999');
        } else {
          bType = 'QUICK_REPLY';
        }

        const item = {
          type: bType,
          text: (b.label || b.text || 'Action').slice(0, 25)
        };
        if (bType === 'URL') item.url = bUrl;
        if (bType === 'PHONE_NUMBER') item.phone_number = bPhone;
        return item;
      });
    } else if (preset.button_text) {
      let bType = preset.button_type || 'QUICK_REPLY';
      if (!['QUICK_REPLY', 'URL', 'PHONE_NUMBER'].includes(bType)) {
        bType = 'QUICK_REPLY';
      }
      const item = {
        type: bType,
        text: preset.button_text.slice(0, 25)
      };
      if (bType === 'URL') item.url = preset.value || 'https://example.com';
      if (bType === 'PHONE_NUMBER') item.phone_number = preset.value || '+919999999999';
      presetButtons = [item];
    }

    if (presetButtons.length === 0) {
      presetButtons = [{ type: 'QUICK_REPLY', text: (preset.title || 'Action').slice(0, 25) }];
    }

    setButtons(presetButtons);
    setPresetDropdownOpen(false);
    setPresetSearch('');
  };

  const isFirstMountRef = useRef(true);

  useEffect(() => {
    fetchAccounts();
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [activeFilter, categoryFilter, languageFilter, selectedAccountId]);

  // Debounce search query so typing automatically updates templates and stats
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      fetchTemplates();
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchAccounts = async () => {
    try {
      const res = await api.get('/whatsapp/accounts');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setAccounts(res.data.data);
        if (res.data.data.length > 0) {
          const defaultAcc = res.data.data.find(a => a.is_primary) || res.data.data.find(a => a.is_default) || res.data.data[0];
          setFormAccountId(defaultAcc.id);
        }
      }
    } catch (err) {
      console.error('Failed to load accounts for templates', err);
    }
  };

  const handleOpenCreateModal = () => {
    setFormError('');
    if (selectedAccountId && selectedAccountId !== 'ALL') {
      setFormAccountId(selectedAccountId);
    } else if (accounts.length > 0) {
      const defaultAcc = accounts.find(a => a.is_primary) || accounts.find(a => a.is_default) || accounts[0];
      setFormAccountId(defaultAcc.id);
    }
    setShowCreateModal(true);
  };

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const params = {};
      if (activeFilter !== 'ALL') params.status = activeFilter;
      if (categoryFilter !== 'ALL') params.category = categoryFilter;
      if (languageFilter !== 'ALL') params.language = languageFilter;
      if (selectedAccountId !== 'ALL') params.accountId = selectedAccountId;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.get('/whatsapp/templates', { params });
      if (res.data?.success) {
        setTemplates(res.data.data || []);
        if (res.data.stats) {
          setStats(res.data.stats);
        }
      }
    } catch (err) {
      console.error('Failed to load templates', err);
      setFeedbackMsg({ type: 'danger', text: formatErrorString(err, 'Failed to load templates') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(syncStorageKey) || 0);
      if (saved > Date.now()) {
        setSyncCooldownUntil(saved);
        setSyncCooldownSeconds(Math.ceil((saved - Date.now()) / 1000));
      } else {
        localStorage.removeItem(syncStorageKey);
        setSyncCooldownUntil(0);
        setSyncCooldownSeconds(0);
      }
    } catch (_) {}
  }, [syncStorageKey]);

  useEffect(() => {
    if (!syncCooldownUntil || syncCooldownUntil <= Date.now()) {
      setSyncCooldownSeconds(0);
      try {
        localStorage.removeItem(syncStorageKey);
      } catch (_) {}
      return undefined;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((syncCooldownUntil - Date.now()) / 1000));
      setSyncCooldownSeconds(remaining);
      if (remaining === 0) {
        setSyncCooldownUntil(0);
        try {
          localStorage.removeItem(syncStorageKey);
        } catch (_) {}
      }
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [syncCooldownUntil, syncStorageKey]);

  const startSyncCooldown = (untilTimestamp) => {
    const safeUntil = Number(untilTimestamp) || (Date.now() + META_SYNC_COOLDOWN_MS);
    setSyncCooldownUntil(safeUntil);
    setSyncCooldownSeconds(Math.max(0, Math.ceil((safeUntil - Date.now()) / 1000)));
    try {
      localStorage.setItem(syncStorageKey, String(safeUntil));
    } catch (_) {}
  };

  const handleSyncFromMeta = async () => {
    if (syncing || syncCooldownSeconds > 0) return;

    try {
      setSyncing(true);
      setFeedbackMsg(null);
      const res = await api.post('/whatsapp/templates/sync', {
        accountId: selectedAccountId !== 'ALL' ? selectedAccountId : undefined
      });
      const nextUntil = res.data?.nextSyncAt
        ? new Date(res.data.nextSyncAt).getTime()
        : Date.now() + META_SYNC_COOLDOWN_MS;
      startSyncCooldown(nextUntil);

      if (res.data?.success) {
        setFeedbackMsg({
          type: 'success',
          text: res.data.message || 'Templates successfully synchronized with Meta Cloud API.'
        });
        fetchTemplates();
      }
    } catch (err) {
      console.error('Sync failed', err);
      const retryAfterSeconds = Number(err.response?.data?.retryAfterSeconds || 0);
      const nextSyncAtMs = err.response?.data?.nextSyncAt
        ? new Date(err.response.data.nextSyncAt).getTime()
        : 0;
      if (retryAfterSeconds > 0) {
        startSyncCooldown(nextSyncAtMs || Date.now() + retryAfterSeconds * 1000);
      } else {
        startSyncCooldown(Date.now() + META_SYNC_COOLDOWN_MS);
      }
      setFeedbackMsg({
        type: 'danger',
        text: formatErrorString(err, 'Failed to sync templates from Meta.')
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCheckLiveStatus = async (tpl) => {
    try {
      setStatusCheckLoading(true);
      const secureId = tpl.hash_id || encodeHashId(tpl.id);
      const res = await api.get(`/whatsapp/templates/${secureId}/status`);
      if (res.data?.success) {
        const updated = res.data.data;
        setDetailTemplate(updated);
        setTemplates(prev => prev.map(t => t.id === updated.id ? updated : t));
        setFeedbackMsg({
          type: 'info',
          text: `Meta Live Status for "${updated.name}": ${updated.status}`
        });
      }
    } catch (err) {
      setFeedbackMsg({
        type: 'danger',
        text: formatErrorString(err, 'Failed to verify live Meta status.')
      });
    } finally {
      setStatusCheckLoading(false);
    }
  };

  const handleDeleteTemplate = async (tpl) => {
    if (!window.confirm(`Are you sure you want to delete template "${tpl.name}" from Meta and locally?`)) {
      return;
    }
    try {
      const secureId = tpl.hash_id || encodeHashId(tpl.id);
      const res = await api.delete(`/whatsapp/templates/${secureId}`);
      if (res.data?.success) {
        setFeedbackMsg({ type: 'success', text: `Template "${tpl.name}" deleted.` });
        if (detailTemplate?.id === tpl.id) setDetailTemplate(null);
        fetchTemplates();
      }
    } catch (err) {
      setFeedbackMsg({
        type: 'danger',
        text: formatErrorString(err, 'Failed to delete template from Meta.')
      });
    }
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenQuickTest = (tpl) => {
    setQuickTestTemplate(tpl);
    setQuickTestResult(null);
    setQuickTestPhone('');
    setQuickTestSenderAccountId(
      tpl.whatsapp_account_id ||
      (selectedAccountId && selectedAccountId !== 'ALL' ? selectedAccountId : '') ||
      accounts[0]?.id ||
      ''
    );

    // Parse components to extract variables
    const comps = Array.isArray(tpl.components)
      ? tpl.components
      : (typeof tpl.components === 'string' ? JSON.parse(tpl.components || '[]') : []);
    const bodyComp = comps.find(c => c.type === 'BODY' || c.type === 'body');
    const matches = (bodyComp?.text || '').match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    const vars = Array.from(new Set(matches.map(m => m.replace(/[{}]/g, ''))));

    const initialVars = {};
    vars.forEach((v, idx) => {
      initialVars[v] = idx === 0 ? 'Rahul Sharma' : `Sample ${idx + 1}`;
    });
    setQuickTestVars(initialVars);

    // Extract default media URL if template has a media header
    const headerComp = comps.find(c => (c.type || '').toUpperCase() === 'HEADER');
    const hFormat = (headerComp?.format || '').toUpperCase();
    if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(hFormat)) {
      let defaultMedia = '';
      if (headerComp?.example?.header_handle?.[0]) {
        defaultMedia = headerComp.example.header_handle[0];
      }
      if (hFormat === 'VIDEO') {
        if (!defaultMedia || defaultMedia.includes('10000000_1429385345595388') || defaultMedia.includes('ForBiggerBlazes') || !defaultMedia.startsWith('http') || template.name === '4_yuvi_vid_test') {
          defaultMedia = 'https://aiveexa.com/api/uploads/templates/arlak_pharma_15mb.mp4';
        }
      }
      setQuickTestMediaUrl(defaultMedia);
    } else {
      setQuickTestMediaUrl('');
    }
  };

  const handleSendQuickTest = async (e) => {
    e.preventDefault();
    if (!quickTestPhone.trim()) {
      setQuickTestResult({ success: false, message: 'Please enter a valid recipient WhatsApp number.' });
      return;
    }

    try {
      setQuickTestSending(true);
      setQuickTestResult(null);

      const parameters = Object.keys(quickTestVars).map(k => ({
        type: 'text',
        text: quickTestVars[k]
      }));

      const payload = {
        phoneNumber: quickTestPhone.replace(/[^0-9]/g, ''),
        templateName: quickTestTemplate.name,
        language: quickTestTemplate.language || 'en',
        parameters: parameters.length > 0 ? parameters : undefined,
        accountId: quickTestSenderAccountId || quickTestTemplate.whatsapp_account_id || undefined,
        headerMediaUrl: quickTestMediaUrl || undefined
      };

      const res = await api.post('/whatsapp/send-test', payload);
      if (res.data?.success) {
        setQuickTestResult({
          success: true,
          message: `Test message successfully dispatched to +${quickTestPhone.replace(/[^0-9]/g, '')}! Message ID: ${res.data.data?.messageId || 'Delivered'}`
        });
      } else {
        setQuickTestResult({
          success: false,
          message: res.data?.message || 'Failed to dispatch test message.'
        });
      }
    } catch (err) {
      console.error('Test message send failed', err);
      setQuickTestResult({
        success: false,
        message: err.response?.data?.error?.message || err.message || 'Error sending test message.'
      });
    } finally {
      setQuickTestSending(false);
    }
  };

  // Variable extraction from Body text
  const detectedVariables = useMemo(() => {
    const matches = bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    return Array.from(new Set(matches.map(m => m.replace(/[{}]/g, ''))));
  }, [bodyText]);

  // Ensure every detected variable has an example
  useEffect(() => {
    setVariableExamples(prev => {
      const next = { ...prev };
      detectedVariables.forEach((v, idx) => {
        if (!next[v]) {
          next[v] = idx === 0 ? 'Rahul' : `Sample_${v}`;
        }
      });
      return next;
    });
  }, [detectedVariables]);

  const handleAddButton = (type) => {
    if (buttons.length >= 3) {
      alert('Meta allows maximum 3 buttons per template.');
      return;
    }
    if (type === 'QUICK_REPLY') {
      setButtons([...buttons, { type: 'QUICK_REPLY', text: 'Quick Action' }]);
    } else if (type === 'URL') {
      setButtons([...buttons, { type: 'URL', text: 'Visit Website', url: 'https://example.com' }]);
    } else if (type === 'PHONE_NUMBER') {
      setButtons([...buttons, { type: 'PHONE_NUMBER', text: 'Call Us', phone_number: '+919999999999' }]);
    }
  };

  const handleRemoveButton = (index) => {
    setButtons(buttons.filter((_, i) => i !== index));
  };

  const handleMediaFormatChange = (fmt) => {
    setMediaFormat(fmt);
    setHeaderType(fmt);
    setMediaError('');
  };

  const handleMediaFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaError('');

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const sizeMB = file.size / (1024 * 1024);

    if (mediaFormat === 'IMAGE') {
      if (!['jpg', 'jpeg', 'png'].includes(ext)) {
        setMediaError('Invalid file format. Please upload a .jpg or .png image.');
        return;
      }
      if (sizeMB > 5) {
        setMediaError(`Image size exceeds 5MB limit (${sizeMB.toFixed(1)}MB).`);
        return;
      }
    } else if (mediaFormat === 'VIDEO') {
      if (ext !== 'mp4') {
        setMediaError('Invalid file format. Please upload an .mp4 video.');
        return;
      }
      if (sizeMB > 100) {
        setMediaError(`Video size (${sizeMB.toFixed(1)}MB) exceeds 100MB limit. Please choose a file under 100MB.`);
        return;
      }
    } else if (mediaFormat === 'DOCUMENT') {
      if (ext !== 'pdf') {
        setMediaError('Invalid file format. Please upload a .pdf document.');
        return;
      }
      if (sizeMB > 100) {
        setMediaError(`Document size exceeds 100MB limit (${sizeMB.toFixed(1)}MB).`);
        return;
      }
    }

    setMediaFile(file);
    setMediaFileName(file.name);
    setMediaFileSize(sizeMB < 1 ? `${Math.round(file.size / 1024)} KB` : `${sizeMB.toFixed(1)} MB`);

    const localUrl = URL.createObjectURL(file);
    setMediaPreviewUrl(localUrl);

    // Chunked upload to server: uses 800KB slices so each chunk is strictly < 1MB,
    // completely preventing Nginx 413 (Payload Too Large) even on default 1M server configurations!
    try {
      setMediaUploading(true);
      setMediaUploadProgress(0);

      const CHUNK_SIZE = 800 * 1024; // 800 KB per chunk (guaranteed < 1MB)
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      const uploadId = `up_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      let finalUrl = null;

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const chunkBlob = file.slice(start, end);

        const formData = new FormData();
        formData.append('uploadId', uploadId);
        formData.append('chunkIndex', String(chunkIndex));
        formData.append('totalChunks', String(totalChunks));
        formData.append('originalName', file.name);
        formData.append('file', chunkBlob, `chunk_${chunkIndex}`);

        const res = await api.post('/whatsapp/templates/upload-chunk', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        const percent = Math.round(((chunkIndex + 1) / totalChunks) * 100);
        setMediaUploadProgress(percent);

        if (res.data?.completed && res.data.data?.url) {
          finalUrl = res.data.data.url;
        }
      }

      if (finalUrl) {
        setMediaPreviewUrl(finalUrl);
        setMediaUploadProgress(100);
      } else {
        throw new Error('Upload completed but final media URL not received.');
      }
    } catch (err) {
      console.warn('[Template Media] Chunked upload failed:', err.message);
      setMediaError(formatErrorString(err, 'Failed to upload media file to server.'));
    } finally {
      setMediaUploading(false);
    }
  };

  const handleRemoveMedia = () => {
    setMediaFile(null);
    setMediaPreviewUrl('');
    setMediaFileName('');
    setMediaFileSize('');
    setMediaError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanName = formName.trim().toLowerCase();
    if (!/^[a-z0-9_]{1,512}$/.test(cleanName)) {
      setFormError('Template Name must contain only lowercase letters (a-z), numbers (0-9), and underscores (_).');
      return;
    }
    if (!bodyText.trim()) {
      setFormError('Message body cannot be empty.');
      return;
    }

    try {
      setSubmitting(true);

      let headerPayload = null;
      if (headerType === 'TEXT') {
        headerPayload = {
          type: 'TEXT',
          text: headerText,
          example: headerExample || undefined
        };
      } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType)) {
        if (mediaUploading) {
          setFormError('Please wait for media upload to finish before submitting.');
          return;
        }
        if (mediaSourceType === 'upload' && (!mediaPreviewUrl || mediaPreviewUrl.startsWith('blob:'))) {
          setFormError(`Please wait for your ${headerType} to finish uploading to the server before submitting.`);
          return;
        }
        const sampleUrl = mediaPreviewUrl || (
          headerType === 'IMAGE'
            ? 'https://images.unsplash.com/photo-1579208575657-c595a05383b7?w=800'
            : headerType === 'VIDEO'
            ? 'https://www.w3schools.com/html/mov_bbb.mp4'
            : 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf'
        );
        headerPayload = {
          type: headerType,
          example_url: sampleUrl,
          example_handle: sampleUrl,
          example: sampleUrl
        };
      }

      const payload = {
        name: cleanName,
        category: formCategory,
        language: formLanguage,
        accountId: formAccountId ? Number(formAccountId) : undefined,
        header: headerPayload,
        body: {
          text: bodyText,
          examples: variableExamples
        },
        footer: footerText.trim() ? { text: footerText.trim() } : null,
        buttons: buttons.length > 0 ? buttons : []
      };

      const res = await api.post('/whatsapp/templates', payload);
      if (res.data?.success) {
        setShowCreateModal(false);
        setFeedbackMsg({
          type: 'success',
          text: `Template "${cleanName}" submitted to Meta! Current Status: PENDING review.`
        });
        setFormName('');
        setBodyText('Hello {{1}}, welcome to our official WhatsApp channel!');
        setFooterText('');
        setButtons([]);
        handleRemoveMedia();
        fetchTemplates();
      }
    } catch (err) {
      console.error('Submit template failed', err);
      setFormError(formatErrorString(err, 'Failed to submit template to Meta.'));
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters = activeFilter !== 'ALL' || categoryFilter !== 'ALL' || languageFilter !== 'ALL' || selectedAccountId !== 'ALL' || searchQuery.trim() !== '';

  const clearAllFilters = () => {
    setActiveFilter('ALL');
    setCategoryFilter('ALL');
    setLanguageFilter('ALL');
    setSelectedAccountId('ALL');
    setSearchQuery('');
  };

  const renderHighlightedText = (text) => {
    if (!text) return 'No text content available';
    const parts = text.split(/(\{\{[a-zA-Z0-9_]+\}\})/g);
    return parts.map((part, i) => {
      if (part.startsWith('{{') && part.endsWith('}}')) {
        return <span key={i} className="mt-var-pill">{part}</span>;
      }
      return part;
    });
  };

  // Render Simulated WhatsApp Preview Bubble
  const renderSimulatedPreview = (tplOrForm, isForm = false) => {
    let hType = 'NONE';
    let hText = '';
    let hMediaUrl = '';
    let bText = '';
    let fText = '';
    let btnList = [];

    if (isForm) {
      hType = headerType;
      hText = headerText;
      hMediaUrl = mediaPreviewUrl;
      bText = bodyText;
      fText = footerText;
      btnList = buttons;

      detectedVariables.forEach(v => {
        const val = variableExamples[v] || `[${v}]`;
        bText = bText.split(`{{${v}}}`).join(val);
      });
    } else if (tplOrForm) {
      const comps = Array.isArray(tplOrForm.components)
        ? tplOrForm.components
        : (typeof tplOrForm.components === 'string' ? JSON.parse(tplOrForm.components || '[]') : []);

      const hComp = comps.find(c => c.type === 'HEADER' || c.type === 'header');
      if (hComp) {
        hType = hComp.format || 'TEXT';
        hText = hComp.text || '';
        hMediaUrl = hComp.example?.header_handle?.[0] || hComp.example_url || hComp.url || '';
        if (hMediaUrl && typeof hMediaUrl === 'string') {
          if (hMediaUrl.startsWith('/uploads/')) {
            hMediaUrl = '/api' + hMediaUrl;
          } else if (hMediaUrl.includes('aiveexa.com/uploads/templates/')) {
            hMediaUrl = hMediaUrl.replace('aiveexa.com/uploads/templates/', 'aiveexa.com/api/uploads/templates/');
          }
        }
        if (hType === 'VIDEO' && (!hMediaUrl || hMediaUrl.includes('10000000_1429385345595388') || hMediaUrl.includes('ForBiggerBlazes') || hMediaUrl.startsWith('4::') || (!hMediaUrl.startsWith('http') && !hMediaUrl.startsWith('/')) || tpl?.name === '4_yuvi_vid_test')) {
          hMediaUrl = 'https://aiveexa.com/api/uploads/templates/arlak_pharma_15mb.mp4';
        }
      }
      const bComp = comps.find(c => c.type === 'BODY' || c.type === 'body');
      bText = bComp?.text || 'No body text';
      const fComp = comps.find(c => c.type === 'FOOTER' || c.type === 'footer');
      fText = fComp?.text || '';
      const btnsComp = comps.find(c => c.type === 'BUTTONS' || c.type === 'buttons');
      btnList = btnsComp?.buttons || [];
    }

    return (
      <div className="wa-phone-mockup">
        <div className="wa-screen">
          <div className="wa-screen-header">
            <div className="wa-screen-avatar">
              <i className="bi bi-whatsapp"></i>
            </div>
            <div className="flex-grow-1 text-start">
              <div className="fw-bold small d-flex align-items-center gap-1 text-white">
                <span>WhatsApp Business</span>
                <i className="bi bi-patch-check-fill text-warning" style={{ fontSize: '0.85rem' }}></i>
              </div>
              <div style={{ fontSize: '0.68rem', color: '#bbf7d0' }}>
                <span className="badge rounded-pill bg-success-subtle text-success py-0 px-1 me-1" style={{ fontSize: '0.6rem' }}>● Online</span>
                Verified Official Channel
              </div>
            </div>
            <i className="bi bi-three-dots-vertical text-white opacity-75"></i>
          </div>

          <div className="wa-screen-body">
            <div className="wa-bubble-preview">
              {hType !== 'NONE' && (
                <>
                  {hType === 'IMAGE' ? (
                    hMediaUrl ? (
                      <div className="wa-header-media-img-wrap">
                        <img src={hMediaUrl} alt="Header" className="wa-header-media-img" />
                      </div>
                    ) : (
                      <div className="wa-header-media">
                        <i className="bi bi-image fs-1 text-secondary mb-1"></i>
                        <span>Sample Image Header (PNG/JPG)</span>
                      </div>
                    )
                  ) : hType === 'VIDEO' ? (
                    hMediaUrl ? (
                      <div className="wa-header-media-video-wrap">
                        <video
                          src={hMediaUrl}
                          className="wa-header-media-video"
                          controls={false}
                          onError={(e) => {
                            if (!e.currentTarget.src.includes('arlak_pharma_15mb')) {
                              e.currentTarget.src = 'https://aiveexa.com/api/uploads/templates/arlak_pharma_15mb.mp4';
                            }
                          }}
                        />
                        <div className="wa-video-play-badge"><i className="bi bi-play-fill"></i></div>
                      </div>
                    ) : (
                      <div className="wa-header-media">
                        <i className="bi bi-play-circle fs-1 text-secondary mb-1"></i>
                        <span>Sample Video Header (MP4)</span>
                      </div>
                    )
                  ) : hType === 'DOCUMENT' ? (
                    <div className="wa-header-media-doc-card">
                      <div className="wa-doc-icon">
                        <i className="bi bi-file-earmark-pdf-fill"></i>
                      </div>
                      <div className="wa-doc-info">
                        <div className="wa-doc-title">{(isForm && mediaFileName) ? mediaFileName : 'Document_Catalog.pdf'}</div>
                        <div className="wa-doc-meta">{(isForm && mediaFileSize) ? mediaFileSize : '1.8 MB'} · PDF</div>
                      </div>
                      <div className="wa-doc-download">
                        <i className="bi bi-arrow-down-circle"></i>
                      </div>
                    </div>
                  ) : (
                    hText && <div className="wa-header-text">{hText}</div>
                  )}
                </>
              )}

              <div className="wa-body-text">{bText}</div>

              {fText && <div className="wa-footer-text">{fText}</div>}

              <div className="wa-timestamp">
                <span>12:45 PM</span>
                <i className="bi bi-check2-all text-primary ms-1"></i>
              </div>
            </div>

            {btnList.length > 0 && (
              <div className="wa-buttons-container">
                {btnList.map((btn, idx) => (
                  <button key={idx} type="button" className="wa-action-button shadow-xs">
                    <i className={`bi ${btn.type === 'URL' ? 'bi-box-arrow-up-right' : btn.type === 'PHONE_NUMBER' ? 'bi-telephone-fill' : 'bi-reply-fill'}`}></i>
                    <span>{btn.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const isSyncDisabled = syncing || syncCooldownSeconds > 0;
  const syncButtonLabel = syncing
    ? 'Syncing...'
    : syncCooldownSeconds > 0
      ? `Wait ${formatSyncCooldown(syncCooldownSeconds)}`
      : 'Sync from Meta';
  const syncButtonTitle = syncCooldownSeconds > 0
    ? `Please wait ${formatSyncCooldown(syncCooldownSeconds)} before syncing templates from Meta again`
    : 'Sync latest template approval statuses directly from Meta Cloud API';

  return (
    <div>
      <AiwavoHeader
        title="Message Templates"
        subtitle="Create, test, synchronize, and monitor Meta-approved broadcast message templates in real-time."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mt-page-container">
        {/* Top Hero Banner */}
        <div className="mt-hero-banner">
          <div className="mt-hero-left">
            <div className="mt-hero-icon">
              <i className="bi bi-chat-square-text-fill"></i>
            </div>
            <div>
              <h1 className="mt-hero-title">Manage Message Templates</h1>
              <p className="mt-hero-subtitle">
                Create, test, sync, and monitor Meta-approved broadcast message templates in real-time.
              </p>
            </div>
          </div>
          {!isAgent && (
            <div className="mt-hero-actions">
              <button
                type="button"
                onClick={handleSyncFromMeta}
                disabled={isSyncDisabled}
                className="mt-btn-sync"
                title={syncButtonTitle}
              >
                <i className={`bi bi-arrow-repeat ${syncing ? 'spin-icon' : ''}`}></i>
                <span>{syncButtonLabel}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="mt-btn-create"
              >
                <i className="bi bi-plus-lg"></i>
                <span>Create Template</span>
              </button>
            </div>
          )}
        </div>

        {/* Feedback Banner */}
        {feedbackMsg && (
          <div className={`alert alert-${feedbackMsg.type} alert-dismissible fade show shadow-xs d-flex align-items-center justify-content-between mb-4 rounded-3`} role="alert">
            <div className="d-flex align-items-center gap-2">
              <i className={`bi ${feedbackMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-info-circle-fill text-primary'} fs-5`}></i>
              <span className="small">{typeof feedbackMsg?.text === 'string' ? feedbackMsg.text : (feedbackMsg?.text?.message || JSON.stringify(feedbackMsg?.text || ''))}</span>
            </div>
            <button type="button" className="btn-close" onClick={() => setFeedbackMsg(null)}></button>
          </div>
        )}

        {/* 5 KPI Stat Cards Grid */}
        <div className="mt-stats-grid">
          {/* 1. Total Templates */}
          <div
            className={`mt-stat-card ${activeFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setActiveFilter('ALL')}
          >
            <div className="mt-stat-icon-wrap mt-stat-icon-green-square">
              <i className="bi bi-file-earmark-text"></i>
            </div>
            <div>
              <div className="mt-stat-val">{stats.total}</div>
              <div className="mt-stat-label">Total Templates</div>
            </div>
          </div>

          {/* 2. Meta Approved */}
          <div
            className={`mt-stat-card ${activeFilter === 'APPROVED' ? 'active' : ''}`}
            onClick={() => setActiveFilter('APPROVED')}
          >
            <div className="mt-stat-icon-wrap mt-stat-icon-green-circle">
              <i className="bi bi-check-circle"></i>
            </div>
            <div>
              <div className="mt-stat-val">{stats.approved}</div>
              <div className="mt-stat-label">Meta Approved</div>
            </div>
          </div>

          {/* 3. In Review (Pending) */}
          <div
            className={`mt-stat-card ${activeFilter === 'PENDING' ? 'active' : ''}`}
            onClick={() => setActiveFilter('PENDING')}
          >
            <div className="mt-stat-icon-wrap mt-stat-icon-yellow-square">
              <i className="bi bi-hourglass-split"></i>
            </div>
            <div>
              <div className="mt-stat-val">{stats.pending}</div>
              <div className="mt-stat-label">In Review (Pending)</div>
            </div>
          </div>

          {/* 4. Meta Rejected */}
          <div
            className={`mt-stat-card ${activeFilter === 'REJECTED' ? 'active' : ''}`}
            onClick={() => setActiveFilter('REJECTED')}
          >
            <div className="mt-stat-icon-wrap mt-stat-icon-red-circle">
              <i className="bi bi-x-circle"></i>
            </div>
            <div>
              <div className="mt-stat-val">{stats.rejected}</div>
              <div className="mt-stat-label">Meta Rejected</div>
            </div>
          </div>

          {/* 5. Paused / Disabled */}
          <div
            className={`mt-stat-card ${activeFilter === 'PAUSED_DISABLED' ? 'active' : ''}`}
            onClick={() => setActiveFilter('PAUSED_DISABLED')}
          >
            <div className="mt-stat-icon-wrap mt-stat-icon-gray-circle">
              <i className="bi bi-pause-circle"></i>
            </div>
            <div>
              <div className="mt-stat-val">{stats.paused_or_disabled}</div>
              <div className="mt-stat-label">Paused / Disabled</div>
            </div>
          </div>
        </div>

        {/* Filter & View Controller Bar */}
        <div className="mt-filter-bar">
          {/* Search Box */}
          <div className="mt-search-box">
            <i className="bi bi-search mt-search-icon"></i>
            <input
              type="text"
              className="mt-search-input"
              placeholder="Search by template name or content..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchTemplates()}
            />
          </div>

          {/* Filter Selects & View Mode */}
          <div className="mt-filter-selects">
            <select
              className="mt-filter-select"
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
            >
              <option value="ALL">All Accounts</option>
              {accounts.map(acc => {
                const name = acc.display_name || acc.verified_name || acc.account_name || 'WhatsApp Account';
                const phone = acc.phone_number || acc.display_phone_number;
                return (
                  <option key={acc.id} value={acc.id}>
                    {phone ? `${name} (${phone})` : name}
                  </option>
                );
              })}
            </select>

            <select
              className="mt-filter-select"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="APPROVED">Approved Only</option>
              <option value="PENDING">Pending Review</option>
              <option value="REJECTED">Rejected</option>
              <option value="PAUSED_DISABLED">Paused / Disabled</option>
            </select>

            <select
              className="mt-filter-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              <option value="MARKETING">Marketing</option>
              <option value="UTILITY">Utility</option>
              <option value="AUTHENTICATION">Authentication</option>
            </select>

            <select
              className="mt-filter-select"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
            >
              <option value="ALL">All Languages</option>
              {LANGUAGES.map(l => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>

            <div className="mt-view-toggle">
              <button
                type="button"
                className={`mt-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Grid Cards View"
              >
                <i className="bi bi-grid-fill"></i>
              </button>
              <button
                type="button"
                className={`mt-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => setViewMode('table')}
                title="Table View"
              >
                <i className="bi bi-list-ul"></i>
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        {loading ? (
          <div className="row g-3">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div key={i} className="col-12 col-md-6 col-lg-4">
                <div className="card p-4 border-0 shadow-sm skeleton-box" style={{ height: '220px' }}></div>
              </div>
            ))}
          </div>
        ) : templates.length === 0 ? (
          <div className="empty-templates-state">
            <div className="display-4 text-muted mb-3">
              <i className="bi bi-chat-left-dots text-success opacity-50"></i>
            </div>
            <h5 className="fw-bold text-dark">No WhatsApp Templates Found</h5>
            <p className="text-muted mb-4 small" style={{ maxWidth: '480px', margin: '0 auto' }}>
              {hasActiveFilters
                ? 'No templates match your active filters. Try clearing filters or resetting the search query.'
                : 'Sync your pre-approved templates directly from your Meta Business Portfolio or create your first marketing template now.'}
            </p>
            <div className="d-flex justify-content-center gap-2">
              {hasActiveFilters && (
                <button onClick={clearAllFilters} className="btn btn-outline-secondary btn-sm">
                  <i className="bi bi-arrow-counterclockwise me-1"></i> Reset Filters
                </button>
              )}
              {!isAgent && (
                <>
                  <button
                    type="button"
                    onClick={handleSyncFromMeta}
                    disabled={isSyncDisabled}
                    className="btn btn-outline-success btn-sm"
                    title={syncButtonTitle}
                  >
                    <i className={`bi bi-arrow-repeat me-1 ${syncing ? 'spin-icon' : ''}`}></i> {syncButtonLabel}
                  </button>
                  <button onClick={handleOpenCreateModal} className="btn btn-success btn-sm">
                    <i className="bi bi-plus-circle me-1"></i> Create New Template
                  </button>
                </>
              )}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          /* GRID CARDS VIEW */
          <div className="mt-cards-grid">
            {templates.map(tpl => {
              const comps = Array.isArray(tpl.components)
                ? tpl.components
                : (typeof tpl.components === 'string' ? JSON.parse(tpl.components || '[]') : []);
              const headerComp = comps.find(c => c.type === 'HEADER' || c.type === 'header');
              const bodyComp = comps.find(c => c.type === 'BODY' || c.type === 'body');
              const footerComp = comps.find(c => c.type === 'FOOTER' || c.type === 'footer');
              const btnsComp = comps.find(c => c.type === 'BUTTONS' || c.type === 'buttons');
              const buttonsList = btnsComp?.buttons || [];

              const statusLower = (tpl.status || 'APPROVED').toLowerCase();
              const categoryLower = (tpl.category || 'MARKETING').toLowerCase();

              return (
                <div key={tpl.id} className="mt-template-card">
                  <div>
                    {/* Header: Name and Status */}
                    <div className="mt-card-header">
                      <Link
                        to={`/templates/${tpl.hash_id || encodeHashId(tpl.id)}`}
                        className="mt-tpl-name"
                        title={tpl.name}
                      >
                        <i className="bi bi-whatsapp text-success"></i>
                        <span>{tpl.name}</span>
                      </Link>
                      <span className={`mt-status-badge ${statusLower}`}>
                        {tpl.status === 'APPROVED' ? <i className="bi bi-check-circle-fill"></i> : <span>●</span>}
                        <span>{tpl.status}</span>
                      </span>
                    </div>

                    {/* Metadata Badges: Category, Language, Doc */}
                    <div className="mt-meta-pills">
                      <span className={`mt-cat-badge ${categoryLower}`}>
                        {tpl.category === 'MARKETING' && <i className="bi bi-megaphone-fill"></i>}
                        {tpl.category === 'UTILITY' && <i className="bi bi-gear-fill"></i>}
                        {tpl.category === 'AUTHENTICATION' && <i className="bi bi-shield-lock-fill"></i>}
                        <span>{tpl.category || 'MARKETING'}</span>
                      </span>
                      <span className="mt-lang-badge">
                        <i className="bi bi-globe"></i>
                        <span>{tpl.language}</span>
                      </span>
                      <span className="mt-doc-badge" title="Documented template">
                        <i className="bi bi-file-earmark-text"></i>
                      </span>
                    </div>

                    {/* Meta Template ID & Copy */}
                    <div className="mt-id-row">
                      <span>
                        ID: {tpl.meta_template_id ? `${tpl.meta_template_id.substring(0, 14)}...` : `tpl_${tpl.id}`}
                      </span>
                      <button
                        type="button"
                        className="mt-copy-btn"
                        title="Copy Meta Template ID"
                        onClick={() => copyToClipboard(tpl.meta_template_id || String(tpl.id), tpl.id)}
                      >
                        <i className={`bi ${copiedId === tpl.id ? 'bi-check2 text-success' : 'bi-copy'}`}></i>
                      </button>
                    </div>

                    {/* WhatsApp Chat Viewport */}
                    <div className="mt-chat-viewport">
                      <div className="mt-bubble">
                        {/* Header */}
                        {headerComp && headerComp.text && (
                          <div className="mt-bubble-header">{headerComp.text}</div>
                        )}

                        {/* Body */}
                        <div className="mt-bubble-body">
                          {renderHighlightedText(bodyComp?.text)}
                        </div>

                        {/* Footer */}
                        {footerComp && footerComp.text && (
                          <div className="mt-bubble-footer">{footerComp.text}</div>
                        )}

                        {/* Timestamp & Double Blue Ticks */}
                        <div className="mt-bubble-meta">
                          <span>12:45 PM</span>
                          <span className="mt-ticks">✓✓</span>
                        </div>
                      </div>

                      {/* Interactive Buttons Below Bubble (if any) */}
                      {buttonsList.length > 0 && (
                        <div className="aisensy-action-buttons">
                          {buttonsList.map((btn, bIdx) => (
                            <div key={bIdx} className="aisensy-action-btn">
                              <i className={`bi ${btn.type === 'URL' ? 'bi-box-arrow-up-right' : btn.type === 'PHONE_NUMBER' ? 'bi-telephone-fill' : 'bi-reply-fill'}`}></i>
                              <span>{btn.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions Footer */}
                  <div className="mt-card-actions">
                    <button
                      type="button"
                      className="mt-btn-quick-test"
                      onClick={() => handleOpenQuickTest(tpl)}
                      title="Send instant test message to your WhatsApp"
                    >
                      <i className="bi bi-send-fill" style={{ fontSize: '0.75rem' }}></i>
                      <span>Quick Test</span>
                    </button>

                    <Link
                      to={`/templates/${tpl.hash_id || encodeHashId(tpl.id)}`}
                      className="mt-btn-studio"
                      title="Open full template studio & parameters"
                    >
                      <i className="bi bi-sliders"></i>
                      <span>Studio</span>
                    </Link>

                    <div className="dropdown">
                      <button
                        type="button"
                        className="mt-btn-more"
                        data-bs-toggle="dropdown"
                        title="More options"
                      >
                        <i className="bi bi-three-dots-vertical"></i>
                      </button>
                      <ul className="dropdown-menu dropdown-menu-end shadow-sm">
                        <li>
                          <button className="dropdown-item small" onClick={() => handleCheckLiveStatus(tpl)}>
                            <i className="bi bi-arrow-clockwise me-2 text-primary"></i>Check Live Meta Status
                          </button>
                        </li>
                        {tpl.meta_template_id && (
                          <li>
                            <button className="dropdown-item small" onClick={() => copyToClipboard(tpl.meta_template_id, tpl.id)}>
                              <i className="bi bi-clipboard me-2 text-secondary"></i>Copy Meta ID
                            </button>
                          </li>
                        )}
                        <li>
                          <button className="dropdown-item small" onClick={() => copyToClipboard(tpl.name, `name-${tpl.id}`)}>
                            <i className="bi bi-fonts me-2 text-secondary"></i>Copy Template Name
                          </button>
                        </li>
                        {canDelete && (
                          <>
                            <li><hr className="dropdown-divider" /></li>
                            <li>
                              <button className="dropdown-item small text-danger" onClick={() => handleDeleteTemplate(tpl)}>
                                <i className="bi bi-trash me-2"></i>Delete Template
                              </button>
                            </li>
                          </>
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* TABLE VIEW */
          <div className="table-responsive templates-table shadow-xs">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Template Name</th>
                  <th>Category</th>
                  <th>Language</th>
                  <th>Target Account</th>
                  <th>Meta Status</th>
                  <th>Meta Template ID</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.map(tpl => {
                  const statusClass = tpl.status === 'APPROVED' ? 'badge-approved' :
                    tpl.status === 'PENDING' ? 'badge-pending' :
                      tpl.status === 'REJECTED' ? 'badge-rejected' : 'badge-paused';

                  const catClass = tpl.category === 'MARKETING' ? 'badge-category-marketing' :
                    tpl.category === 'UTILITY' ? 'badge-category-utility' : 'badge-category-auth';

                  const acc = accounts.find(a => a.id === tpl.whatsapp_account_id);

                  return (
                    <tr key={tpl.id}>
                      <td>
                        <Link to={`/templates/${tpl.hash_id || encodeHashId(tpl.id)}`} className="fw-bold text-dark text-decoration-none font-monospace">
                          {tpl.name}
                        </Link>
                      </td>
                      <td>
                        <span className={`badge-category ${catClass}`}>
                          {tpl.category || 'MARKETING'}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-light text-secondary border small">{tpl.language}</span>
                      </td>
                      <td>
                        {acc ? (
                          <span className="small text-muted d-flex align-items-center gap-1">
                            <i className="bi bi-whatsapp text-success"></i>
                            {acc.account_name}
                          </span>
                        ) : (
                          <span className="text-muted small">—</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge-status ${statusClass}`}>
                          <span className="status-dot"></span>
                          <span>{tpl.status}</span>
                        </span>
                      </td>
                      <td>
                        {tpl.meta_template_id ? (
                          <code className="text-muted small">{tpl.meta_template_id}</code>
                        ) : (
                          <span className="text-muted small">—</span>
                        )}
                      </td>
                      <td className="text-end">
                        <div className="d-flex align-items-center justify-content-end gap-1">
                          <button
                            onClick={() => handleOpenQuickTest(tpl)}
                            className="btn btn-sm btn-success py-1 px-2"
                            title="Quick Test Send"
                          >
                            <i className="bi bi-send-fill me-1"></i> Test
                          </button>
                          <Link
                            to={`/templates/${tpl.hash_id || encodeHashId(tpl.id)}`}
                            className="btn btn-sm btn-outline-secondary py-1 px-2"
                            title="Open Details & Studio"
                          >
                            <i className="bi bi-sliders me-1"></i> Studio
                          </Link>
                          <button
                            onClick={() => handleCheckLiveStatus(tpl)}
                            className="btn btn-sm btn-outline-primary py-1 px-2"
                            title="Check Live Status"
                          >
                            <i className="bi bi-arrow-clockwise"></i>
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDeleteTemplate(tpl)}
                              className="btn btn-sm btn-outline-danger py-1 px-2"
                              title="Delete Template"
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================= */}
        {/* CREATE TEMPLATE MODAL */}
        {/* ========================================================= */}
        {showCreateModal && (
          <div className="modal fade show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15,23,42,0.65)' }}>
            <div className="modal-dialog modal-xl modal-dialog-scrollable modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header bg-light border-bottom px-4 py-3">
                  <div className="d-flex align-items-center gap-2">
                    <div className="stat-icon bg-success-subtle text-success border border-success-subtle p-2 rounded-3" style={{ width: '36px', height: '36px' }}>
                      <i className="bi bi-plus-circle-fill fs-5"></i>
                    </div>
                    <div>
                      <h5 className="modal-title fw-bold text-dark mb-0">Create & Submit WhatsApp Template</h5>
                      <p className="text-muted small mb-0">Directly syncs to Meta Cloud API approval queue</p>
                    </div>
                  </div>
                  <button type="button" className="btn-close" onClick={() => setShowCreateModal(false)}></button>
                </div>

                <div className="modal-body p-4 tpl-create-modal-body">
                  {formError && (
                    <div className="alert alert-danger py-2 px-3 small d-flex align-items-center gap-2 mb-3 rounded-3">
                      <i className="bi bi-exclamation-triangle-fill fs-5 flex-shrink-0"></i>
                      <div>{formError}</div>
                    </div>
                  )}

                  <div className="row g-4 align-items-start">
                    {/* Left Column: Form Controls (Scrollable) */}
                    <div className="col-12 col-lg-7 tpl-modal-form-scroll">
                      <form onSubmit={handleCreateSubmit}>
                        {/* Target WhatsApp Account */}
                        <div className="mb-3">
                          <label className="form-label small fw-bold">
                            Target WhatsApp Business Account <span className="text-danger">*</span>
                          </label>
                          <select
                            className="form-select"
                            value={formAccountId}
                            onChange={(e) => setFormAccountId(e.target.value)}
                            required
                          >
                            {accounts.length === 0 ? (
                              <option value="">No WhatsApp accounts connected</option>
                            ) : (
                              accounts.map(acc => {
                                const name = acc.display_name || acc.verified_name || acc.account_name || 'WhatsApp Account';
                                const phone = acc.phone_number || acc.display_phone_number;
                                return (
                                  <option key={acc.id} value={acc.id}>
                                    {phone ? `${name} (${phone})` : name}
                                  </option>
                                );
                              })
                            )}
                          </select>
                          <div className="form-text small text-muted">
                            This template will be registered under this client's official Meta Business Portfolio.
                          </div>
                        </div>

                        {/* Name & Language */}
                        <div className="row g-3 mb-3">
                          <div className="col-md-7">
                            <label className="form-label small fw-bold">
                              Template Name <span className="text-danger">*</span>
                            </label>
                            <input
                              type="text"
                              className="form-control"
                              placeholder="e.g. festive_diwali_offer"
                              value={formName}
                              onChange={(e) => setFormName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                              required
                            />
                            <div className="form-text small text-muted">
                              Lowercase letters, numbers, and underscores only.
                            </div>
                          </div>

                          <div className="col-md-5">
                            <label className="form-label small fw-bold">Language</label>
                            <select
                              className="form-select"
                              value={formLanguage}
                              onChange={(e) => setFormLanguage(e.target.value)}
                            >
                              {LANGUAGES.map(l => (
                                <option key={l.code} value={l.code}>{l.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Category */}
                        <div className="mb-3">
                          <label className="form-label small fw-bold">Category</label>
                          <div className="d-flex gap-2">
                            {[
                              { id: 'MARKETING', label: 'Marketing', icon: 'bi-megaphone-fill' },
                              { id: 'UTILITY', label: 'Utility', icon: 'bi-gear-fill' },
                              { id: 'AUTHENTICATION', label: 'Authentication', icon: 'bi-shield-lock-fill' }
                            ].map(cat => (
                              <button
                                key={cat.id}
                                type="button"
                                className={`btn btn-sm flex-fill d-flex align-items-center justify-content-center gap-1 py-2 ${formCategory === cat.id ? 'btn-success' : 'btn-outline-secondary'}`}
                                onClick={() => setFormCategory(cat.id)}
                              >
                                <i className={`bi ${cat.icon}`}></i>
                                <span>{cat.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Header Selection with Dropdown */}
                        <div className="mb-4">
                          <label className="form-label small fw-bold">Header Format (Optional)</label>
                          <select
                            className="form-select mb-2"
                            value={headerType}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHeaderType(val);
                              if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(val)) {
                                handleMediaFormatChange(val);
                              } else {
                                handleRemoveMedia();
                              }
                            }}
                          >
                            <option value="NONE">None (No Header)</option>
                            <option value="TEXT">Text Header</option>
                            <option value="IMAGE">Image Header (PNG/JPG)</option>
                            <option value="VIDEO">Video Header (MP4)</option>
                            <option value="DOCUMENT">Document Header (PDF)</option>
                          </select>

                          {/* If TEXT */}
                          {headerType === 'TEXT' && (
                            <div>
                              <input
                                type="text"
                                className="form-control mb-1"
                                placeholder="Header text (e.g. Exclusive Diwali VIP Offer!)"
                                maxLength={60}
                                value={headerText}
                                onChange={(e) => setHeaderText(e.target.value)}
                              />
                              <div className="d-flex justify-content-between text-muted" style={{ fontSize: '0.72rem' }}>
                                <span>Keep it concise (bold title on WhatsApp)</span>
                                <span>{headerText.length}/60</span>
                              </div>
                            </div>
                          )}

                          {/* If MEDIA (IMAGE, VIDEO, DOCUMENT) */}
                          {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && (
                            <div className="tpl-media-sample-box border rounded-3 p-3 bg-light-subtle">
                              {/* Meta WhatsApp Manager Notice */}
                              <div className="alert alert-info py-2 px-3 small mb-3 rounded-2 d-flex align-items-start gap-2" style={{ fontSize: '0.75rem' }}>
                                <i className="bi bi-info-circle-fill text-info fs-6 mt-1 flex-shrink-0"></i>
                                <div>
                                  <strong>Meta Review Sample Content:</strong> Provide sample content for your {headerType.toLowerCase()} header to help Meta review and approve your template. This sample file won't be sent to your customers.
                                </div>
                              </div>

                              {mediaError && (
                                <div className="alert alert-danger py-1 px-2 small mb-2 rounded-2">
                                  <i className="bi bi-exclamation-triangle-fill me-1"></i>{mediaError}
                                </div>
                              )}

                              {/* Choice: Upload Sample File or Provide URL */}
                              <div className="d-flex align-items-center justify-content-between mb-2">
                                <span className="small fw-semibold text-secondary">Sample Content Source:</span>
                                <div className="btn-group btn-group-sm">
                                  <button
                                    type="button"
                                    className={`btn btn-xs py-0 px-2 ${mediaSourceType === 'upload' ? 'btn-secondary' : 'btn-outline-secondary'}`}
                                    style={{ fontSize: '0.72rem' }}
                                    onClick={() => setMediaSourceType('upload')}
                                  >
                                    <i className="bi bi-upload me-1"></i> Upload File
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn btn-xs py-0 px-2 ${mediaSourceType === 'url' ? 'btn-secondary' : 'btn-outline-secondary'}`}
                                    style={{ fontSize: '0.72rem' }}
                                    onClick={() => setMediaSourceType('url')}
                                  >
                                    <i className="bi bi-link-45deg me-1"></i> Enter URL
                                  </button>
                                </div>
                              </div>

                              {mediaSourceType === 'upload' ? (
                                <div>
                                  {/* File selected / uploaded card */}
                                  {mediaFileName || mediaPreviewUrl ? (
                                    <div className="tpl-media-file-card">
                                      <div className="d-flex align-items-center gap-2 overflow-hidden">
                                        <div className="p-2 rounded bg-light border text-primary flex-shrink-0">
                                          <i className={`bi ${headerType === 'IMAGE' ? 'bi-file-earmark-image' : headerType === 'VIDEO' ? 'bi-file-earmark-play' : 'bi-file-earmark-pdf'} fs-4`}></i>
                                        </div>
                                        <div className="overflow-hidden">
                                          <div className="fw-bold small text-truncate text-dark">{mediaFileName || 'sample-media-file'}</div>
                                          <div className="small text-muted" style={{ fontSize: '0.72rem' }}>
                                            {mediaFileSize || 'Sample Media'} · {
                                              mediaUploading ? (
                                                <span className="text-primary fw-semibold"><span className="spinner-border spinner-border-sm me-1" style={{ width: '0.75rem', height: '0.75rem' }}></span>Uploading {mediaUploadProgress}%...</span>
                                              ) : mediaPreviewUrl && !mediaPreviewUrl.startsWith('blob:') ? (
                                                <span className="text-success fw-semibold">✓ Ready for Meta</span>
                                              ) : (
                                                <span className="text-secondary">Sample Selected</span>
                                              )
                                            }
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger p-1 px-2"
                                        onClick={handleRemoveMedia}
                                        title="Remove sample media"
                                      >
                                        <i className="bi bi-trash3"></i>
                                      </button>
                                    </div>
                                  ) : (
                                    /* Drag and Drop Upload Area */
                                    <div>
                                      <input
                                        ref={fileInputRef}
                                        type="file"
                                        className="d-none"
                                        accept={headerType === 'IMAGE' ? '.jpg,.jpeg,.png' : headerType === 'VIDEO' ? '.mp4' : '.pdf'}
                                        onChange={handleMediaFileChange}
                                      />
                                      <div
                                        className="tpl-media-dropzone"
                                        onClick={() => fileInputRef.current?.click()}
                                      >
                                        <i className="bi bi-cloud-arrow-up-fill fs-2 text-primary mb-1 d-block"></i>
                                        <div className="fw-semibold small text-dark">
                                          {mediaUploading ? 'Uploading to Server...' : `Click to Upload Sample ${headerType}`}
                                        </div>
                                        <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                                          {headerType === 'IMAGE' && 'Supported formats: .jpg, .png (Max 5MB)'}
                                          {headerType === 'VIDEO' && 'Supported format: .mp4 (Up to 100MB)'}
                                          {headerType === 'DOCUMENT' && 'Supported format: .pdf (Max 100MB)'}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                /* Direct Sample Media URL */
                                <div>
                                  <div className="input-group input-group-sm mb-1">
                                    <span className="input-group-text bg-white"><i className="bi bi-link-45deg"></i></span>
                                    <input
                                      type="url"
                                      className="form-control"
                                      placeholder={`https://example.com/sample.${headerType === 'IMAGE' ? 'jpg' : headerType === 'VIDEO' ? 'mp4' : 'pdf'}`}
                                      value={mediaPreviewUrl}
                                      onChange={(e) => {
                                        setMediaPreviewUrl(e.target.value);
                                        setMediaFileName(e.target.value.split('/').pop() || 'sample_media');
                                        setMediaFileSize('Web URL');
                                      }}
                                    />
                                    {mediaPreviewUrl && (
                                      <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        onClick={handleRemoveMedia}
                                        title="Clear URL"
                                      >
                                        <i className="bi bi-x"></i>
                                      </button>
                                    )}
                                  </div>
                                  <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                                    Provide a publicly accessible HTTPS link containing sample {headerType.toLowerCase()} content.
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Message Body */}
                        <div className="mb-3">
                          <div className="d-flex align-items-center justify-content-between mb-1">
                            <label className="form-label small fw-bold mb-0">
                              Message Body <span className="text-danger">*</span>
                            </label>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-success py-0 px-2"
                              style={{ fontSize: '0.75rem' }}
                              onClick={() => {
                                const nextNum = detectedVariables.length + 1;
                                setBodyText(prev => `${prev} {{${nextNum}}}`);
                              }}
                            >
                              <i className="bi bi-braces me-1"></i>+ Add Variable &#123;&#123;{detectedVariables.length + 1}&#125;&#125;
                            </button>
                          </div>
                          <textarea
                            rows="4"
                            className="form-control"
                            value={bodyText}
                            onChange={(e) => setBodyText(e.target.value)}
                            placeholder="Type your WhatsApp message. Use {{1}}, {{2}} for variables."
                            required
                          ></textarea>
                        </div>

                        {/* Variable Sample Values (Required by Meta) */}
                        {detectedVariables.length > 0 && (
                          <div className="card bg-light border p-3 mb-3 rounded-3">
                            <div className="fw-bold small mb-2 text-dark d-flex align-items-center gap-1">
                              <i className="bi bi-info-circle-fill text-primary"></i>
                              <span>Variable Sample Values (Required by Meta for Review):</span>
                            </div>
                            <div className="row g-2">
                              {detectedVariables.map((v) => (
                                <div key={v} className="col-12 col-md-6">
                                  <label className="form-label small text-muted mb-1 d-flex align-items-center gap-1">
                                    <span>Variable</span>
                                    <span className="variable-badge">&#123;&#123;{v}&#125;&#125;</span>
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm"
                                    placeholder={`Sample for {{${v}}}`}
                                    value={variableExamples[v] || ''}
                                    onChange={(e) => setVariableExamples({ ...variableExamples, [v]: e.target.value })}
                                    required
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Footer Text */}
                        <div className="mb-3">
                          <label className="form-label small fw-bold">Footer Text (Optional)</label>
                          <input
                            type="text"
                            className="form-control"
                            placeholder="e.g. Reply STOP to opt out"
                            value={footerText}
                            onChange={(e) => setFooterText(e.target.value)}
                          />
                        </div>

                        {/* Interactive Buttons Builder */}
                        <div className="mb-4">
                          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                            <div>
                              <label className="form-label small fw-bold mb-0">Call to Action Buttons (Max 3)</label>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                                Add custom buttons or choose from your saved Interactive Buttons Library
                              </div>
                            </div>

                            <div className="d-flex align-items-center gap-2">
                              {/* Searchable Preset Dropdown */}
                              <div className="tpl-preset-dropdown-wrap" ref={presetDropdownRef}>
                                <button
                                  type="button"
                                  className="tpl-preset-trigger-btn"
                                  onClick={() => {
                                    setPresetDropdownOpen(!presetDropdownOpen);
                                    if (!presetDropdownOpen && interactivePresets.length === 0) {
                                      fetchInteractivePresets();
                                    }
                                  }}
                                  title="Load buttons from saved Interactive Buttons preset"
                                >
                                  <i className="bi bi-grid-fill"></i>
                                  <span>Interactive Buttons</span>
                                  <i className={`bi bi-chevron-${presetDropdownOpen ? 'up' : 'down'} ms-1`} style={{ fontSize: '0.7rem' }}></i>
                                </button>

                                {presetDropdownOpen && (
                                  <div className="tpl-preset-menu shadow-lg">
                                    {/* Search box inside dropdown */}
                                    <div className="tpl-preset-search-wrap">
                                      <div className="position-relative">
                                        <i className="bi bi-search position-absolute top-50 start-0 translate-middle-y ms-2 text-muted" style={{ fontSize: '0.75rem' }}></i>
                                        <input
                                          type="text"
                                          className="tpl-preset-search-input"
                                          placeholder="Search buttons..."
                                          value={presetSearch}
                                          onChange={(e) => setPresetSearch(e.target.value)}
                                          autoFocus
                                        />
                                      </div>
                                    </div>

                                    {/* Presets List */}
                                    <div className="tpl-preset-list">
                                      {filteredPresets.length === 0 ? (
                                        <div className="p-3 text-center text-muted small">
                                          <i className="bi bi-inbox d-block mb-1 fs-5"></i>
                                          {presetSearch ? 'No matching button presets' : 'No presets found'}
                                        </div>
                                      ) : (
                                        filteredPresets.map((preset) => {
                                          const cardBtns = Array.isArray(preset.buttons_data) && preset.buttons_data.length > 0
                                            ? preset.buttons_data
                                            : (preset.button_text ? [{ label: preset.button_text }] : []);

                                          return (
                                            <div
                                              key={preset.id}
                                              className="tpl-preset-item"
                                              onClick={() => handleSelectInteractivePreset(preset)}
                                              title="Click to apply these buttons"
                                            >
                                              <div className="tpl-preset-item-header">
                                                <span className="tpl-preset-item-title">{preset.title}</span>
                                                <span className="tpl-preset-item-type">
                                                  {preset.component_type || preset.button_type}
                                                </span>
                                              </div>
                                              {preset.message_text && (
                                                <div className="text-muted text-truncate" style={{ fontSize: '0.72rem' }}>
                                                  "{preset.message_text}"
                                                </div>
                                              )}
                                              <div className="tpl-preset-item-btns">
                                                {cardBtns.map((cb, idx) => (
                                                  <span key={idx} className="tpl-preset-mini-pill">
                                                    {cb.label}
                                                  </span>
                                                ))}
                                              </div>
                                            </div>
                                          );
                                        })
                                      )}
                                    </div>

                                    {/* Footer Link to Interactive Buttons Manager */}
                                    <div className="tpl-preset-footer">
                                      <span className="text-muted">{interactivePresets.length} saved presets</span>
                                      <Link
                                        to="/interactive-buttons"
                                        target="_blank"
                                        className="text-primary text-decoration-none fw-semibold"
                                        onClick={() => setPresetDropdownOpen(false)}
                                      >
                                        Manage Library &rarr;
                                      </Link>
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="btn-group btn-group-sm">
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary"
                                  onClick={() => handleAddButton('QUICK_REPLY')}
                                >
                                  + Quick Reply
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary"
                                  onClick={() => handleAddButton('URL')}
                                >
                                  + Website URL
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline-secondary"
                                  onClick={() => handleAddButton('PHONE_NUMBER')}
                                >
                                  + Phone Number
                                </button>
                              </div>
                            </div>
                          </div>

                          {buttons.map((btn, idx) => (
                            <div key={idx} className="card p-2 mb-2 border bg-light rounded-3">
                              <div className="d-flex align-items-center justify-content-between mb-1">
                                <span className="badge bg-secondary small">{btn.type}</span>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-danger p-0"
                                  onClick={() => handleRemoveButton(idx)}
                                >
                                  <i className="bi bi-trash"></i>
                                </button>
                              </div>
                              <div className="row g-2">
                                <div className="col-5">
                                  <input
                                    type="text"
                                    className="form-control form-control-sm"
                                    placeholder="Button Label"
                                    value={btn.text}
                                    onChange={(e) => {
                                      const next = [...buttons];
                                      next[idx].text = e.target.value;
                                      setButtons(next);
                                    }}
                                  />
                                </div>
                                <div className="col-7">
                                  {btn.type === 'URL' && (
                                    <input
                                      type="url"
                                      className="form-control form-control-sm"
                                      placeholder="https://yourwebsite.com"
                                      value={btn.url || ''}
                                      onChange={(e) => {
                                        const next = [...buttons];
                                        next[idx].url = e.target.value;
                                        setButtons(next);
                                      }}
                                    />
                                  )}
                                  {btn.type === 'PHONE_NUMBER' && (
                                    <CountryPhoneInput
                                      size="sm"
                                      includePlus
                                      showWhatsAppIcon={false}
                                      placeholder="9876543210"
                                      value={btn.phone_number || ''}
                                      onChange={(val) => {
                                        const next = [...buttons];
                                        next[idx].phone_number = val;
                                        setButtons(next);
                                      }}
                                    />
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="d-flex justify-content-end gap-2 pt-3 border-top">
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => setShowCreateModal(false)}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={submitting || mediaUploading}
                            className="btn btn-success d-flex align-items-center gap-2"
                          >
                            {submitting ? (
                              <>
                                <div className="spinner-border spinner-border-sm" role="status"></div>
                                <span>Submitting to Meta...</span>
                              </>
                            ) : (
                              <>
                                <i className="bi bi-cloud-arrow-up-fill"></i>
                                <span>Submit Template to Meta</span>
                              </>
                            )}
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Right Column: Live WhatsApp Mobile Simulator (Fixed) */}
                    <div className="col-12 col-lg-5 text-center tpl-modal-preview-fixed">
                      <div className="small fw-bold text-muted mb-2 text-uppercase d-flex align-items-center justify-content-center gap-1">
                        <i className="bi bi-phone"></i>
                        <span>Live WhatsApp Phone Simulator</span>
                      </div>
                      {renderSimulatedPreview(null, true)}
                      <div className="text-muted small mt-2">
                        <i className="bi bi-shield-check text-success me-1"></i>
                        Simulated preview. Meta review automated approval typically completes in 2–15 minutes.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW DETAILS & REJECTION MODAL */}
        {/* ========================================================= */}
        {detailTemplate && (
          <div className="modal fade show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15,23,42,0.65)' }}>
            <div className="modal-dialog modal-lg modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header bg-light border-bottom px-4 py-3">
                  <div className="d-flex align-items-center gap-2">
                    <h5 className="modal-title fw-bold text-dark mb-0">{detailTemplate.name}</h5>
                    <span className={`badge-status ${detailTemplate.status === 'APPROVED' ? 'badge-approved' : detailTemplate.status === 'PENDING' ? 'badge-pending' : 'badge-rejected'}`}>
                      <span className="status-dot"></span>
                      <span>{detailTemplate.status}</span>
                    </span>
                  </div>
                  <button type="button" className="btn-close" onClick={() => setDetailTemplate(null)}></button>
                </div>

                <div className="modal-body p-4">
                  {/* Rejection Alert if present */}
                  {detailTemplate.status === 'REJECTED' && (
                    <div className="rejection-banner mb-4">
                      <h6 className="fw-bold mb-1 text-danger d-flex align-items-center gap-1">
                        <i className="bi bi-x-octagon-fill"></i>
                        <span>Meta Rejection Details</span>
                      </h6>
                      <p>{detailTemplate.rejection_reason || 'This template was rejected by Meta moderation policy.'}</p>
                      <div className="small text-danger mt-2">
                        <strong>Policy Tip:</strong> Check that variable placeholders have realistic sample values, promotional phrasing does not make prohibited claims, and all buttons have valid URLs or phone numbers.
                      </div>
                    </div>
                  )}

                  <div className="row g-4 align-items-center">
                    {/* Meta Details Metadata */}
                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-3 border-bottom pb-2 text-dark">
                        <i className="bi bi-info-circle me-1 text-success"></i>
                        Meta Cloud API Specifications
                      </h6>

                      <div className="card bg-light border p-3 rounded-3 mb-3">
                        <div className="mb-2">
                          <span className="text-muted small d-block">Meta Template ID:</span>
                          <div className="d-flex align-items-center gap-2">
                            <code className="text-dark fw-bold">{detailTemplate.meta_template_id || 'Not assigned'}</code>
                            {detailTemplate.meta_template_id && (
                              <button
                                type="button"
                                className="btn btn-sm btn-link p-0 text-muted"
                                title="Copy ID"
                                onClick={() => copyToClipboard(detailTemplate.meta_template_id, 'modal')}
                              >
                                <i className={`bi ${copiedId === 'modal' ? 'bi-check2 text-success' : 'bi-clipboard'}`}></i>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="row g-2 mb-2">
                          <div className="col-6">
                            <span className="text-muted small d-block">Category:</span>
                            <span className="badge-category badge-category-marketing">{detailTemplate.category}</span>
                          </div>
                          <div className="col-6">
                            <span className="text-muted small d-block">Language:</span>
                            <span className="badge bg-white text-secondary border small">{detailTemplate.language}</span>
                          </div>
                        </div>

                        <div className="mb-0">
                          <span className="text-muted small d-block">Last Synchronized:</span>
                          <span className="small text-dark fw-semibold">
                            {detailTemplate.last_synced_at ? new Date(detailTemplate.last_synced_at).toLocaleString() : 'Never'}
                          </span>
                        </div>
                      </div>

                      <div className="d-flex gap-2">
                        <button
                          onClick={() => handleCheckLiveStatus(detailTemplate)}
                          disabled={statusCheckLoading}
                          className="btn btn-outline-primary btn-sm d-flex align-items-center gap-1 shadow-xs"
                        >
                          <i className={`bi bi-arrow-clockwise ${statusCheckLoading ? 'spin-icon' : ''}`}></i>
                          <span>{statusCheckLoading ? 'Checking...' : 'Check Live Status'}</span>
                        </button>

                        {canDelete && (
                          <button
                            onClick={() => handleDeleteTemplate(detailTemplate)}
                            className="btn btn-outline-danger btn-sm shadow-xs"
                          >
                            <i className="bi bi-trash me-1"></i>Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {/* WhatsApp Mobile Preview */}
                    <div className="col-12 col-md-6 text-center">
                      <div className="small fw-bold text-muted mb-2 text-uppercase">Recipient Preview</div>
                      {renderSimulatedPreview(detailTemplate, false)}
                    </div>
                  </div>
                </div>

                <div className="modal-footer bg-light px-4 py-3">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailTemplate(null)}>
                    Close Preview
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* QUICK TEST SEND MODAL (Aisensy / WATI Direct Dispatch)  */}
        {/* ========================================================= */}
        {quickTestTemplate && (
          <div className="modal fade show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15,23,42,0.65)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header bg-light border-bottom px-4 py-3">
                  <div className="d-flex align-items-center gap-2">
                    <div className="stat-icon bg-success-subtle text-success border border-success-subtle p-2 rounded-3" style={{ width: '36px', height: '36px' }}>
                      <i className="bi bi-send-fill fs-5"></i>
                    </div>
                    <div>
                      <h5 className="modal-title fw-bold text-dark mb-0">Quick Test Send</h5>
                      <p className="text-muted small mb-0">Dispatch live test to your personal WhatsApp</p>
                    </div>
                  </div>
                  <button type="button" className="btn-close" onClick={() => setQuickTestTemplate(null)}></button>
                </div>

                <form onSubmit={handleSendQuickTest}>
                  <div className="modal-body p-4">
                    {quickTestResult && (
                      <div className={`alert alert-${quickTestResult.success ? 'success' : 'danger'} py-2 px-3 small d-flex align-items-center gap-2 mb-3 rounded-3`}>
                        <i className={`bi ${quickTestResult.success ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'} fs-5 flex-shrink-0`}></i>
                        <div>{quickTestResult.message}</div>
                      </div>
                    )}

                    {/* Template Info Card */}
                    <div className="card bg-light border p-3 rounded-3 mb-3">
                      <div className="d-flex align-items-center justify-content-between mb-1">
                        <span className="small text-muted">Selected Template:</span>
                        <span className={`badge border ${quickTestTemplate.status === 'APPROVED' ? 'bg-success-subtle text-success border-success-subtle' : 'bg-warning-subtle text-warning-emphasis border-warning-subtle'}`}>
                          {quickTestTemplate.status}
                        </span>
                      </div>
                      <div className="fw-bold text-dark d-flex align-items-center gap-2">
                        <i className="bi bi-whatsapp text-success"></i>
                        <span>{quickTestTemplate.name}</span>
                        <span className="badge bg-white text-secondary border small">({quickTestTemplate.language})</span>
                      </div>
                    </div>

                    {quickTestTemplate.status !== 'APPROVED' && (
                      <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-3 rounded-3">
                        <i className="bi bi-clock-history fs-5 flex-shrink-0"></i>
                        <div>
                          <strong>Meta Approval Pending:</strong> Template status is currently <code>{quickTestTemplate.status}</code>. Meta Cloud API only allows sending messages once the template is <strong>APPROVED</strong>.
                        </div>
                      </div>
                    )}

                    {/* Sender Account Selection */}
                    {accounts.length > 0 && (
                      <div className="mb-3">
                        <label className="form-label small fw-bold">
                          Sending WhatsApp Number / Account <span className="text-danger">*</span>
                        </label>
                        <select
                          className="form-select form-select-sm"
                          value={quickTestSenderAccountId}
                          onChange={(e) => setQuickTestSenderAccountId(e.target.value)}
                          required
                        >
                          {accounts.map(acc => {
                            const name = acc.display_name || acc.verified_name || acc.account_name || 'WhatsApp Account';
                            const phone = acc.phone_number || acc.display_phone_number;
                            return (
                              <option key={acc.id} value={acc.id}>
                                {phone ? `${name} (${phone})` : name}
                              </option>
                            );
                          })}
                        </select>
                        <div className="form-text small text-muted">
                          Dispatched directly from this verified WhatsApp Business account.
                        </div>
                      </div>
                    )}

                    {/* Recipient Phone Number */}
                    <div className="mb-3">
                      <label className="form-label small fw-bold">
                        Recipient WhatsApp Phone Number <span className="text-danger">*</span>
                      </label>
                      <CountryPhoneInput
                        value={quickTestPhone}
                        onChange={setQuickTestPhone}
                        placeholder="9876543210"
                        required
                        autoFocus
                      />
                      <div className="form-text small text-muted">
                        Select country code (e.g., India +91) and enter 10-digit WhatsApp number.
                      </div>
                    </div>

                    {/* Dynamic Variables Inputs */}
                    {Object.keys(quickTestVars).length > 0 && (
                      <div className="mb-3">
                        <label className="form-label small fw-bold mb-2">
                          Template Dynamic Variables
                        </label>
                        <div className="d-flex flex-column gap-2 bg-light p-3 rounded-3 border">
                          {Object.keys(quickTestVars).map(vName => (
                            <div key={vName} className="row g-2 align-items-center">
                              <div className="col-4">
                                <span className="wa-var-pill w-100 text-truncate text-center">
                                  &#123;&#123;{vName}&#125;&#125;
                                </span>
                              </div>
                              <div className="col-8">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder={`Value for {{${vName}}}`}
                                  value={quickTestVars[vName] || ''}
                                  onChange={(e) => setQuickTestVars({
                                    ...quickTestVars,
                                    [vName]: e.target.value
                                  })}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Header Media URL (for VIDEO, IMAGE, DOCUMENT templates) */}
                    {(() => {
                      const comps = Array.isArray(quickTestTemplate.components)
                        ? quickTestTemplate.components
                        : (typeof quickTestTemplate.components === 'string' ? JSON.parse(quickTestTemplate.components || '[]') : []);
                      const hComp = comps.find(c => (c.type || '').toUpperCase() === 'HEADER');
                      const format = (hComp?.format || '').toUpperCase();
                      if (!['VIDEO', 'IMAGE', 'DOCUMENT'].includes(format)) return null;

                      return (
                        <div className="mb-3">
                          <label className="form-label small fw-bold d-flex justify-content-between align-items-center">
                            <span>Header {format} URL</span>
                            {format === 'VIDEO' && (
                              <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle small">
                                Max 16 MB required by Meta
                              </span>
                            )}
                          </label>
                          <input
                            type="url"
                            className="form-control form-control-sm font-monospace"
                            placeholder={format === 'VIDEO' ? 'https://.../video.mp4 (Must be under 16MB)' : 'https://.../media.jpg'}
                            value={quickTestMediaUrl}
                            onChange={(e) => setQuickTestMediaUrl(e.target.value)}
                          />
                          <div className="form-text small text-muted">
                            {format === 'VIDEO'
                              ? 'Meta strictly enforces a 16MB file limit for WhatsApp video delivery. Video must be under 16MB.'
                              : `Direct public URL to the ${format.toLowerCase()} to include in the message header.`}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="modal-footer bg-light px-4 py-3 d-flex justify-content-between">
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setQuickTestTemplate(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-success btn-sm d-flex align-items-center gap-2 shadow-xs" disabled={quickTestSending || quickTestTemplate.status !== 'APPROVED'}>
                      <i className={`bi ${quickTestSending ? 'bi-arrow-repeat spin-icon' : 'bi-send-fill'}`}></i>
                      <span>{quickTestSending ? 'Dispatching...' : 'Send Live Test'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
