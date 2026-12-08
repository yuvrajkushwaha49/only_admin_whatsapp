import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import interactiveButtonsService from '../services/interactiveButtons.service';
import AiwavoHeader from '../components/AiwavoHeader';
import ConfirmActionModal from '../components/ConfirmActionModal';
import CountryPhoneInput from '../components/CountryPhoneInput';
import TemplateMediaSelector from '../components/TemplateMediaSelector';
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
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'

  // Filters
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Account State (Single Primary Number)
  const [accounts, setAccounts] = useState([]);
  const [formAccountId, setFormAccountId] = useState('');

  // Modals & Feedback
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailTemplate, setDetailTemplate] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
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
  const [quickTestMediaUploading, setQuickTestMediaUploading] = useState(false);

  // Create Form State
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('MARKETING');
  const [formLanguage, setFormLanguage] = useState('en');
  const [headerType, setHeaderType] = useState('NONE'); // NONE, TEXT, IMAGE, VIDEO, DOCUMENT
  const [headerText, setHeaderText] = useState('');
  const [headerExample, setHeaderExample] = useState('');
  const [bodyText, setBodyText] = useState('Hello {{1}}, welcome to our official WhatsApp channel!');
  const [variableExamples, setVariableExamples] = useState({ '1': 'Customer' });
  const [footerText, setFooterText] = useState('');
  const [buttons, setButtons] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingDraftId, setEditingDraftId] = useState(null);
  const [submittingDraftId, setSubmittingDraftId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Interactive Button Presets for Call to Action buttons builder
  const [interactivePresets, setInteractivePresets] = useState([]);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [presetDropdownOpen, setPresetDropdownOpen] = useState(false);
  const [presetSearch, setPresetSearch] = useState('');
  const [buttonSanitizeNotice, setButtonSanitizeNotice] = useState('');
  const presetDropdownRef = useRef(null);

  const normalizePresetButtonsData = (preset) => {
    let raw = preset?.buttons_data;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch (_) {
        raw = [];
      }
    }
    if (Array.isArray(raw) && raw.length > 0) return raw;
    if (preset?.button_text) {
      return [{ label: preset.button_text, target: preset.value || '' }];
    }
    return [];
  };

  const fetchInteractivePresets = async () => {
    try {
      setLoadingPresets(true);
      const res = await interactiveButtonsService.getButtons();
      const rawData = res?.data;
      const list = Array.isArray(rawData)
        ? rawData
        : (Array.isArray(rawData?.buttons) ? rawData.buttons : []);
      setInteractivePresets(list);
    } catch (_) {
    } finally {
      setLoadingPresets(false);
    }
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
      const matchTitle = (p.title || p.name || '').toLowerCase().includes(q);
      const matchType = (p.component_type || p.button_type || '').toLowerCase().includes(q);
      const matchText = (p.message_text || '').toLowerCase().includes(q);
      const btnsData = normalizePresetButtonsData(p);
      const matchBtns = btnsData.some(b => (b.label || b.text || '').toLowerCase().includes(q));
      return matchTitle || matchType || matchText || matchBtns;
    });
  }, [interactivePresets, presetSearch]);

  const META_BUTTON_EMOJI_PATTERN = '\\p{Extended_Pictographic}|\\uFE0F|\\u200D|[\\u2600-\\u27BF]';

  const hasDisallowedMetaButtonEmoji = (rawText) =>
    new RegExp(META_BUTTON_EMOJI_PATTERN, 'u').test(String(rawText || ''));

  const sanitizeMetaButtonLabel = (rawText, fallback = 'Action') => {
    const cleaned = String(rawText || '')
      .replace(/\{\{[^}]*\}\}/g, ' ')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[*_~`]/g, '')
      .replace(new RegExp(META_BUTTON_EMOJI_PATTERN, 'gu'), '')
      .replace(/\s+/g, ' ')
      .trim();
    return (cleaned || fallback).slice(0, 25).trim();
  };

  const handleSelectInteractivePreset = (preset) => {
    const rawButtons = normalizePresetButtonsData(preset);
    let presetButtons = [];
    let strippedEmojisCount = 0;

    if (rawButtons.length > 0) {
      presetButtons = rawButtons.slice(0, 3).map((b, idx) => {
        const targetVal = String(b.url || b.phone_number || b.target || preset.value || '').trim();
        const chosenHint = String(b.when_chosen || '').toLowerCase();
        const isUrlHint =
          chosenHint.includes('url') ||
          chosenHint.includes('link') ||
          chosenHint.includes('website') ||
          /^https?:\/\//i.test(targetVal) ||
          (typeof b.id === 'string' && /^https?:\/\//i.test(b.id));
        const isPhoneHint =
          chosenHint.includes('call') ||
          chosenHint.includes('phone') ||
          preset.button_type === 'PHONE_NUMBER' ||
          Boolean(b.phone_number) ||
          (/^\+?[0-9]{7,15}$/.test(targetVal) && !isUrlHint);

        let bType = 'QUICK_REPLY';
        if (preset.button_type === 'URL' || isUrlHint || (preset.component_type === 'Call to action' && !isPhoneHint)) {
          bType = 'URL';
        } else if (isPhoneHint) {
          bType = 'PHONE_NUMBER';
        }

        const rawLabel = b.label || b.text || preset.title || '';
        if (hasDisallowedMetaButtonEmoji(rawLabel)) {
          strippedEmojisCount += 1;
        }

        const item = {
          type: bType,
          text: sanitizeMetaButtonLabel(rawLabel, `Action ${idx + 1}`)
        };
        if (bType === 'URL') {
          item.url = /^https?:\/\//i.test(targetVal) ? targetVal : 'https://example.com';
        }
        if (bType === 'PHONE_NUMBER') {
          item.phone_number = /^\+?[0-9]{7,15}$/.test(targetVal) ? targetVal : '+919999999999';
        }
        return item;
      });
    }

    if (presetButtons.length === 0) {
      const rawFallback = preset.title || preset.name || '';
      if (hasDisallowedMetaButtonEmoji(rawFallback)) {
        strippedEmojisCount += 1;
      }
      presetButtons = [{ type: 'QUICK_REPLY', text: sanitizeMetaButtonLabel(rawFallback, 'Action') }];
    }

    setButtonSanitizeNotice(
      strippedEmojisCount > 0
        ? 'Meta does not allow emojis inside approved Template buttons (e.g. 👍 / 👎), so icons were removed here to prevent Meta Error 100. Emojis still appear when sending Interactive Buttons in 24h Inbox or Automations.'
        : ''
    );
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
  }, [activeFilter, categoryFilter]);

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
    setEditingDraftId(null);
    setFormName('');
    setFormCategory('MARKETING');
    setFormLanguage('en');
    setHeaderType('NONE');
    setHeaderText('');
    setHeaderExample('');
    setBodyText('Hello {{1}}, welcome to our official WhatsApp channel!');
    setVariableExamples({ '1': 'Customer' });
    setFooterText('');
    setButtons([]);
    setButtonSanitizeNotice('');
    if (accounts.length > 0) {
      const defaultAcc = accounts.find(a => a.is_primary) || accounts.find(a => a.is_default) || accounts[0];
      setFormAccountId(defaultAcc.id);
    }
    setShowCreateModal(true);
  };

  const handleOpenEditDraft = (tpl) => {
    setFormError('');
    const secureId = tpl.hash_id || encodeHashId(tpl.id);
    setEditingDraftId(secureId);
    setFormName(tpl.name || '');
    setFormCategory(tpl.category || 'MARKETING');
    setFormLanguage(tpl.language || 'en');
    setFormAccountId(tpl.whatsapp_account_id || accounts[0]?.id || '');

    const comps = Array.isArray(tpl.components)
      ? tpl.components
      : (typeof tpl.components === 'string' ? JSON.parse(tpl.components || '[]') : []);
    const hComp = comps.find(c => (c.type || '').toUpperCase() === 'HEADER');
    const bComp = comps.find(c => (c.type || '').toUpperCase() === 'BODY');
    const fComp = comps.find(c => (c.type || '').toUpperCase() === 'FOOTER');
    const btnsComp = comps.find(c => (c.type || '').toUpperCase() === 'BUTTONS');

    if (hComp) {
      const fmt = (hComp.format || 'NONE').toUpperCase();
      setHeaderType(fmt);
      setHeaderText(hComp.text || '');
      setHeaderExample(
        hComp.example?.header_text?.[0] ||
        hComp.example?.header_handle?.[0] ||
        ''
      );
    } else {
      setHeaderType('NONE');
      setHeaderText('');
      setHeaderExample('');
    }

    const nextBody = bComp?.text || '';
    setBodyText(nextBody);
    const nextExamples = {};
    if (bComp?.example?.body_text?.[0]) {
      bComp.example.body_text[0].forEach((val, idx) => {
        nextExamples[String(idx + 1)] = val;
      });
    } else if (Array.isArray(bComp?.example?.body_text_named_params)) {
      bComp.example.body_text_named_params.forEach((item) => {
        if (item.param_name) nextExamples[item.param_name] = item.example;
      });
    }
    setVariableExamples(nextExamples);
    setFooterText(fComp?.text || '');
    setButtons(Array.isArray(btnsComp?.buttons) ? btnsComp.buttons.map(b => ({ ...b })) : []);
    setButtonSanitizeNotice('');
    setShowCreateModal(true);
  };

  const handleShootDraftTemplate = (tpl) => {
    setConfirmDialog({ type: 'shoot', tpl });
  };

  const handleDeleteTemplate = (tpl) => {
    setConfirmDialog({ type: 'delete', tpl });
  };

  const handleConfirmModalAction = async () => {
    if (!confirmDialog?.tpl) return;
    const { type, tpl } = confirmDialog;
    const secureId = tpl.hash_id || encodeHashId(tpl.id);
    try {
      setConfirmBusy(true);
      setFeedbackMsg(null);
      if (type === 'shoot') {
        setSubmittingDraftId(secureId);
        const res = await api.post(`/whatsapp/templates/${secureId}/submit`);
        if (res.data?.success) {
          const nextStatus = res.data?.data?.status || 'PENDING';
          setFeedbackMsg({
            type: 'success',
            text: `Template "${tpl.name}" submitted to Meta! Status: ${nextStatus}.`
          });
        }
      } else {
        const res = await api.delete(`/whatsapp/templates/${secureId}`);
        if (res.data?.success) {
          setFeedbackMsg({ type: 'success', text: `Template "${tpl.name}" deleted.` });
          if (detailTemplate?.id === tpl.id) setDetailTemplate(null);
        }
      }
      setConfirmDialog(null);
      fetchTemplates();
    } catch (err) {
      setFeedbackMsg({
        type: 'danger',
        text: formatErrorString(
          err,
          type === 'shoot' ? 'Failed to submit draft template to Meta.' : 'Failed to delete template.'
        )
      });
    } finally {
      setConfirmBusy(false);
      setSubmittingDraftId(null);
    }
  };

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const params = {};
      if (activeFilter !== 'ALL') params.status = activeFilter;
      if (categoryFilter !== 'ALL') params.category = categoryFilter;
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
    } catch (_) { }
  }, [syncStorageKey]);

  useEffect(() => {
    if (!syncCooldownUntil || syncCooldownUntil <= Date.now()) {
      setSyncCooldownSeconds(0);
      try {
        localStorage.removeItem(syncStorageKey);
      } catch (_) { }
      return undefined;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((syncCooldownUntil - Date.now()) / 1000));
      setSyncCooldownSeconds(remaining);
      if (remaining === 0) {
        setSyncCooldownUntil(0);
        try {
          localStorage.removeItem(syncStorageKey);
        } catch (_) { }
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
    } catch (_) { }
  };

  const handleSyncFromMeta = async () => {
    if (syncing || syncCooldownSeconds > 0) return;

    try {
      setSyncing(true);
      setFeedbackMsg(null);
      const res = await api.post('/whatsapp/templates/sync', {});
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

  const handleViewTemplate = async (tpl) => {
    if (!tpl) return;
    setPreviewExpanded(false);
    setDetailTemplate(tpl);
    setDetailLoading(true);
    try {
      const secureId = tpl.hash_id || encodeHashId(tpl.id);
      const res = await api.get(`/whatsapp/templates/${secureId}`);
      if (res.data?.success && res.data?.data) {
        setDetailTemplate(res.data.data);
      }
    } catch (err) {
      setFeedbackMsg({
        type: 'warning',
        text: formatErrorString(err, 'Could not refresh latest template details from server.')
      });
    } finally {
      setDetailLoading(false);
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
      let defaultMedia = tpl.header_media_url || '';
      if (!defaultMedia && headerComp?.example?.header_handle?.[0]) {
        const handle = headerComp.example.header_handle[0];
        if (typeof handle === 'string' && (handle.startsWith('http') || handle.startsWith('/'))) {
          defaultMedia = handle;
        }
      }
      if (defaultMedia && (defaultMedia.includes('10000000_1429385345595388') || defaultMedia.includes('ForBiggerBlazes'))) {
        defaultMedia = '';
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
          message: `Test message successfully dispatched to +${quickTestPhone.replace(/[^0-9]/g, '')}`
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
    const next = buttons.filter((_, i) => i !== index);
    setButtons(next);
    if (next.length === 0) {
      setButtonSanitizeNotice('');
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
        headerPayload = {
          type: headerType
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
        buttons: buttons.length > 0 ? buttons : [],
        isDraft: true
      };

      const res = editingDraftId
        ? await api.put(`/whatsapp/templates/${editingDraftId}`, payload)
        : await api.post('/whatsapp/templates', payload);
      if (res.data?.success) {
        setShowCreateModal(false);
        setEditingDraftId(null);
        setFeedbackMsg({
          type: 'success',
          text: editingDraftId
            ? `Draft template "${cleanName}" updated! Click Shoot to submit it to Meta.`
            : `Template "${cleanName}" saved as DRAFT! Click Shoot to submit it to Meta.`
        });
        setFormName('');
        setBodyText('Hello {{1}}, welcome to our official WhatsApp channel!');
        setFooterText('');
        setButtons([]);
        fetchTemplates();
      }
    } catch (err) {
      console.error('Save template draft failed', err.response?.data || err);
      setFormError(formatErrorString(err, 'Failed to save template draft.'));
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters = activeFilter !== 'ALL' || categoryFilter !== 'ALL' || searchQuery.trim() !== '';

  const clearAllFilters = () => {
    setActiveFilter('ALL');
    setCategoryFilter('ALL');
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
      hMediaUrl = '';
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
          } else if (hMediaUrl.includes('whatsappdrt.cloud/uploads/templates/')) {
            hMediaUrl = hMediaUrl.replace('whatsappdrt.cloud/uploads/templates/', 'whatsappdrt.cloud/api/uploads/templates/');
          } else if (hMediaUrl.includes('aiveexa.com/uploads/templates/')) {
            hMediaUrl = hMediaUrl.replace('aiveexa.com/uploads/templates/', 'whatsappdrt.cloud/api/uploads/templates/');
          }
        }
        if (hType === 'VIDEO' && (!hMediaUrl || hMediaUrl.includes('10000000_1429385345595388') || hMediaUrl.includes('ForBiggerBlazes') || hMediaUrl.startsWith('4::') || (!hMediaUrl.startsWith('http') && !hMediaUrl.startsWith('/')) || tpl?.name === '4_yuvi_vid_test')) {
          hMediaUrl = 'https://whatsappdrt.cloud/api/uploads/templates/arlak_pharma_15mb.mp4';
        }
      }
      const bComp = comps.find(c => c.type === 'BODY' || c.type === 'body');
      bText = bComp?.text || 'No body text';
      const fComp = comps.find(c => c.type === 'FOOTER' || c.type === 'footer');
      fText = fComp?.text || '';
      const btnsComp = comps.find(c => c.type === 'BUTTONS' || c.type === 'buttons');
      btnList = btnsComp?.buttons || [];
    }

    const previewAccount =
      accounts.find((a) => String(a.id) === String(formAccountId)) ||
      accounts.find((a) => a.is_primary) ||
      accounts[0] ||
      null;
    const previewBizName =
      previewAccount?.verified_name ||
      previewAccount?.display_name ||
      'WhatsApp Business';

    return (
      <div className="wa-phone-mockup">
        <div className="wa-screen">
          <div className="wa-screen-header">
            <div className="wa-screen-avatar">
              <i className="bi bi-whatsapp"></i>
            </div>
            <div className="flex-grow-1 text-start">
              <div className="fw-bold small d-flex align-items-center gap-1 text-white">
                <span className="text-truncate" style={{ maxWidth: '150px' }}>{previewBizName}</span>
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
                              e.currentTarget.src = 'https://whatsappdrt.cloud/api/uploads/templates/arlak_pharma_15mb.mp4';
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
                        <div className="wa-doc-title">Document_Catalog.pdf</div>
                        <div className="wa-doc-meta">PDF Document</div>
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
                    <span>{isForm ? sanitizeMetaButtonLabel(btn.text, btn.text || `Action ${idx + 1}`) : btn.text}</span>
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
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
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

            <div className="mt-view-toggle">
              <button
                type="button"
                className={`mt-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => setViewMode('table')}
                title="Table View"
              >
                <i className="bi bi-table"></i>
              </button>
              <button
                type="button"
                className={`mt-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Box / Grid View"
              >
                <i className="bi bi-grid-fill"></i>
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
                    {tpl.status === 'DRAFT' ? (
                      <>
                        <button
                          type="button"
                          className="mt-btn-quick-test"
                          disabled={submittingDraftId === (tpl.hash_id || encodeHashId(tpl.id))}
                          onClick={() => handleShootDraftTemplate(tpl)}
                          title="Shoot / Submit Template to Meta"
                        >
                          {submittingDraftId === (tpl.hash_id || encodeHashId(tpl.id)) ? (
                            <span className="spinner-border spinner-border-sm" role="status" />
                          ) : (
                            <i className="bi bi-send-fill" style={{ fontSize: '0.75rem' }}></i>
                          )}
                          <span>Shoot to Meta</span>
                        </button>

                        <button
                          type="button"
                          className="mt-btn-more"
                          onClick={() => handleOpenEditDraft(tpl)}
                          title="Edit Draft Template"
                        >
                          <i className="bi bi-pencil text-success"></i>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="mt-btn-quick-test"
                        onClick={() => handleOpenQuickTest(tpl)}
                        title="Send instant test message to your WhatsApp"
                      >
                        <i className="bi bi-send-fill" style={{ fontSize: '0.75rem' }}></i>
                        <span>Quick Test</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="mt-btn-more"
                      onClick={() => handleViewTemplate(tpl)}
                      title="View Template"
                    >
                      <i className="bi bi-eye"></i>
                    </button>

                    {tpl.status !== 'DRAFT' && (
                      <button
                        type="button"
                        className="mt-btn-more"
                        onClick={() => handleCheckLiveStatus(tpl)}
                        title="Check Live Meta Status"
                      >
                        <i className="bi bi-arrow-clockwise text-primary"></i>
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        className="mt-btn-more"
                        onClick={() => handleDeleteTemplate(tpl)}
                        title="Delete Template"
                      >
                        <i className="bi bi-trash text-danger"></i>
                      </button>
                    )}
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
                  <th>Meta Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.map(tpl => {
                  const statusClass = tpl.status === 'APPROVED' ? 'badge-approved' :
                    tpl.status === 'DRAFT' ? 'badge-draft' :
                    tpl.status === 'PENDING' ? 'badge-pending' :
                      tpl.status === 'REJECTED' ? 'badge-rejected' : 'badge-paused';
                  const tplSecureId = tpl.hash_id || encodeHashId(tpl.id);
                  const isDraftTpl = tpl.status === 'DRAFT';

                  const catClass = tpl.category === 'MARKETING' ? 'badge-category-marketing' :
                    tpl.category === 'UTILITY' ? 'badge-category-utility' : 'badge-category-auth';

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
                        <span className={`badge-status ${statusClass}`}>
                          <span className="status-dot"></span>
                          <span>{tpl.status}</span>
                        </span>
                      </td>
                      <td className="text-end">
                        <div className="d-flex align-items-center justify-content-end gap-1">
                          {isDraftTpl && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditDraft(tpl)}
                                className="btn btn-sm btn-outline-success py-1 px-2"
                                title="Edit Draft Template"
                              >
                                <i className="bi bi-pencil"></i>
                              </button>
                              <button
                                type="button"
                                disabled={submittingDraftId === tplSecureId}
                                onClick={() => handleShootDraftTemplate(tpl)}
                                className="btn btn-sm btn-success py-1 px-2"
                                title="Shoot / Submit Template to Meta"
                              >
                                {submittingDraftId === tplSecureId ? (
                                  <span className="spinner-border spinner-border-sm me-1" role="status" />
                                ) : (
                                  <i className="bi bi-send me-1"></i>
                                )}
                                Shoot
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleViewTemplate(tpl)}
                            className="btn btn-sm btn-outline-secondary py-1 px-2"
                            title="View Template"
                          >
                            <i className="bi bi-eye"></i>
                          </button>
                          {!isDraftTpl && (
                            <>
                              <button
                                onClick={() => handleOpenQuickTest(tpl)}
                                className="btn btn-sm btn-success py-1 px-2"
                                title="Quick Test Send"
                              >
                                <i className="bi bi-send-fill me-1"></i> Test
                              </button>
                              <button
                                onClick={() => handleCheckLiveStatus(tpl)}
                                className="btn btn-sm btn-outline-primary py-1 px-2"
                                title="Check Live Status"
                              >
                                <i className="bi bi-arrow-clockwise"></i>
                              </button>
                            </>
                          )}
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
                      <h5 className="modal-title fw-bold text-dark mb-0">
                        {editingDraftId ? 'Edit Draft WhatsApp Template' : 'Create WhatsApp Template'}
                      </h5>
                      <p className="text-muted small mb-0">
                        {editingDraftId ? 'Update your draft before submitting to Meta' : 'Save as draft first, then shoot to Meta approval queue when ready'}
                      </p>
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
                            onChange={(e) => setHeaderType(e.target.value)}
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

                          {/* Notice for MEDIA headers */}
                          {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && (
                            <div className="alert alert-info py-2 px-3 small mb-0 rounded-2 d-flex align-items-start gap-2" style={{ fontSize: '0.75rem' }}>
                              <i className="bi bi-info-circle-fill text-info fs-6 mt-1 flex-shrink-0"></i>
                              <div>
                                No {headerType.toLowerCase()} upload needed while submitting. Once Meta approves this template, you can attach your actual {headerType.toLowerCase()} when sending a campaign.
                              </div>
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
                                Add custom buttons or choose from your Interactive Buttons Library (Meta template buttons support plain text only; emojis are removed automatically)
                              </div>
                            </div>

                            <div className="d-flex align-items-center gap-2">
                              {/* Searchable Preset Dropdown */}
                              <div className="tpl-preset-dropdown-wrap" ref={presetDropdownRef}>
                                <button
                                  type="button"
                                  className="tpl-preset-trigger-btn"
                                  onClick={() => {
                                    const nextOpen = !presetDropdownOpen;
                                    setPresetDropdownOpen(nextOpen);
                                    if (nextOpen) {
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
                                      {loadingPresets && interactivePresets.length === 0 ? (
                                        <div className="p-3 text-center text-muted small">
                                          <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                                          Loading saved buttons...
                                        </div>
                                      ) : filteredPresets.length === 0 ? (
                                        <div className="p-3 text-center text-muted small">
                                          <i className="bi bi-inbox d-block mb-1 fs-5"></i>
                                          {presetSearch ? 'No matching button presets' : 'No presets found'}
                                        </div>
                                      ) : (
                                        filteredPresets.map((preset) => {
                                          const cardBtns = normalizePresetButtonsData(preset);

                                          return (
                                            <div
                                              key={preset.id}
                                              className="tpl-preset-item"
                                              onClick={() => handleSelectInteractivePreset(preset)}
                                              title="Click to apply these buttons"
                                            >
                                              <div className="tpl-preset-item-header">
                                                <span className="tpl-preset-item-title">{preset.title || preset.name}</span>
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
                                                    {cb.label || cb.text}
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

                          {buttonSanitizeNotice && (
                            <div className="alert alert-warning py-2 px-3 small d-flex align-items-start justify-content-between gap-2 mb-2 rounded-3">
                              <div>
                                <i className="bi bi-info-circle-fill me-2"></i>
                                <span>{buttonSanitizeNotice}</span>
                              </div>
                              <button
                                type="button"
                                className="btn-close btn-sm"
                                style={{ fontSize: '0.65rem' }}
                                onClick={() => setButtonSanitizeNotice('')}
                                aria-label="Dismiss"
                              ></button>
                            </div>
                          )}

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
                                  {hasDisallowedMetaButtonEmoji(btn.text) && (
                                    <div className="text-warning-emphasis mt-1" style={{ fontSize: '0.7rem' }}>
                                      <i className="bi bi-exclamation-triangle-fill me-1"></i>
                                      Meta removes emojis from Template buttons (only works in 24h Interactive Buttons).
                                    </div>
                                  )}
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
                            disabled={submitting}
                            className="btn btn-success d-flex align-items-center gap-2"
                          >
                            {submitting ? (
                              <>
                                <div className="spinner-border spinner-border-sm" role="status"></div>
                                <span>{editingDraftId ? 'Updating Draft...' : 'Saving Draft...'}</span>
                              </>
                            ) : (
                              <>
                                <i className="bi bi-bookmark-check-fill"></i>
                                <span>{editingDraftId ? 'Update Draft' : 'Save as Draft'}</span>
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
        {/* VIEW TEMPLATE MODAL (Eye Button — Matches Reference) */}
        {/* ========================================================= */}
        {detailTemplate && (() => {
          const comps = Array.isArray(detailTemplate.components)
            ? detailTemplate.components
            : (() => {
                try { return JSON.parse(detailTemplate.components || '[]'); } catch (_) { return []; }
              })();
          const hComp = comps.find((c) => (c.type || '').toUpperCase() === 'HEADER');
          const bComp = comps.find((c) => (c.type || '').toUpperCase() === 'BODY');
          const fComp = comps.find((c) => (c.type || '').toUpperCase() === 'FOOTER');
          const btnsComp = comps.find((c) => (c.type || '').toUpperCase() === 'BUTTONS');
          const btnList = Array.isArray(btnsComp?.buttons) ? btnsComp.buttons : [];

          const headerFormatLabel = hComp?.format
            ? hComp.format.charAt(0).toUpperCase() + hComp.format.slice(1).toLowerCase()
            : 'None';

          let hMediaUrl = hComp?.example?.header_handle?.[0] || hComp?.example_url || hComp?.url || '';
          if (hMediaUrl && typeof hMediaUrl === 'string') {
            if (hMediaUrl.startsWith('/uploads/')) hMediaUrl = '/api' + hMediaUrl;
            else if (hMediaUrl.includes('whatsappdrt.cloud/uploads/templates/')) {
              hMediaUrl = hMediaUrl.replace('whatsappdrt.cloud/uploads/templates/', 'whatsappdrt.cloud/api/uploads/templates/');
            } else if (hMediaUrl.includes('aiveexa.com/uploads/templates/')) {
              hMediaUrl = hMediaUrl.replace('aiveexa.com/uploads/templates/', 'whatsappdrt.cloud/api/uploads/templates/');
            }
          }

          const rawBody = bComp?.text || '';
          let previewBody = rawBody;
          const bodyExamples = Array.isArray(bComp?.example?.body_text?.[0]) ? bComp.example.body_text[0] : [];
          if (bodyExamples.length > 0 && rawBody) {
            bodyExamples.forEach((val, idx) => {
              if (val !== undefined && val !== null && String(val).trim() !== '') {
                previewBody = previewBody.split(`{{${idx + 1}}}`).join(String(val));
              }
            });
          }

          const isLongPreview = previewBody.length > 105;
          const shortPreview = isLongPreview ? previewBody.slice(0, 90).trimEnd() : previewBody;

          const formatShortDate = (val) => {
            if (!val) return '—';
            const d = new Date(val);
            if (isNaN(d.getTime())) return '—';
            return `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}, ${d.getFullYear()}`;
          };

          const matchedAcc = accounts.find((a) => String(a.id) === String(detailTemplate.whatsapp_account_id)) || accounts[0] || null;
          const bizName = detailTemplate.account?.verified_name || detailTemplate.account?.display_name || matchedAcc?.verified_name || matchedAcc?.display_name || 'WhatsApp Business';
          const bizAvatar = detailTemplate.account?.profile_picture_url || null;
          const statusLower = String(detailTemplate.status || 'PENDING').toLowerCase();
          const previewTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();

          return (
            <div
              className="modal fade show d-block"
              tabIndex="-1"
              style={{ backgroundColor: 'rgba(15,23,42,0.55)' }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setDetailTemplate(null);
              }}
            >
              <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable" style={{ maxWidth: '940px' }}>
                <div className="modal-content tpl-view-modal-card border-0">
                  <div className="modal-body p-4 p-md-4">
                    {/* Top Header: View Template + Status Badge + Close */}
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                      <div className="d-flex align-items-center gap-2">
                        <h5 className="tpl-view-title mb-0">View Template</h5>
                        {detailLoading && (
                          <span className="spinner-border spinner-border-sm text-success" role="status" aria-hidden="true"></span>
                        )}
                      </div>
                      <div className="d-flex align-items-center gap-2">
                        <span className={`tpl-view-status-pill ${statusLower}`}>
                          {statusLower}
                        </span>
                        <button
                          type="button"
                          className="btn-close"
                          aria-label="Close"
                          onClick={() => setDetailTemplate(null)}
                        ></button>
                      </div>
                    </div>

                    {/* Soft Blue Info Banner */}
                    <div className="tpl-view-info-banner mb-4">
                      <i className="bi bi-info-circle"></i>
                      <span>Submitted templates cannot be edited. Delete and recreate this template to make changes.</span>
                    </div>

                    {detailTemplate.status === 'REJECTED' && detailTemplate.rejection_reason && (
                      <div className="rejection-banner mb-4">
                        <h6 className="fw-bold mb-1 text-danger d-flex align-items-center gap-1">
                          <i className="bi bi-x-octagon-fill"></i>
                          <span>Meta Rejection Reason</span>
                        </h6>
                        <p className="mb-0">{detailTemplate.rejection_reason}</p>
                      </div>
                    )}

                    {/* Main Two Column Body */}
                    <div className="row g-4 align-items-start">
                      {/* Left Column: Metadata + Body */}
                      <div className="col-12 col-lg-7">
                        <div className="tpl-view-meta-grid mb-4">
                          <div>
                            <div className="tpl-view-meta-label">Category</div>
                            <div className="tpl-view-meta-val">{detailTemplate.category || 'MARKETING'}</div>
                          </div>
                          <div>
                            <div className="tpl-view-meta-label">Language</div>
                            <div className="tpl-view-meta-val">{detailTemplate.language || 'en'}</div>
                          </div>
                          <div>
                            <div className="tpl-view-meta-label">Header</div>
                            <div className="tpl-view-meta-val">{headerFormatLabel}</div>
                          </div>
                          <div>
                            <div className="tpl-view-meta-label">Submitted</div>
                            <div className="tpl-view-meta-val">{formatShortDate(detailTemplate.submitted_at)}</div>
                          </div>
                          <div>
                            <div className="tpl-view-meta-label">Reviewed</div>
                            <div className="tpl-view-meta-val">{formatShortDate(detailTemplate.reviewed_at)}</div>
                          </div>
                          <div>
                            <div className="tpl-view-meta-label">Meta ID</div>
                            <div className="tpl-view-meta-val font-monospace" style={{ fontSize: '0.88rem' }}>
                              {detailTemplate.meta_template_id || '—'}
                            </div>
                          </div>
                        </div>

                        <div className="mb-3">
                          <div className="tpl-view-body-label">Body</div>
                          <div className="tpl-view-body-text">
                            {rawBody || '—'}
                          </div>
                        </div>

                        {fComp?.text && (
                          <div className="mb-3">
                            <div className="tpl-view-body-label">Footer</div>
                            <div className="tpl-view-body-text text-muted small">{fComp.text}</div>
                          </div>
                        )}

                        {btnList.length > 0 && (
                          <div className="mb-2">
                            <div className="tpl-view-body-label">Buttons</div>
                            <div className="d-flex flex-wrap gap-2 mt-1">
                              {btnList.map((b, i) => (
                                <span key={i} className="badge bg-light text-dark border px-2 py-1 fw-normal">
                                  <i className={`bi me-1 ${b.type === 'URL' ? 'bi-box-arrow-up-right' : b.type === 'PHONE_NUMBER' ? 'bi-telephone' : 'bi-reply'}`}></i>
                                  {b.text}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right Column: Recipient Preview */}
                      <div className="col-12 col-lg-5">
                        <div className="tpl-view-preview-heading">Recipient Preview</div>

                        <div className="tpl-view-wa-box">
                          {/* Dark Teal WhatsApp Header */}
                          <div className="tpl-view-wa-header">
                            <div className="tpl-view-wa-avatar">
                              {bizAvatar ? (
                                <img src={bizAvatar} alt={bizName} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                              ) : (
                                <i className="bi bi-whatsapp"></i>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="tpl-view-wa-bizname text-truncate">{bizName}</div>
                              <div className="tpl-view-wa-sub">business account</div>
                            </div>
                          </div>

                          {/* Warm Beige Chat Canvas */}
                          <div className="tpl-view-wa-canvas">
                            <div className="tpl-view-wa-bubble">
                              {hComp && hComp.format === 'TEXT' && hComp.text && (
                                <div className="fw-bold text-dark mb-1" style={{ fontSize: '0.86rem' }}>{hComp.text}</div>
                              )}
                              {hComp && hComp.format === 'IMAGE' && (
                                hMediaUrl && (hMediaUrl.startsWith('http') || hMediaUrl.startsWith('/')) ? (
                                  <img src={hMediaUrl} alt="Header" className="w-100 rounded mb-2" style={{ maxHeight: '140px', objectFit: 'cover' }} />
                                ) : (
                                  <div className="rounded bg-light text-secondary text-center py-3 mb-2 small border">
                                    <i className="bi bi-image me-1"></i>Image Header
                                  </div>
                                )
                              )}
                              {hComp && hComp.format === 'VIDEO' && (
                                hMediaUrl && (hMediaUrl.startsWith('http') || hMediaUrl.startsWith('/')) ? (
                                  <video src={hMediaUrl} className="w-100 rounded mb-2" style={{ maxHeight: '140px', objectFit: 'cover' }} controls />
                                ) : (
                                  <div className="rounded bg-light text-secondary text-center py-3 mb-2 small border">
                                    <i className="bi bi-play-circle me-1"></i>Video Header
                                  </div>
                                )
                              )}
                              {hComp && hComp.format === 'DOCUMENT' && (
                                <div className="rounded bg-light text-dark px-2 py-2 mb-2 small border d-flex align-items-center gap-2">
                                  <i className="bi bi-file-earmark-pdf text-danger"></i>
                                  <span>Document Attachment</span>
                                </div>
                              )}

                              <div className="tpl-view-wa-bubble-text">
                                {isLongPreview && !previewExpanded ? (
                                  <>
                                    <span>{shortPreview}</span>
                                    <div className="text-muted">...</div>
                                    <button
                                      type="button"
                                      className="tpl-view-readmore-btn"
                                      onClick={() => setPreviewExpanded(true)}
                                    >
                                      Read more
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span>{previewBody || 'No body text'}</span>
                                    {isLongPreview && (
                                      <div>
                                        <button
                                          type="button"
                                          className="tpl-view-readmore-btn"
                                          onClick={() => setPreviewExpanded(false)}
                                        >
                                          Show less
                                        </button>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {fComp?.text && (
                                <div className="text-muted mt-1" style={{ fontSize: '0.73rem' }}>{fComp.text}</div>
                              )}

                              <div className="tpl-view-wa-time">{previewTime}</div>
                            </div>

                            {btnList.length > 0 && (
                              <div className="d-flex flex-column gap-1 mt-1">
                                {btnList.map((btn, idx) => (
                                  <div key={idx} className="tpl-view-wa-btn">
                                    <i className={`bi me-1 ${btn.type === 'URL' ? 'bi-box-arrow-up-right' : btn.type === 'PHONE_NUMBER' ? 'bi-telephone-fill' : 'bi-reply-fill'}`}></i>
                                    <span>{btn.text}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="tpl-view-preview-note mt-2">
                          An approximation &mdash; WhatsApp controls the final rendering.<br />
                          Placeholders show the example values saved with this template.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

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
                          <TemplateMediaSelector
                            format={format}
                            value={quickTestMediaUrl}
                            onChange={setQuickTestMediaUrl}
                            onUploadingChange={setQuickTestMediaUploading}
                            compact
                          />
                        </div>
                      );
                    })()}
                  </div>

                  <div className="modal-footer bg-light px-4 py-3 d-flex justify-content-between">
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setQuickTestTemplate(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-success btn-sm d-flex align-items-center gap-2 shadow-xs" disabled={quickTestSending || quickTestMediaUploading || quickTestTemplate.status !== 'APPROVED'}>
                      <i className={`bi ${quickTestSending ? 'bi-arrow-repeat spin-icon' : 'bi-send-fill'}`}></i>
                      <span>{quickTestSending ? 'Dispatching...' : 'Send Live Test'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        <ConfirmActionModal
          show={Boolean(confirmDialog)}
          title={confirmDialog?.type === 'shoot' ? 'Shoot Template to Meta' : 'Delete Template'}
          message={
            confirmDialog?.type === 'shoot'
              ? `Submit draft template "${confirmDialog?.tpl?.name}" to Meta Cloud API for approval now?`
              : `Are you sure you want to delete template "${confirmDialog?.tpl?.name}"?`
          }
          details={
            confirmDialog?.tpl
              ? [
                  { label: 'Template', value: confirmDialog.tpl.name },
                  { label: 'Category', value: confirmDialog.tpl.category || 'MARKETING' },
                  { label: 'Language', value: confirmDialog.tpl.language || 'en' }
                ]
              : []
          }
          confirmText={confirmDialog?.type === 'shoot' ? 'Shoot to Meta' : 'Delete'}
          variant={confirmDialog?.type === 'shoot' ? 'success' : 'danger'}
          iconClass={confirmDialog?.type === 'shoot' ? 'bi-send-fill' : 'bi-trash3-fill'}
          loading={confirmBusy}
          onConfirm={handleConfirmModalAction}
          onCancel={() => {
            if (!confirmBusy) setConfirmDialog(null);
          }}
        />
      </div>
    </div>
  );
}
