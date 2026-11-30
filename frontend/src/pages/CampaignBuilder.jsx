import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import CountryPhoneInput, { COUNTRY_CODES } from '../components/CountryPhoneInput';
import TemplateMediaSelector from '../components/TemplateMediaSelector';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function CampaignBuilder() {
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toastMsg, setToastMsg] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const setFieldError = (field, message) => {
    setFieldErrors(prev => ({ ...prev, [field]: message }));
  };

  const clearFieldError = (field) => {
    setFieldErrors(prev => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  };

  // Form State
  const [campaignName, setCampaignName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [customPurpose, setCustomPurpose] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState([]);
  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const [headerMediaUrl, setHeaderMediaUrl] = useState('');
  const [headerMediaUploading, setHeaderMediaUploading] = useState(false);
  const [variableMappings, setVariableMappings] = useState({
    var_1: 'contact.name',
    var_2: '30',
    var_3: 'FESTIVE30'
  });

  // Audience Targeting Mode: 'groups' (Contact Groups), 'tags' (Segment Tags / All), 'specific' (Pick Specific Contacts), 'csv' (Upload CSV Audience)
  const [audienceMode, setAudienceMode] = useState('groups');
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedContactIds, setSelectedContactIds] = useState([]);
  const [availableContacts, setAvailableContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [optedInOnly, setOptedInOnly] = useState(true);

  // CSV Upload, Validation & Review State
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRawText, setCsvRawText] = useState('');
  const [csvReviewRows, setCsvReviewRows] = useState([]);
  const [csvStats, setCsvStats] = useState({ total: 0, valid: 0, duplicates: 0, invalid: 0 });
  const [csvFilterTab, setCsvFilterTab] = useState('all'); // 'all' | 'valid' | 'duplicates' | 'invalid'
  const [csvSearchTerm, setCsvSearchTerm] = useState('');
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const [csvAppliedMessage, setCsvAppliedMessage] = useState(null);
  const [csvColumnMapping, setCsvColumnMapping] = useState({ phone: '', name: '', email: '', tag: '' });
  const [csvDefaultCountryCode, setCsvDefaultCountryCode] = useState('91');

  // Helper date getters for scheduling
  const getTodayString = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const getDefaultTimeString = () => {
    const future = new Date(Date.now() + 30 * 60 * 1000);
    const h = String(future.getHours()).padStart(2, '0');
    const m = String(Math.ceil(future.getMinutes() / 5) * 5 % 60).padStart(2, '0');
    return `${h}:${m}`;
  };

  // Campaign Schedule Dispatch State
  const [scheduleMode, setScheduleMode] = useState('immediate'); // 'immediate' | 'scheduled'
  const [scheduleDate, setScheduleDate] = useState(getTodayString());
  const [scheduleTime, setScheduleTime] = useState(getDefaultTimeString());

  // Resources
  const [accounts, setAccounts] = useState([]);
  const [tags, setTags] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [audienceEstimate, setAudienceEstimate] = useState(null);
  const [preflightData, setPreflightData] = useState(null);

  // Manual WhatsApp Account Modal State
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [manualAccount, setManualAccount] = useState({
    displayName: '',
    phoneNumber: '',
    phoneNumberId: '',
    wabaId: '',
    accessToken: ''
  });
  const [addingAccount, setAddingAccount] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    loadPrerequisites();
  }, []);

  const loadPrerequisites = async () => {
    try {
      setLoadingContacts(true);
      setLoadingGroups(true);
      const [accRes, tagRes, tplRes, contactRes, groupRes] = await Promise.all([
        api.get('/whatsapp/accounts'),
        api.get('/contacts/tags'),
        api.get('/whatsapp/templates?status=APPROVED&limit=100'),
        api.get('/contacts?limit=500'),
        api.get('/contact-groups')
      ]);

      let initialAccountId = 1;
      if (accRes.data?.success && accRes.data.data.length > 0) {
        setAccounts(accRes.data.data);
        initialAccountId = accRes.data.data[0].id;
        setSelectedAccountIds([initialAccountId]);
      } else {
        const fallbackAccounts = [
          { id: 1, display_name: 'Yuvraj', phone_number: '+91 86014 67210', waba_id: '1618945099958602', messaging_limit_tier: 'TIER_250', quality_rating: 'GREEN' },
          { id: 2, display_name: 'Kalaakchar', phone_number: '+91 70814 99089', waba_id: '1763651071618866', messaging_limit_tier: 'TIER_250', quality_rating: 'GREEN' }
        ];
        setAccounts(fallbackAccounts);
        initialAccountId = 1;
        setSelectedAccountIds([1]);
      }
      if (tagRes.data?.success) setTags(tagRes.data.data);
      if (groupRes.data?.success) {
        setGroups(groupRes.data.data || []);
        if (groupRes.data.data?.length > 0) {
          setSelectedGroupIds([groupRes.data.data[0].id]);
        }
      }
      if (tplRes.data?.success && tplRes.data.data.length > 0) {
        const allLoadedTemplates = tplRes.data.data;
        setTemplates(allLoadedTemplates);

        // Preselect template for initial account
        const accountTpls = allLoadedTemplates.filter(t =>
          t.whatsapp_account_id === initialAccountId ||
          t.whatsapp_account_id === Number(initialAccountId)
        );
        const activeTpls = accountTpls.length > 0 ? accountTpls : allLoadedTemplates;
        const welcomeTpl = activeTpls.find(t => t.name === 'welcome_msg');
        const defaultTpl = welcomeTpl || activeTpls[0];
        if (defaultTpl) {
          setTemplateId(defaultTpl.id);
          applyTemplateMappings(defaultTpl);
        }
      }
      if (contactRes.data?.contacts) {
        setAvailableContacts(contactRes.data.contacts);
      }
    } catch (err) {
      console.error('Failed to load prerequisites', err);
    } finally {
      setLoadingContacts(false);
      setLoadingGroups(false);
    }
  };

  const applyTemplateMappings = (chosen) => {
    setHeaderMediaUrl('');
    clearFieldError('headerMedia');
    if (!chosen) {
      setVariableMappings({});
      return;
    }
    const comps = Array.isArray(chosen?.components)
      ? chosen.components
      : (typeof chosen?.components === 'string' ? JSON.parse(chosen?.components || '[]') : []);
    const body = comps.find(c => (c.type || '').toUpperCase() === 'BODY');
    const phs = Array.from(new Set(body?.text?.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []));
    const updated = {};
    phs.forEach((ph, idx) => {
      const clean = ph.replace(/[{}]/g, '');
      updated[clean] = idx === 0 ? 'contact.name' : '';
      updated[`var_${idx + 1}`] = idx === 0 ? 'contact.name' : '';
    });
    if (chosen?.name === 'welcome_msg') {
      updated.customer_name = 'contact.name';
      updated.var_1 = 'contact.name';
    }
    setVariableMappings(updated);
  };

  // Single-selection handler for WhatsApp Sending Account
  const selectAccount = (accountId) => {
    const id = Number(accountId);
    setSelectedAccountIds([id]);
    setError('');
    clearFieldError('senderAccount');

    // Filter templates specifically for this selected account
    const accTemplates = templates.filter(t =>
      t.whatsapp_account_id === id ||
      t.whatsapp_account_id === Number(id)
    );

    if (accTemplates.length > 0) {
      const welcomeTpl = accTemplates.find(t => t.name === 'welcome_msg');
      const defaultTpl = welcomeTpl || accTemplates[0];
      setTemplateId(defaultTpl.id);
      applyTemplateMappings(defaultTpl);
    } else {
      setTemplateId('');
      setVariableMappings({});
    }
  };

  const toggleContactSelection = (contactId) => {
    const id = Number(contactId);
    setError('');
    if (selectedContactIds.includes(id)) {
      setSelectedContactIds(selectedContactIds.filter(x => x !== id));
    } else {
      setSelectedContactIds([...selectedContactIds, id]);
    }
  };

  const handleSelectAllContacts = (filteredList) => {
    const idsToSelect = filteredList.map(c => Number(c.id));
    const merged = Array.from(new Set([...selectedContactIds, ...idsToSelect]));
    setSelectedContactIds(merged);
    setError('');
  };

  const handleDeselectAllContacts = (filteredList) => {
    const idsToRemove = new Set(filteredList.map(c => Number(c.id)));
    setSelectedContactIds(selectedContactIds.filter(id => !idsToRemove.has(id)));
  };

  const handleAddManualAccount = async (e) => {
    e.preventDefault();
    setAddingAccount(true);
    setAccountFeedback({ type: '', text: '' });

    try {
      const res = await api.post('/whatsapp/connect', manualAccount);
      if (res.data?.success) {
        const newAcc = res.data.data;
        // Add to state and auto-select
        setAccounts((prev) => [...prev, newAcc]);
        setSelectedAccountIds((prev) => [...prev, newAcc.id]);
        setShowAddAccountModal(false);
        setManualAccount({ displayName: '', phoneNumber: '', phoneNumberId: '', wabaId: '', accessToken: '' });
        setAccountFeedback({ type: 'success', text: `Connected ${newAcc.display_name} successfully!` });
      }
    } catch (err) {
      setAccountFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to connect WhatsApp account'
      });
    } finally {
      setAddingAccount(false);
    }
  };

  // Download CSV Template (dummy numbers without country code)
  const handleDownloadCsvTemplate = () => {
    const headers = 'Phone,Name,Email,City,Tag\n';
    const sampleRows = [
      '9565763089,Yuvraj Kushwaha,yuvi@example.com,Lucknow,VIP',
      '8601467210,Rahul Sharma,rahul@example.com,Delhi,Customer',
      '9876543210,Pooja Verma,pooja@example.com,Mumbai,FestiveLead',
      '9123456780,Amit Patel,amit@example.com,Bangalore,Retail',
      '9988776655,Sneha Gupta,sneha@example.com,Pune,NewLead'
    ].join('\n');
    const blob = new Blob([headers + sampleRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audience_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Helper to parse line with quotes
  const parseCsvLine = (line) => {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (c === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += c;
      }
    }
    result.push(cur.trim());
    return result;
  };

  // Phone normalizer for Indian & International numbers
  const normalizePhoneNumber = (raw, defaultCountryCode = csvDefaultCountryCode) => {
    if (!raw) return { isValid: false, phone: '', error: 'Empty phone number' };
    const cleaned = String(raw).replace(/[^\d+]/g, '');
    if (!cleaned) return { isValid: false, phone: '', error: 'Invalid characters in phone' };

    const code = String(defaultCountryCode || '91').replace(/\D/g, '') || '91';
    let formatted = cleaned;
    if (formatted.startsWith('+')) {
      // E.164 already
    } else if (formatted.startsWith('00')) {
      formatted = '+' + formatted.slice(2);
    } else if (formatted.startsWith('0')) {
      const stripped = formatted.slice(1);
      formatted = stripped.startsWith(code) ? '+' + stripped : '+' + code + stripped;
    } else if (
      (code === '91' && formatted.length === 10 && /^[6-9]/.test(formatted)) ||
      (code !== '91' && formatted.length >= 7 && formatted.length <= 10)
    ) {
      formatted = '+' + code + formatted;
    } else if (formatted.length >= 10 && formatted.length <= 15) {
      formatted = '+' + formatted;
    }

    const isValid = /^\+[1-9]\d{8,14}$/.test(formatted);
    return {
      isValid,
      phone: formatted,
      error: isValid ? null : `Invalid phone format (must be 9-15 digits E.164, e.g. +${code}9565763089)`
    };
  };

  // Process raw CSV text into review rows & stats
  const processCsvText = (text, fileName = 'contacts.csv', countryCodeOverride = csvDefaultCountryCode) => {
    setCsvRawText(text);
    setCsvFileName(fileName);
    setCsvAppliedMessage(null);
    setError('');

    const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length === 0) {
      setCsvReviewRows([]);
      setCsvStats({ total: 0, valid: 0, duplicates: 0, invalid: 0 });
      return;
    }

    const headers = parseCsvLine(lines[0]).map(h => h.replace(/^"|"$/g, '').trim());

    // Auto-detect columns
    let phoneCol = headers.find(h => /phone|mobile|contact|number|whatsapp/i.test(h)) || headers[0];
    let nameCol = headers.find(h => /name|customer|full_name/i.test(h)) || '';
    let emailCol = headers.find(h => /email|mail/i.test(h)) || '';
    let tagCol = headers.find(h => /tag|segment|group|city/i.test(h)) || '';

    setCsvColumnMapping({ phone: phoneCol, name: nameCol, email: emailCol, tag: tagCol });

    const seenPhones = new Set();
    const rows = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    for (let i = 1; i < lines.length; i++) {
      const vals = parseCsvLine(lines[i]);
      const rowObj = {};
      headers.forEach((h, idx) => {
        rowObj[h] = vals[idx] !== undefined ? vals[idx] : '';
      });

      const rawPhone = rowObj[phoneCol] || '';
      const name = nameCol ? rowObj[nameCol] : '';
      const email = emailCol ? rowObj[emailCol] : '';
      const tag = tagCol ? rowObj[tagCol] : '';

      const norm = normalizePhoneNumber(rawPhone, countryCodeOverride);
      let status = 'valid';
      let note = 'Ready for broadcast';

      if (!norm.isValid) {
        status = 'invalid';
        note = norm.error || 'Invalid phone format';
        invalidCount++;
      } else if (seenPhones.has(norm.phone)) {
        status = 'duplicate';
        note = 'Duplicate phone number in file';
        duplicateCount++;
      } else {
        seenPhones.add(norm.phone);
        validCount++;
      }

      rows.push({
        id: i,
        rowNumber: i,
        rawPhone,
        phone: norm.phone || rawPhone,
        name: name || '—',
        email: email || '—',
        tag: tag || '—',
        status,
        note
      });
    }

    setCsvReviewRows(rows);
    setCsvStats({
      total: rows.length,
      valid: validCount,
      duplicates: duplicateCount,
      invalid: invalidCount
    });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target.result;
      processCsvText(content, file.name);
    };
    reader.readAsText(file);
  };

  const handleLoadDemoCsv = () => {
    const demoData = `Phone,Name,Email,City,Tag
9565763089,Yuvraj Kushwaha,yuvi@example.com,Lucknow,VIP
8601467210,Rahul Sharma,rahul@example.com,Delhi,Customer
9876543210,Pooja Patel,pooja@example.com,Mumbai,FestiveLead
9876543210,Pooja Duplicate,pooja.dup@example.com,Mumbai,FestiveLead
9811223344,Amit Verma,amit@example.com,Bangalore,Retail
9988776655,Sneha Rao,sneha@example.com,Pune,NewLead
12345,Invalid Entry,invalid@example.com,Goa,Test`;
    processCsvText(demoData, 'festive_demo_audience.csv');
  };

  // Import and attach CSV contacts to campaign
  const handleApplyCsvContacts = async () => {
    if (!csvRawText || csvStats.valid === 0) {
      setError('Please upload a valid CSV file with at least one valid phone number.');
      return;
    }

    try {
      setIsImportingCsv(true);
      setError('');
      clearFieldError('csv');
      setCsvAppliedMessage(null);

      const validPhones = csvReviewRows.filter(r => r.status === 'valid').map(r => r.phone);

      const res = await api.post('/imports/execute', {
        csvText: csvRawText,
        fileName: csvFileName || 'campaign_audience.csv',
        columnMapping: {
          phone: csvColumnMapping.phone,
          name: csvColumnMapping.name || undefined,
          email: csvColumnMapping.email || undefined,
          tag: csvColumnMapping.tag || undefined,
          consent: 'consent'
        },
        consentSource: 'csv_campaign_audience_builder',
        defaultCountryCode: csvDefaultCountryCode || '91'
      });

      if (res.data?.success) {
        const importData = res.data.data;
        let importedIds = Array.isArray(importData?.contactIds) ? importData.contactIds : [];

        // If contactIds is empty (e.g. background worker still processing), resolve directly via /contacts/resolve-by-phones
        if (importedIds.length === 0 && validPhones.length > 0) {
          try {
            const resolveRes = await api.post('/contacts/resolve-by-phones', { phones: validPhones });
            if (resolveRes.data?.contactIds && resolveRes.data.contactIds.length > 0) {
              importedIds = resolveRes.data.contactIds;
            }
          } catch (_) { }
        }

        // Set selected contacts to the imported ones
        if (importedIds.length > 0) {
          setSelectedContactIds(importedIds);
          clearFieldError('csv');
          setError('');
        }

        const totalApplied = importedIds.length || importData.successful || csvStats.valid;

        setCsvAppliedMessage({
          type: 'success',
          text: `Successfully verified and imported ${totalApplied} contact(s). They are now applied to this campaign broadcast! You can proceed to Next: Select Template.`
        });
        showToast('success', `Audience attached: ${totalApplied} contacts ready!`);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to import and apply CSV audience.');
    } finally {
      setIsImportingCsv(false);
    }
  };

  const handleStep1Next = () => {
    let hasError = false;

    if (!campaignName.trim()) {
      setFieldError('campaignName', 'Campaign Name is required. Please fill in the Campaign Name.');
      showToast('warning', 'Please enter a Campaign Name before proceeding.');
      const nameInput = document.getElementById('campaignNameInput');
      if (nameInput) {
        nameInput.focus();
        nameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      hasError = true;
    } else {
      clearFieldError('campaignName');
    }

    if (selectedAccountIds.length === 0) {
      setFieldError('senderAccount', 'Sending WhatsApp Account is required. Please select a sender number.');
      if (!hasError) {
        showToast('warning', 'Please select at least one WhatsApp Sender Account to proceed.');
        const senderSec = document.getElementById('senderAccountsSection');
        if (senderSec) {
          senderSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      hasError = true;
    } else {
      clearFieldError('senderAccount');
    }

    if (hasError) return;

    setError('');
    setStep(2);
  };

  const handleAudiencePreview = async () => {
    try {
      setLoading(true);
      setError('');

      if (audienceMode === 'groups') {
        if (selectedGroupIds.length === 0) {
          setFieldError('groups', 'Please select at least one contact group to target.');
          showToast('warning', 'Please select at least one contact group to target.');
          setError('Please select at least one contact group to target.');
          const el = document.getElementById('audienceGroupsSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setLoading(false);
          return;
        }
        clearFieldError('groups');
      }

      if (audienceMode === 'tags') {
        if (!selectedTagIds || selectedTagIds.length === 0) {
          setFieldError('tags', 'Minimum 1 tag required. Please select at least one segment tag to target.');
          showToast('warning', 'Please select at least 1 tag to target. Sending to all contacts without tags is not permitted.');
          setError('Please select at least 1 tag to target your audience. Minimum 1 tag selection is required.');
          const el = document.getElementById('audienceTagsSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setLoading(false);
          return;
        }
        clearFieldError('tags');
      }

      if (audienceMode === 'specific') {
        if (selectedContactIds.length === 0) {
          setFieldError('contacts', 'Please select at least one contact to target.');
          showToast('warning', 'Please select at least one contact to target.');
          setError('Please select at least one contact (single or multiple) to target.');
          const el = document.getElementById('audienceSpecificSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setLoading(false);
          return;
        }
        clearFieldError('contacts');
      }

      let effectiveContactIds = selectedContactIds;

      if (audienceMode === 'csv') {
        // If selectedContactIds is empty but user uploaded valid CSV, auto-resolve matching contacts immediately!
        if (effectiveContactIds.length === 0 && csvReviewRows.length > 0 && csvStats.valid > 0) {
          const validPhones = csvReviewRows.filter(r => r.status === 'valid').map(r => r.phone);
          try {
            const resolveRes = await api.post('/contacts/resolve-by-phones', { phones: validPhones });
            if (resolveRes.data?.contactIds && resolveRes.data.contactIds.length > 0) {
              effectiveContactIds = resolveRes.data.contactIds;
              setSelectedContactIds(effectiveContactIds);
              clearFieldError('csv');
              setError('');
            }
          } catch (_) { }
        }

        if (effectiveContactIds.length === 0) {
          setFieldError('csv', 'Please confirm and apply CSV contacts to campaign before proceeding.');
          showToast('warning', 'Please confirm and apply CSV contacts to campaign before proceeding.');
          setError('Please click "Confirm & Apply CSV Contacts to Campaign" to verify and target your audience before proceeding.');
          const el = document.getElementById('audienceCsvSection');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setLoading(false);
          return;
        }
        clearFieldError('csv');
        setError('');
      }

      const payload = (audienceMode === 'specific' || audienceMode === 'csv')
        ? { contactIds: effectiveContactIds }
        : (audienceMode === 'groups')
          ? { groupIds: selectedGroupIds }
          : { tagIds: selectedTagIds };

      const res = await api.post('/campaigns/preview', payload);
      if (res.data?.success) {
        setAudienceEstimate(res.data.data);
        setStep(3);
      }
    } catch (err) {
      setError('Failed to estimate audience');
    } finally {
      setLoading(false);
    }
  };

  const handleRunPreflight = async () => {
    try {
      if (!templateId) {
        setFieldError('template', 'WhatsApp Approved Template is required. Please select a template below.');
        showToast('warning', 'Please select a WhatsApp Approved Template before proceeding.');
        const el = document.getElementById('templateSelectionSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      clearFieldError('template');

      if (headerMediaUploading) {
        showToast('warning', 'Please wait for header media upload to finish before proceeding.');
        return;
      }
      if (selectedTemplateHeaderFormat && !headerMediaUrl.trim()) {
        setFieldError('headerMedia', `Please upload or select a ${selectedTemplateHeaderFormat.toLowerCase()} from the server for this template header.`);
        showToast('warning', `Please upload or select a ${selectedTemplateHeaderFormat.toLowerCase()} for the template header.`);
        const el = document.getElementById('templateHeaderMediaSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      clearFieldError('headerMedia');

      setLoading(true);
      setError('');
      const payload = {
        whatsappAccountId: selectedAccountIds[0],
        templateId,
        ...((audienceMode === 'specific' || audienceMode === 'csv')
          ? { contactIds: selectedContactIds }
          : (audienceMode === 'groups')
            ? { groupIds: selectedGroupIds }
            : { tagIds: selectedTagIds })
      };
      const res = await api.post('/campaigns/preflight', payload);
      if (res.data?.success) {
        setPreflightData(res.data.data);
        setStep(4);
      }
    } catch (err) {
      setError('Preflight validation failed');
    } finally {
      setLoading(false);
    }
  };

  const scheduledPreviewText = useMemo(() => {
    if (scheduleMode !== 'scheduled' || !scheduleDate || !scheduleTime) return null;
    try {
      const target = new Date(`${scheduleDate}T${scheduleTime}`);
      if (isNaN(target.getTime())) return null;
      return `Will launch on ${target.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at ${target.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (_) {
      return null;
    }
  }, [scheduleMode, scheduleDate, scheduleTime]);

  const handleLaunchCampaign = async () => {
    try {
      setLoading(true);
      setError('');

      if (!campaignName.trim()) {
        showToast('warning', 'Please enter a Campaign Name.');
        setError('Campaign Name is required.');
        setLoading(false);
        return;
      }

      if (audienceMode === 'tags' && (!selectedTagIds || selectedTagIds.length === 0)) {
        showToast('warning', 'Please select at least 1 tag to target your audience.');
        setError('Please select at least 1 tag to target your audience. Minimum 1 tag selection is required.');
        setLoading(false);
        return;
      }

      let scheduledAt = null;
      if (scheduleMode === 'scheduled') {
        if (!scheduleDate || !scheduleTime) {
          setFieldError('schedule', 'Please select both a valid date and time to schedule the campaign.');
          showToast('warning', 'Please select both a valid date and time to schedule the campaign.');
          setError('Please select both a valid date and time to schedule the campaign.');
          setLoading(false);
          return;
        }
        const targetDate = new Date(`${scheduleDate}T${scheduleTime}`);
        if (isNaN(targetDate.getTime()) || targetDate.getTime() <= Date.now() + 60000) {
          setFieldError('schedule', 'Scheduled time must be at least 2 minutes in the future.');
          showToast('warning', 'Scheduled time must be at least 2 minutes in the future.');
          setError('Scheduled time must be at least 2 minutes in the future.');
          setLoading(false);
          return;
        }
        clearFieldError('schedule');
        scheduledAt = targetDate.toISOString();
      }

      // 1. Create campaign record with multi-sender account IDs, audience selection, and schedule
      const finalPurpose = purpose === 'Other'
        ? (customPurpose.trim() || 'Other')
        : (purpose || null);

      const payload = {
        name: campaignName,
        purpose: finalPurpose,
        whatsappAccountId: selectedAccountIds[0],
        whatsappAccountIds: selectedAccountIds,
        templateId,
        variableMappings,
        headerMediaUrl: headerMediaUrl.trim() || undefined,
        scheduledAt,
        ...((audienceMode === 'specific' || audienceMode === 'csv')
          ? { contactIds: selectedContactIds }
          : (audienceMode === 'groups')
            ? { groupIds: selectedGroupIds }
            : { tagIds: selectedTagIds })
      };

      const createRes = await api.post('/campaigns', payload);
      const createdCampaign = createRes.data?.data;
      const campaignHashId = createdCampaign?.hash_id || encodeHashId(createdCampaign?.id);

      if (scheduleMode === 'immediate') {
        // 2. Start campaign queue dispatch immediately
        await api.post(`/campaigns/${campaignHashId}/start`);
      }

      // 3. Navigate to campaign report page
      navigate(`/campaigns/${campaignHashId}`);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to process campaign broadcast');
    } finally {
      setLoading(false);
    }
  };

  const currentSelectedAccountId = selectedAccountIds[0];
  const currentSelectedAccount = accounts.find(a => a.id === currentSelectedAccountId);

  // Strictly filter approved templates for the currently selected WhatsApp account
  const accountTemplates = useMemo(() => {
    if (!currentSelectedAccountId) return [];
    return templates.filter(t =>
      t.whatsapp_account_id === currentSelectedAccountId ||
      t.whatsapp_account_id === Number(currentSelectedAccountId)
    );
  }, [templates, currentSelectedAccountId]);

  const selectedTemplateObj = useMemo(() => {
    return templates.find(t => t.id === Number(templateId)) || accountTemplates[0] || null;
  }, [templates, accountTemplates, templateId]);

  const selectedTemplateHeaderFormat = useMemo(() => {
    if (!selectedTemplateObj) return null;
    const comps = Array.isArray(selectedTemplateObj.components)
      ? selectedTemplateObj.components
      : (typeof selectedTemplateObj.components === 'string'
        ? JSON.parse(selectedTemplateObj.components || '[]')
        : []);
    const headerComp = comps.find(c => (c.type || '').toUpperCase() === 'HEADER');
    const fmt = (headerComp?.format || '').toUpperCase();
    return ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(fmt) ? fmt : null;
  }, [selectedTemplateObj]);

  const selectedAccounts = accounts.filter(a => selectedAccountIds.includes(a.id));

  // Filter contacts by opt-in status and live search query
  const filteredContacts = availableContacts.filter((c) => {
    if (optedInOnly && (!c.is_opted_in || c.status !== 'active')) return false;
    if (!contactSearch.trim()) return true;
    const q = contactSearch.toLowerCase();
    return (
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.phone && c.phone.includes(q)) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  // Filter CSV review rows by active tab and search query
  const filteredCsvReviewRows = csvReviewRows.filter((row) => {
    if (csvFilterTab === 'valid' && row.status !== 'valid') return false;
    if (csvFilterTab === 'duplicates' && row.status !== 'duplicate') return false;
    if (csvFilterTab === 'invalid' && row.status !== 'invalid') return false;
    if (csvSearchTerm.trim()) {
      const q = csvSearchTerm.toLowerCase();
      return (
        row.phone.toLowerCase().includes(q) ||
        row.rawPhone.toLowerCase().includes(q) ||
        (row.name && row.name.toLowerCase().includes(q)) ||
        (row.email && row.email.toLowerCase().includes(q)) ||
        (row.tag && row.tag.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div>
      {/* Floating Toast Notification */}
      {toastMsg && (
        <div
          className={`alert alert-${toastMsg.type || 'warning'} alert-dismissible fade show shadow-lg position-fixed top-0 end-0 m-3 z-3`}
          role="alert"
          style={{
            maxWidth: '430px',
            zIndex: 1100,
            borderLeft: `5px solid ${toastMsg.type === 'danger' ? '#ef4444' : toastMsg.type === 'success' ? '#10b981' : '#f59e0b'}`,
            boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
          }}
        >
          <div className="d-flex align-items-center gap-2">
            <i className={`bi ${toastMsg.type === 'danger' ? 'bi-x-circle-fill text-danger' : toastMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill text-warning'} fs-5`}></i>
            <div className="flex-grow-1">
              <strong className="d-block text-dark">
                {toastMsg.type === 'warning' ? 'Required Action' : toastMsg.type === 'danger' ? 'Error' : 'Notice'}
              </strong>
              <span className="small text-secondary">{toastMsg.text}</span>
            </div>
          </div>
          <button type="button" className="btn-close" onClick={() => setToastMsg(null)} aria-label="Close"></button>
        </div>
      )}

      <AiwavoHeader
        title="Campaigns"
        subtitle="Official WhatsApp broadcast wizard with multi-account rotation & compliance checks"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cc-page-container">
        {/* Top Hero Banner */}
        <div className="cc-hero-banner">
          <div className="cc-hero-left">
            <div className="cc-hero-icon">
              <i className="bi bi-megaphone-fill"></i>
            </div>
            <div>
              <h1 className="cc-hero-title">Create a New Campaign</h1>
              <p className="cc-hero-subtitle">
                Official WhatsApp broadcast wizard to reach your audience at scale.
              </p>
            </div>
          </div>
        </div>

        {/* 5-Step Stepper Progress Bar */}
        <div className="cc-stepper-wrap">
          <div className="cc-stepper-line">
            <div
              className="cc-stepper-line-progress"
              style={{
                width:
                  step === 1
                    ? '10%'
                    : step === 2
                      ? '30%'
                      : step === 3
                        ? '52%'
                        : step === 4
                          ? '74%'
                          : '100%'
              }}
            ></div>
          </div>

          <div className="cc-step-item">
            <div className={`cc-step-circle ${step >= 1 ? 'active' : ''} ${step > 1 ? 'completed' : ''}`}>
              {step > 1 ? '✓' : '1'}
            </div>
            <div className={`cc-step-label ${step === 1 ? 'active' : ''}`}>Campaign & Senders</div>
          </div>

          <div className="cc-step-item">
            <div className={`cc-step-circle ${step >= 2 ? 'active' : ''} ${step > 2 ? 'completed' : ''}`}>
              {step > 2 ? '✓' : '2'}
            </div>
            <div className={`cc-step-label ${step === 2 ? 'active' : ''}`}>Audience Filter</div>
          </div>

          <div className="cc-step-item">
            <div className={`cc-step-circle ${step >= 3 ? 'active' : ''} ${step > 3 ? 'completed' : ''}`}>
              {step > 3 ? '✓' : '3'}
            </div>
            <div className={`cc-step-label ${step === 3 ? 'active' : ''}`}>Template & Variables</div>
          </div>

          <div className="cc-step-item">
            <div className={`cc-step-circle ${step >= 4 ? 'active' : ''} ${step > 4 ? 'completed' : ''}`}>
              {step > 4 ? '✓' : '4'}
            </div>
            <div className={`cc-step-label ${step === 4 ? 'active' : ''}`}>Compliance Preflight</div>
          </div>

          <div className="cc-step-item">
            <div className={`cc-step-circle ${step === 5 ? 'active' : ''}`}>
              5
            </div>
            <div className={`cc-step-label ${step === 5 ? 'active' : ''}`}>Launch & Schedule</div>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger alert-dismissible fade show mb-4 rounded-3 shadow-sm" role="alert">
            <i className="bi bi-exclamation-triangle-fill me-2"></i>
            {error}
            <button type="button" className="btn-close" onClick={() => setError('')}></button>
          </div>
        )}

        {accountFeedback.text && (
          <div className={`alert alert-${accountFeedback.type} alert-dismissible fade show mb-4 rounded-3 shadow-sm`} role="alert">
            {accountFeedback.text}
            <button type="button" className="btn-close" onClick={() => setAccountFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* Step 1: Campaign Details & Sending Accounts */}
        {step === 1 && (
          <div className="cc-card">
            <div className="cc-card-header">
              <h2 className="cc-card-title">Step 1: Campaign Details & Sending Accounts</h2>
              {/* <button
                type="button"
                onClick={() => setShowAddAccountModal(true)}
                className="cc-btn-connect-account"
              >
                <i className="bi bi-plus-circle"></i>
                <span>Add / Connect WhatsApp Account Manually</span>
              </button> */}
            </div>

            <div className="row g-4 mb-4">
              <div className="col-12 col-md-6">
                {fieldErrors.campaignName && (
                  <div
                    className="alert alert-danger py-2 px-3 small mb-2 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                    style={{
                      borderLeft: '4px solid #ef4444',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.82rem'
                    }}
                  >
                    <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                    <span className="fw-semibold">{fieldErrors.campaignName}</span>
                  </div>
                )}
                <label className="cc-form-label">
                  Campaign Name <span className="text-danger">*</span>
                </label>
                <input
                  id="campaignNameInput"
                  type="text"
                  className={`cc-input ${fieldErrors.campaignName ? 'border-danger bg-danger-subtle' : ''}`}
                  placeholder="e.g. Diwali Mega Sale 2026 – VIP Early Access"
                  value={campaignName}
                  onChange={(e) => {
                    setCampaignName(e.target.value);
                    if (e.target.value.trim()) clearFieldError('campaignName');
                    if (error) setError('');
                  }}
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label className="cc-form-label">Campaign Purpose / Category (Optional)</label>
                <select
                  className="cc-select"
                  value={purpose}
                  onChange={(e) => {
                    setPurpose(e.target.value);
                    if (e.target.value !== 'Other') setCustomPurpose('');
                  }}
                >
                  <option value="">Please Select (Optional)</option>
                  <option value="Festive & Promotional Broadcast">Festive & Promotional Broadcast</option>
                  <option value="Product Launch & Announcement">Product Launch & Announcement</option>
                  <option value="Order Updates & Notifications">Order Updates & Notifications</option>
                  <option value="Customer Support & Follow-up">Customer Support & Follow-up</option>
                  <option value="VIP Club & Early Access">VIP Club & Early Access</option>
                  <option value="Other">Other</option>
                </select>
                {purpose === 'Other' && (
                  <input
                    type="text"
                    className="cc-input mt-2"
                    placeholder="Enter custom campaign purpose..."
                    value={customPurpose}
                    onChange={(e) => setCustomPurpose(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Senders Section (Single Sending Number) */}
            <div className="mb-4" id="senderAccountsSection">
              {fieldErrors.senderAccount && (
                <div
                  className="alert alert-danger py-2 px-3 small mb-2 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                  style={{
                    borderLeft: '4px solid #ef4444',
                    backgroundColor: '#fef2f2',
                    color: '#991b1b',
                    fontSize: '0.82rem'
                  }}
                >
                  <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                  <span className="fw-semibold">{fieldErrors.senderAccount}</span>
                </div>
              )}
              <div className="cc-senders-header">
                <label className="cc-form-label mb-0">
                  Select Sending WhatsApp Account <span className="text-danger">*</span>
                </label>
                <span className="cc-badge-senders-count">
                  {currentSelectedAccount ? `${currentSelectedAccount.display_name} (${currentSelectedAccount.phone_number})` : '1 Number Required'}
                </span>
              </div>
              <p className="cc-senders-desc">
                Select the connected WhatsApp number to send this campaign broadcast. Only approved templates belonging to this number will be available in Step 3.
              </p>

              {/* Account Cards Grid */}
              <div className="cc-senders-grid">
                {accounts.length === 0 ? (
                  <div className="text-center py-4 bg-light rounded-3 border col-span-2" style={{ gridColumn: '1 / -1' }}>
                    <i className="bi bi-whatsapp fs-3 text-muted mb-2"></i>
                    <p className="text-muted small mb-2">No WhatsApp accounts connected yet.</p>
                    <button
                      type="button"
                      onClick={() => setShowAddAccountModal(true)}
                      className="btn btn-sm btn-success"
                    >
                      Connect Your First WhatsApp Account
                    </button>
                  </div>
                ) : (
                  accounts.map((acc) => {
                    const isSelected = selectedAccountIds[0] === acc.id;

                    return (
                      <div
                        key={acc.id}
                        onClick={() => selectAccount(acc.id)}
                        className={`cc-sender-card ${isSelected ? 'selected' : ''}`}
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && selectAccount(acc.id)}
                        title={`Select ${acc.display_name}`}
                      >
                        <div className="cc-sender-radio">
                          {isSelected && <span className="cc-sender-radio-dot"></span>}
                        </div>

                        <div className="cc-sender-wa-icon">
                          <i className="bi bi-whatsapp"></i>
                        </div>

                        <div className="cc-sender-info">
                          <div className="cc-sender-name-row">
                            <h3 className="cc-sender-name">{acc.display_name}</h3>
                            <span className="cc-sender-green-badge">
                              {acc.quality_rating || 'GREEN'}
                            </span>
                          </div>
                          <div className="cc-sender-phone">
                            {acc.phone_number}
                          </div>
                          <div className="cc-sender-meta">
                            <span>WABA: {acc.waba_id}</span>
                            <span>•</span>
                            <span>Tier: {acc.messaging_limit_tier || 'TIER_250'}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="d-flex justify-content-end mt-4">
              <button
                type="button"
                onClick={handleStep1Next}
                className="cc-btn-next"
              >
                <span>Next: Target Audience</span>
                <i className="bi bi-arrow-right"></i>
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Audience Selection & Segment Filters */}
        {step === 2 && (
          <div className="bg-white border rounded-3 p-4 mb-4 shadow-sm" style={{ borderColor: '#e5e7eb', borderRadius: '14px' }}>
            {/* Step Header */}
            <div className="mb-3">
              <h5 className="fw-bold mb-1 text-dark" style={{ fontSize: '1.05rem', letterSpacing: '-0.01em' }}>
                Step 2: Audience Selection &amp; Segment Filters
              </h5>
              <div className="text-muted" style={{ fontSize: '0.85rem' }}>
                Choose whether to broadcast by segment tags, target all contacts, hand-pick specific contacts, or upload a CSV file.
              </div>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="d-flex flex-wrap gap-2 mb-4" role="tablist">
              <button
                type="button"
                className="d-inline-flex align-items-center gap-2 px-3 py-2 rounded-2 transition-all"
                style={
                  audienceMode === 'groups'
                    ? {
                      backgroundColor: '#0d764a',
                      borderColor: '#0d764a',
                      color: '#ffffff',
                      fontWeight: '600',
                      fontSize: '0.88rem',
                      border: '1px solid #0d764a'
                    }
                    : {
                      backgroundColor: '#ffffff',
                      borderColor: '#e5e7eb',
                      color: '#374151',
                      fontWeight: '500',
                      fontSize: '0.88rem',
                      border: '1px solid #e5e7eb'
                    }
                }
                onClick={() => setAudienceMode('groups')}
              >
                <i className="bi bi-people-fill"></i>
                <span>Target Contact Groups</span>
                {selectedGroupIds.length > 0 && audienceMode === 'groups' && (
                  <span className="badge rounded-pill bg-white text-success ms-1 px-2 py-0.5" style={{ fontSize: '0.75rem' }}>
                    {selectedGroupIds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="d-inline-flex align-items-center gap-2 px-3 py-2 rounded-2 transition-all"
                style={
                  audienceMode === 'tags'
                    ? {
                      backgroundColor: '#0d764a',
                      borderColor: '#0d764a',
                      color: '#ffffff',
                      fontWeight: '600',
                      fontSize: '0.88rem',
                      border: '1px solid #0d764a'
                    }
                    : {
                      backgroundColor: '#ffffff',
                      borderColor: '#e5e7eb',
                      color: '#374151',
                      fontWeight: '500',
                      fontSize: '0.88rem',
                      border: '1px solid #e5e7eb'
                    }
                }
                onClick={() => setAudienceMode('tags')}
              >
                <i className="bi bi-tag"></i>
                <span>Target by Tags</span>
                {selectedTagIds.length > 0 && audienceMode === 'tags' && (
                  <span className="badge rounded-pill bg-white text-success ms-1 px-2 py-0.5" style={{ fontSize: '0.75rem' }}>
                    {selectedTagIds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="d-inline-flex align-items-center gap-2 px-3 py-2 rounded-2 transition-all"
                style={
                  audienceMode === 'specific'
                    ? {
                      backgroundColor: '#0d764a',
                      borderColor: '#0d764a',
                      color: '#ffffff',
                      fontWeight: '600',
                      fontSize: '0.88rem',
                      border: '1px solid #0d764a'
                    }
                    : {
                      backgroundColor: '#ffffff',
                      borderColor: '#e5e7eb',
                      color: '#374151',
                      fontWeight: '500',
                      fontSize: '0.88rem',
                      border: '1px solid #e5e7eb'
                    }
                }
                onClick={() => setAudienceMode('specific')}
              >
                <i className="bi bi-person-check"></i>
                <span>Pick Specific Contacts</span>
                {selectedContactIds.length > 0 && audienceMode !== 'csv' && (
                  <span className="badge rounded-pill bg-white text-success ms-1 px-2 py-0.5" style={{ fontSize: '0.75rem' }}>
                    {selectedContactIds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="d-inline-flex align-items-center gap-2 px-3 py-2 rounded-2 transition-all"
                style={
                  audienceMode === 'csv'
                    ? {
                      backgroundColor: '#0d764a',
                      borderColor: '#0d764a',
                      color: '#ffffff',
                      fontWeight: '600',
                      fontSize: '0.88rem',
                      border: '1px solid #0d764a'
                    }
                    : {
                      backgroundColor: '#ffffff',
                      borderColor: '#e5e7eb',
                      color: '#374151',
                      fontWeight: '500',
                      fontSize: '0.88rem',
                      border: '1px solid #e5e7eb'
                    }
                }
                onClick={() => setAudienceMode('csv')}
              >
                <i className="bi bi-upload"></i>
                <span>Upload CSV Audience</span>
                {audienceMode === 'csv' && selectedContactIds.length > 0 ? (
                  <span className="badge rounded-pill bg-white text-success ms-1 px-2 py-0.5" style={{ fontSize: '0.75rem' }}>
                    {selectedContactIds.length}
                  </span>
                ) : csvStats.valid > 0 ? (
                  <span className="badge rounded-pill bg-white text-success ms-1 px-2 py-0.5" style={{ fontSize: '0.75rem' }}>
                    {csvStats.valid}
                  </span>
                ) : null}
              </button>
            </div>

            {/* AUDIENCE MODE: Contact Groups */}
            {audienceMode === 'groups' && (
              <div id="audienceGroupsSection">
                {fieldErrors.groups && (
                  <div
                    className="alert alert-danger py-2 px-3 small mb-3 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                    style={{
                      borderLeft: '4px solid #ef4444',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.82rem'
                    }}
                  >
                    <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                    <span className="fw-semibold">{fieldErrors.groups}</span>
                  </div>
                )}
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
                  <div>
                    <h6 className="fw-bold mb-1 text-dark" style={{ fontSize: '0.98rem' }}>
                      Select Contact Groups (Single or Multiple)
                    </h6>
                    <p className="text-muted small mb-0" style={{ fontSize: '0.84rem' }}>
                      Target customers saved in your custom contact groups. You can select multiple groups at once!
                    </p>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #d1d5db',
                        color: '#374151',
                        borderRadius: '8px',
                        padding: '6px 14px',
                        fontSize: '0.84rem',
                        fontWeight: '500'
                      }}
                      onClick={() => {
                        if (selectedGroupIds.length === groups.length) {
                          setSelectedGroupIds([]);
                        } else {
                          setSelectedGroupIds(groups.map(g => g.id));
                        }
                      }}
                    >
                      {selectedGroupIds.length === groups.length ? 'Deselect All' : 'Select All Groups'}
                    </button>
                    <Link
                      to="/contacts/groups"
                      target="_blank"
                      className="btn btn-sm d-inline-flex align-items-center gap-1"
                      style={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #0d764a',
                        color: '#0d764a',
                        borderRadius: '8px',
                        padding: '6px 14px',
                        fontSize: '0.84rem',
                        fontWeight: '500'
                      }}
                    >
                      <i className="bi bi-plus-lg"></i>
                      <span>Manage Groups</span>
                    </Link>
                  </div>
                </div>

                {loadingGroups ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-success" role="status"></div>
                    <div className="text-muted small mt-2">Loading contact groups...</div>
                  </div>
                ) : groups.length === 0 ? (
                  <div className="alert alert-light border p-4 text-center rounded-3">
                    <i className="bi bi-folder-x fs-2 text-warning d-block mb-2"></i>
                    <h6>No Contact Groups Found</h6>
                    <p className="text-muted small mb-3">
                      You haven't created any contact groups yet. You can create groups in the Contact Groups module or target by tags/specific contacts.
                    </p>
                    <Link to="/contacts/groups" className="btn btn-sm btn-success">
                      <i className="bi bi-plus-lg me-1"></i> Create Contact Group
                    </Link>
                  </div>
                ) : (
                  <div className="row g-3">
                    {groups.map(g => {
                      const isSelected = selectedGroupIds.includes(g.id);
                      return (
                        <div key={g.id} className="col-12 col-md-6 col-lg-6">
                          <div
                            onClick={() => {
                              setSelectedGroupIds(prev =>
                                prev.includes(g.id) ? prev.filter(x => x !== g.id) : [...prev, g.id]
                              );
                            }}
                            className="p-3 transition-all d-flex align-items-center justify-content-between"
                            style={{
                              backgroundColor: isSelected ? '#ecfdf5' : '#ffffff',
                              border: isSelected ? '1px solid #6ee7b7' : '1px solid #e5e7eb',
                              borderRadius: '12px',
                              cursor: 'pointer',
                              boxShadow: isSelected ? '0 1px 3px rgba(16, 185, 129, 0.1)' : 'none'
                            }}
                          >
                            <div className="d-flex align-items-center gap-3">
                              <input
                                type="checkbox"
                                className="form-check-input mt-0"
                                checked={isSelected}
                                onChange={() => { }}
                                style={{
                                  width: '18px',
                                  height: '18px',
                                  cursor: 'pointer',
                                  accentColor: '#059669'
                                }}
                              />
                              <i
                                className="bi bi-people-fill flex-shrink-0"
                                style={{ fontSize: '1.25rem', color: isSelected ? '#059669' : '#10b981' }}
                              ></i>
                              <div>
                                <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.95rem', maxWidth: '320px' }}>
                                  {g.name}
                                </div>
                                <div className="text-muted small text-truncate" style={{ fontSize: '0.82rem', maxWidth: '360px' }} title={g.description || ''}>
                                  {g.description || 'No description provided.'}
                                </div>
                              </div>
                            </div>
                            <span
                              className="badge rounded-pill flex-shrink-0"
                              style={{
                                backgroundColor: isSelected ? '#d1fae5' : '#f3f4f6',
                                color: isSelected ? '#065f46' : '#4b5563',
                                fontSize: '0.8rem',
                                fontWeight: '600',
                                padding: '5px 12px'
                              }}
                            >
                              {g.member_count || 0} Contacts
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Info banner styled exactly like screenshot */}
                <div
                  className="py-2 px-3 small mt-3 d-flex align-items-center gap-2"
                  style={{
                    backgroundColor: '#e0f2fe',
                    border: '1px solid #bae6fd',
                    borderRadius: '8px',
                    color: '#0369a1',
                    fontSize: '0.85rem'
                  }}
                >
                  <i className="bi bi-info-circle flex-shrink-0" style={{ fontSize: '0.95rem' }}></i>
                  <div>
                    Selected <strong>{selectedGroupIds.length} group(s)</strong>. When multiple groups are selected, duplicate contacts between groups are automatically deduplicated.
                  </div>
                </div>
              </div>
            )}

            {/* AUDIENCE MODE: Segment Tags */}
            {audienceMode === 'tags' && (
              <div id="audienceTagsSection">
                {fieldErrors.tags && (
                  <div
                    className="alert alert-danger py-2 px-3 small mb-3 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                    style={{
                      borderLeft: '4px solid #ef4444',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.82rem'
                    }}
                  >
                    <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                    <span className="fw-semibold">{fieldErrors.tags}</span>
                  </div>
                )}
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
                  <div>
                    <h6 className="fw-bold mb-1 text-dark" style={{ fontSize: '0.98rem' }}>
                      Select Segment Tags <span className="text-danger">* (Minimum 1 Tag Required)</span>
                    </h6>
                    <p className="text-muted small mb-0" style={{ fontSize: '0.84rem' }}>
                      Select at least one tag to target your audience. Only contacts associated with your selected tag(s) will receive this campaign.
                    </p>
                  </div>
                  {tags.length > 0 && (
                    <div className="d-flex align-items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #d1d5db',
                          color: '#374151',
                          borderRadius: '8px',
                          padding: '6px 14px',
                          fontSize: '0.84rem',
                          fontWeight: '500'
                        }}
                        onClick={() => {
                          if (selectedTagIds.length === tags.length) {
                            setSelectedTagIds([]);
                          } else {
                            setSelectedTagIds(tags.map(t => t.id));
                          }
                        }}
                      >
                        {selectedTagIds.length === tags.length ? 'Deselect All' : 'Select All Tags'}
                      </button>
                      <Link
                        to="/contacts"
                        target="_blank"
                        className="btn btn-sm d-inline-flex align-items-center gap-1"
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #0d764a',
                          color: '#0d764a',
                          borderRadius: '8px',
                          padding: '6px 14px',
                          fontSize: '0.84rem',
                          fontWeight: '500'
                        }}
                      >
                        <i className="bi bi-plus-lg"></i>
                        <span>Manage Tags</span>
                      </Link>
                    </div>
                  )}
                </div>

                <div className="mb-4">
                  <div className="row g-3">
                    {tags.length === 0 ? (
                      <div className="col-12">
                        <div className="alert alert-light border p-3 rounded-3 w-100">
                          <i className="bi bi-exclamation-triangle text-warning me-2"></i>
                          <span className="text-muted small">No segment tags created yet. Please create tags in Contacts or switch to <strong>Target Contact Groups</strong> or <strong>Pick Specific Contacts</strong> above.</span>
                        </div>
                      </div>
                    ) : (
                      tags.map(t => {
                        const isChecked = selectedTagIds.includes(t.id);
                        return (
                          <div key={t.id} className="col-12 col-md-4 col-lg-3">
                            <div
                              onClick={() => {
                                if (isChecked) {
                                  setSelectedTagIds(selectedTagIds.filter(id => id !== t.id));
                                } else {
                                  setSelectedTagIds([...selectedTagIds, t.id]);
                                }
                                if (error) setError('');
                              }}
                              className="p-3 transition-all d-flex align-items-center justify-content-between"
                              style={{
                                backgroundColor: isChecked ? '#ecfdf5' : '#ffffff',
                                border: isChecked ? '1px solid #6ee7b7' : '1px solid #e5e7eb',
                                borderRadius: '12px',
                                cursor: 'pointer',
                                boxShadow: isChecked ? '0 1px 3px rgba(16, 185, 129, 0.1)' : 'none'
                              }}
                            >
                              <div className="d-flex align-items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="form-check-input mt-0"
                                  checked={isChecked}
                                  onChange={() => { }}
                                  style={{
                                    width: '18px',
                                    height: '18px',
                                    cursor: 'pointer',
                                    accentColor: '#059669'
                                  }}
                                />
                                <i className="bi bi-tag-fill" style={{ color: isChecked ? '#059669' : '#9ca3af' }}></i>
                                <span className="fw-semibold text-dark text-truncate" style={{ fontSize: '0.9rem', maxWidth: '140px' }}>
                                  {t.name}
                                </span>
                              </div>
                              {isChecked && (
                                <span className="badge rounded-pill" style={{ backgroundColor: '#d1fae5', color: '#065f46', fontSize: '0.72rem' }}>
                                  Active
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {selectedTagIds.length === 0 ? (
                    <div className="alert alert-warning py-2 px-3 small mt-3 d-flex align-items-center gap-2 rounded-2">
                      <i className="bi bi-exclamation-triangle-fill text-warning flex-shrink-0"></i>
                      <div>
                        <strong>Minimum 1 Tag Selection Required:</strong> Please select at least one tag above to target your audience. Sending to all contacts without tags is not permitted.
                      </div>
                    </div>
                  ) : (
                    <div
                      className="py-2 px-3 small mt-3 d-flex align-items-center gap-2"
                      style={{
                        backgroundColor: '#e0f2fe',
                        border: '1px solid #bae6fd',
                        borderRadius: '8px',
                        color: '#0369a1',
                        fontSize: '0.85rem'
                      }}
                    >
                      <i className="bi bi-info-circle flex-shrink-0" style={{ fontSize: '0.95rem' }}></i>
                      <div>
                        Selected <strong>{selectedTagIds.length} tag(s)</strong>. Contacts matching any of the selected tags will be included and automatically deduplicated.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {audienceMode === 'specific' && (
              <div id="audienceSpecificSection">
                {fieldErrors.contacts && (
                  <div
                    className="alert alert-danger py-2 px-3 small mb-3 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                    style={{
                      borderLeft: '4px solid #ef4444',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.82rem'
                    }}
                  >
                    <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                    <span className="fw-semibold">{fieldErrors.contacts}</span>
                  </div>
                )}
                <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
                  <div>
                    <h6 className="fw-bold mb-1">Select Single or Multiple Specific Contacts</h6>
                    <p className="text-muted small mb-0">
                      Check the boxes next to the contacts you wish to include in this broadcast. Click any row to toggle.
                    </p>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span className={`badge ${selectedContactIds.length > 0 ? 'bg-success' : 'bg-secondary'} fs-6 px-3 py-2`}>
                      <i className="bi bi-check2-circle me-1"></i>
                      {selectedContactIds.length} {selectedContactIds.length === 1 ? 'Contact Selected' : 'Contacts Selected'}
                    </span>
                    {selectedContactIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedContactIds([])}
                        className="btn btn-sm btn-outline-danger"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter and Search Bar */}
                <div className="row g-2 mb-3 align-items-center">
                  <div className="col-12 col-md-6">
                    <div className="input-group input-group-sm">
                      <span className="input-group-text bg-white">
                        <i className="bi bi-search text-muted"></i>
                      </span>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search contact by name, phone (+91...) or email..."
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                      />
                      {contactSearch && (
                        <button
                          className="btn btn-outline-secondary"
                          type="button"
                          onClick={() => setContactSearch('')}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="col-12 col-md-6 d-flex align-items-center justify-content-md-end gap-2 flex-wrap">
                    <div className="form-check form-switch small mb-0 me-2">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="optedInOnlySwitch"
                        checked={optedInOnly}
                        onChange={(e) => setOptedInOnly(e.target.checked)}
                      />
                      <label className="form-check-label text-muted" htmlFor="optedInOnlySwitch">
                        Opted-in Only
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectAllContacts(filteredContacts)}
                      disabled={filteredContacts.length === 0}
                      className="btn btn-sm btn-outline-success"
                    >
                      Select All Shown ({filteredContacts.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeselectAllContacts(filteredContacts)}
                      disabled={selectedContactIds.length === 0}
                      className="btn btn-sm btn-outline-secondary"
                    >
                      Deselect Shown
                    </button>
                  </div>
                </div>

                {/* Contacts Table List */}
                {loadingContacts ? (
                  <div className="text-center py-4 text-muted">
                    <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                    Loading workspace contacts...
                  </div>
                ) : filteredContacts.length === 0 ? (
                  <div className="text-center py-5 bg-light rounded-3 border">
                    <i className="bi bi-person-x fs-1 text-muted mb-2"></i>
                    <h6 className="fw-bold text-dark">No contacts match your filter</h6>
                    <p className="text-muted small mb-2">
                      {contactSearch
                        ? `No contact found matching "${contactSearch}".`
                        : 'No contacts available in this workspace yet.'}
                    </p>
                    {contactSearch && (
                      <button
                        type="button"
                        onClick={() => setContactSearch('')}
                        className="btn btn-sm btn-outline-secondary"
                      >
                        Reset Search
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="table-responsive border rounded-3" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                    <table className="table table-hover align-middle mb-0">
                      <thead className="table-light sticky-top" style={{ zIndex: 1 }}>
                        <tr>
                          <th style={{ width: '40px' }} className="text-center">
                            <input
                              type="checkbox"
                              className="form-check-input"
                              checked={
                                filteredContacts.length > 0 &&
                                filteredContacts.every(c => selectedContactIds.includes(Number(c.id)))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  handleSelectAllContacts(filteredContacts);
                                } else {
                                  handleDeselectAllContacts(filteredContacts);
                                }
                              }}
                              title="Toggle select all shown"
                            />
                          </th>
                          <th>Contact Name & Email</th>
                          <th>Phone Number</th>
                          <th>Marketing Consent</th>
                          <th>Tags</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredContacts.map((c) => {
                          const isSelected = selectedContactIds.includes(Number(c.id));
                          const isEligible = Boolean(c.is_opted_in && c.status === 'active');
                          return (
                            <tr
                              key={c.id}
                              onClick={() => toggleContactSelection(c.id)}
                              style={{ cursor: 'pointer' }}
                              className={isSelected ? 'table-success bg-opacity-25' : ''}
                            >
                              <td className="text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  className="form-check-input"
                                  checked={isSelected}
                                  onChange={() => toggleContactSelection(c.id)}
                                />
                              </td>
                              <td>
                                <div className="d-flex align-items-center gap-2">
                                  <div
                                    className="rounded-circle bg-success-subtle text-success d-flex align-items-center justify-content-center fw-bold"
                                    style={{ width: '32px', height: '32px', fontSize: '0.8rem' }}
                                  >
                                    {(c.name || 'C').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="fw-bold text-dark">{c.name || 'Unnamed Contact'}</div>
                                    {c.email && <div className="text-muted small">{c.email}</div>}
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="font-monospace fw-semibold text-dark">
                                  <i className="bi bi-whatsapp text-success me-1"></i>
                                  {c.phone}
                                </div>
                              </td>
                              <td>
                                {isEligible ? (
                                  <span className="badge bg-success-subtle text-success border border-success-subtle">
                                    <i className="bi bi-check-circle-fill me-1"></i>
                                    Opted In
                                  </span>
                                ) : (
                                  <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
                                    <i className="bi bi-x-circle-fill me-1"></i>
                                    Unsubscribed / Inactive
                                  </span>
                                )}
                              </td>
                              <td>
                                {c.tags && c.tags.length > 0 ? (
                                  <div className="d-flex flex-wrap gap-1">
                                    {c.tags.map((t) => (
                                      <span key={t.id || t.name} className="badge bg-light text-dark border">
                                        {t.name}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-muted small">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="alert alert-info py-2 small d-flex align-items-center gap-2 mt-3 mb-0">
                  <i className="bi bi-info-circle-fill fs-5 text-info"></i>
                  <div>
                    <strong>Targeting Mode:</strong> {selectedContactIds.length > 0 ? (
                      <span>You have hand-picked <strong>{selectedContactIds.length}</strong> contact(s). Only these specific numbers will receive this WhatsApp broadcast.</span>
                    ) : (
                      <span>Please check one or more contact checkboxes to create a targeted list, or click <strong>"Target by Tags / All"</strong> or <strong>"Upload CSV Audience"</strong> above.</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* AUDIENCE MODE 3: UPLOAD CSV AUDIENCE */}
            {audienceMode === 'csv' && (
              <div id="audienceCsvSection">
                {fieldErrors.csv && (
                  <div
                    className="alert alert-danger py-2 px-3 small mb-3 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                    style={{
                      borderLeft: '4px solid #ef4444',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.82rem'
                    }}
                  >
                    <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                    <span className="fw-semibold">{fieldErrors.csv}</span>
                  </div>
                )}
                {/* Header Action Bar with Download Template & Load Sample */}
                <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
                  <div>
                    <h6 className="fw-bold mb-1 d-flex align-items-center gap-2">
                      <i className="bi bi-file-earmark-spreadsheet-fill text-success"></i>
                      Upload Audience CSV with Live Phone Validation & Review
                    </h6>
                    <p className="text-muted small mb-0">
                      Upload your customer list in CSV format. Numbers without a country code will automatically be formatted to E.164 (+{csvDefaultCountryCode}...).
                    </p>
                  </div>
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      id="downloadCsvTemplateBtn"
                      onClick={handleDownloadCsvTemplate}
                      className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1 fw-semibold shadow-sm"
                      title="Download clean CSV format with sample headers"
                    >
                      <i className="bi bi-cloud-arrow-down-fill"></i>
                      Download CSV Template
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemoCsv}
                      className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                      title="Quickly test with demo audience numbers"
                    >
                      <i className="bi bi-magic"></i>
                      Load Sample Demo Data
                    </button>
                  </div>
                </div>

                {/* Country Code Selection for CSV Numbers without Prefix */}
                <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 p-3 mb-3 rounded-3 border bg-light">
                  <div>
                    <div className="fw-semibold small text-dark d-flex align-items-center gap-1">
                      <i className="bi bi-globe2 text-success"></i>
                      Default Country Code (for numbers without prefix)
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Applied automatically when CSV numbers don&apos;t include a country code (e.g., 9876543210 &rarr; +{csvDefaultCountryCode}9876543210).
                    </div>
                  </div>
                  <select
                    className="form-select form-select-sm fw-semibold"
                    style={{ maxWidth: '220px' }}
                    value={csvDefaultCountryCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setCsvDefaultCountryCode(nextCode);
                      if (csvRawText) {
                        processCsvText(csvRawText, csvFileName || 'contacts.csv', nextCode);
                      }
                    }}
                    aria-label="Default Country Code"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Upload Zone */}
                <div className="p-4 mb-4 border border-2 border-dashed rounded-3 bg-light text-center">
                  <div className="d-flex flex-column align-items-center justify-content-center">
                    <div className="rounded-circle bg-success-subtle text-success p-3 mb-2">
                      <i className="bi bi-filetype-csv fs-1"></i>
                    </div>
                    <h6 className="fw-bold mb-1">
                      {csvFileName ? `File Selected: ${csvFileName}` : 'Choose or Drag & Drop your Audience CSV file'}
                    </h6>
                    <p className="text-muted small mb-3">
                      Columns expected: <code>Phone</code>, <code>Name</code>, <code>Email</code>, <code>City / Tag</code> (Supported: .csv, .txt)
                    </p>
                    <div className="d-flex align-items-center gap-2">
                      <label className="btn btn-sm btn-success px-4 py-2 cursor-pointer shadow-sm fw-semibold">
                        <i className="bi bi-folder2-open me-2"></i>
                        {csvFileName ? 'Change CSV File' : 'Browse CSV File'}
                        <input
                          type="file"
                          accept=".csv, text/csv, text/plain"
                          className="d-none"
                          onChange={handleFileUpload}
                        />
                      </label>
                      {csvFileName && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => {
                            setCsvRawText('');
                            setCsvFileName('');
                            setCsvReviewRows([]);
                            setCsvStats({ total: 0, valid: 0, duplicates: 0, invalid: 0 });
                            setCsvAppliedMessage(null);
                          }}
                        >
                          <i className="bi bi-trash me-1"></i> Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Applied / Success Feedback Notification */}
                {csvAppliedMessage && (
                  <div className={`alert alert-${csvAppliedMessage.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-4 shadow-sm`} role="alert">
                    <i className="bi bi-check-circle-fill fs-5 text-success"></i>
                    <div className="flex-grow-1">
                      <strong>Audience Attached:</strong> {csvAppliedMessage.text}
                    </div>
                    <button type="button" className="btn-close" onClick={() => setCsvAppliedMessage(null)}></button>
                  </div>
                )}

                {/* Review Section (shown when rows are parsed) */}
                {csvReviewRows.length > 0 ? (
                  <div>
                    {/* Validation Metrics Summary Cards */}
                    <div className="row g-2 mb-3 text-center">
                      <div className="col-6 col-md-3">
                        <div
                          className={`p-3 border rounded-3 bg-white h-100 ${csvFilterTab === 'all' ? 'border-primary ring-2 shadow-sm' : ''}`}
                          onClick={() => setCsvFilterTab('all')}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="text-muted small fw-semibold">Total Rows</div>
                          <div className="fs-4 fw-bold text-dark">{csvStats.total}</div>
                          <span className="badge bg-light text-dark border small">All records</span>
                        </div>
                      </div>
                      <div className="col-6 col-md-3">
                        <div
                          className={`p-3 border rounded-3 bg-success-subtle border-success-subtle h-100 ${csvFilterTab === 'valid' ? 'border-success shadow-sm' : ''}`}
                          onClick={() => setCsvFilterTab('valid')}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="text-success small fw-semibold">Valid & Ready</div>
                          <div className="fs-4 fw-bold text-success">{csvStats.valid}</div>
                          <span className="badge bg-success small">Targetable</span>
                        </div>
                      </div>
                      <div className="col-6 col-md-3">
                        <div
                          className={`p-3 border rounded-3 bg-warning-subtle border-warning-subtle h-100 ${csvFilterTab === 'duplicates' ? 'border-warning shadow-sm' : ''}`}
                          onClick={() => setCsvFilterTab('duplicates')}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="text-warning-emphasis small fw-semibold">Duplicates in File</div>
                          <div className="fs-4 fw-bold text-warning-emphasis">{csvStats.duplicates}</div>
                          <span className="badge bg-warning text-dark small">Skipped</span>
                        </div>
                      </div>
                      <div className="col-6 col-md-3">
                        <div
                          className={`p-3 border rounded-3 bg-danger-subtle border-danger-subtle h-100 ${csvFilterTab === 'invalid' ? 'border-danger shadow-sm' : ''}`}
                          onClick={() => setCsvFilterTab('invalid')}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="text-danger small fw-semibold">Invalid / Ineligible</div>
                          <div className="fs-4 fw-bold text-danger">{csvStats.invalid}</div>
                          <span className="badge bg-danger small">Needs Fix</span>
                        </div>
                      </div>
                    </div>

                    {/* Filter Tabs and Search Bar inside Review */}
                    <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2 mb-3">
                      <div className="btn-group btn-group-sm" role="group">
                        <button
                          type="button"
                          className={`btn ${csvFilterTab === 'all' ? 'btn-dark' : 'btn-outline-secondary'}`}
                          onClick={() => setCsvFilterTab('all')}
                        >
                          All ({csvStats.total})
                        </button>
                        <button
                          type="button"
                          className={`btn ${csvFilterTab === 'valid' ? 'btn-success' : 'btn-outline-success'}`}
                          onClick={() => setCsvFilterTab('valid')}
                        >
                          Valid Only ({csvStats.valid})
                        </button>
                        <button
                          type="button"
                          className={`btn ${csvFilterTab === 'duplicates' ? 'btn-warning text-dark' : 'btn-outline-warning'}`}
                          onClick={() => setCsvFilterTab('duplicates')}
                        >
                          Duplicates ({csvStats.duplicates})
                        </button>
                        <button
                          type="button"
                          className={`btn ${csvFilterTab === 'invalid' ? 'btn-danger' : 'btn-outline-danger'}`}
                          onClick={() => setCsvFilterTab('invalid')}
                        >
                          Invalid ({csvStats.invalid})
                        </button>
                      </div>

                      <div className="input-group input-group-sm" style={{ maxWidth: '320px' }}>
                        <span className="input-group-text bg-white">
                          <i className="bi bi-search text-muted"></i>
                        </span>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Search in CSV rows..."
                          value={csvSearchTerm}
                          onChange={(e) => setCsvSearchTerm(e.target.value)}
                        />
                        {csvSearchTerm && (
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => setCsvSearchTerm('')}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Review Table */}
                    <div className="table-responsive border rounded-3 mb-3" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                      <table className="table table-hover align-middle mb-0 cf-table">
                        <thead className="table-light sticky-top">
                          <tr>
                            <th style={{ width: '40px' }} className="text-center">#</th>
                            <th>Phone Number (Normalized E.164)</th>
                            <th>Contact Name</th>
                            <th>Email</th>
                            <th>Tag / City</th>
                            <th>Status</th>
                            <th>Audit Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCsvReviewRows.length === 0 ? (
                            <tr>
                              <td colSpan="7" className="text-center py-4 text-muted">
                                No records match the active filter "{csvFilterTab}".
                              </td>
                            </tr>
                          ) : (
                            filteredCsvReviewRows.map((r) => (
                              <tr
                                key={r.id}
                                className={
                                  r.status === 'valid'
                                    ? ''
                                    : r.status === 'duplicate'
                                      ? 'table-warning bg-opacity-10'
                                      : 'table-danger bg-opacity-10'
                                }
                              >
                                <td className="text-center text-muted small">{r.rowNumber}</td>
                                <td>
                                  <div className="font-monospace fw-semibold">
                                    <i className={`bi ${r.status === 'valid' ? 'bi-whatsapp text-success' : 'bi-telephone text-muted'} me-1`}></i>
                                    {r.phone}
                                  </div>
                                  {r.rawPhone !== r.phone && (
                                    <div className="text-muted small" style={{ fontSize: '0.75rem' }}>
                                      Raw: {r.rawPhone}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div className="fw-bold text-dark">{r.name}</div>
                                </td>
                                <td className="text-muted small">{r.email}</td>
                                <td>
                                  {r.tag !== '—' ? (
                                    <span className="badge bg-light text-dark border">{r.tag}</span>
                                  ) : (
                                    <span className="text-muted small">—</span>
                                  )}
                                </td>
                                <td>
                                  {r.status === 'valid' && (
                                    <span className="badge bg-success-subtle text-success border border-success-subtle">
                                      <i className="bi bi-check-circle-fill me-1"></i>
                                      Valid & Ready
                                    </span>
                                  )}
                                  {r.status === 'duplicate' && (
                                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">
                                      <i className="bi bi-exclamation-triangle-fill me-1"></i>
                                      Duplicate
                                    </span>
                                  )}
                                  {r.status === 'invalid' && (
                                    <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
                                      <i className="bi bi-x-circle-fill me-1"></i>
                                      Invalid
                                    </span>
                                  )}
                                </td>
                                <td className="text-muted small">{r.note}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Bottom Action Bar for CSV */}
                    <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between p-3 bg-light border rounded-3 gap-3">
                      <div>
                        <div className="fw-semibold text-dark">
                          Ready to target {csvStats.valid} valid recipient(s)
                        </div>
                        <div className="text-muted small">
                          Clicking below will save and verify consent for these contacts and immediately link them to this campaign broadcast.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyCsvContacts}
                        disabled={isImportingCsv || csvStats.valid === 0}
                        className="btn btn-success fw-bold d-inline-flex align-items-center gap-2 px-4 shadow-sm"
                      >
                        {isImportingCsv ? (
                          <>
                            <div className="spinner-border spinner-border-sm" role="status"></div>
                            <span>Applying Audience ({csvStats.valid})...</span>
                          </>
                        ) : (
                          <>
                            <i className="bi bi-check2-all fs-5"></i>
                            <span>Confirm & Apply CSV Contacts ({csvStats.valid})</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="alert alert-secondary py-3 text-center mb-0">
                    <i className="bi bi-cloud-arrow-up fs-3 text-muted d-block mb-1"></i>
                    <span className="text-muted small">
                      Please upload a CSV file above or click <strong>"Load Sample Demo Data"</strong> to preview your contacts.
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="d-flex justify-content-between align-items-center mt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn d-inline-flex align-items-center gap-1"
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #d1d5db',
                  color: '#374151',
                  borderRadius: '8px',
                  padding: '8px 20px',
                  fontWeight: '500',
                  fontSize: '0.88rem'
                }}
              >
                <i className="bi bi-arrow-left"></i>
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={handleAudiencePreview}
                disabled={loading}
                className="btn d-inline-flex align-items-center gap-2"
                style={{
                  backgroundColor: '#16a34a',
                  border: 'none',
                  color: '#ffffff',
                  borderRadius: '8px',
                  padding: '8px 22px',
                  fontWeight: '600',
                  fontSize: '0.88rem',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                }}
              >
                {loading ? (
                  <>
                    <div className="spinner-border spinner-border-sm" role="status"></div>
                    <span>Estimating Audience...</span>
                  </>
                ) : (
                  <>
                    <span>Next: Select Template</span>
                    <i className="bi bi-arrow-right"></i>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Template & Variable Mapping */}
        {step === 3 && (
          <div className="cf-card mb-4">
            <div className="cf-card-header">
              <h5 className="mb-0">Step 3: Select Approved Template & Map Variables</h5>
              <span className="badge bg-success-subtle text-success">
                Audience: {audienceEstimate?.estimatedCount || 0} Opted-In Recipients {audienceMode === 'specific' ? '(Direct Selection)' : ''}
              </span>
            </div>
            <div className="cf-card-body">
              <div className="row g-4">
                <div className="col-12 col-md-6" id="templateSelectionSection">
                  {fieldErrors.template && (
                    <div
                      className="alert alert-danger py-2 px-3 small mb-2 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                      style={{
                        borderLeft: '4px solid #ef4444',
                        backgroundColor: '#fef2f2',
                        color: '#991b1b',
                        fontSize: '0.82rem'
                      }}
                    >
                      <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                      <span className="fw-semibold">{fieldErrors.template}</span>
                    </div>
                  )}
                  <label className="form-label fw-bold">
                    Choose WhatsApp Approved Template <span className="text-danger">*</span>
                  </label>
                  {currentSelectedAccount && (
                    <div className="small text-muted mb-2 d-flex align-items-center gap-1">
                      <i className="bi bi-whatsapp text-success"></i>
                      <span>Templates for <strong>{currentSelectedAccount.display_name}</strong> ({currentSelectedAccount.phone_number}):</span>
                    </div>
                  )}
                  <select
                    className="form-select mb-3"
                    value={templateId}
                    onChange={(e) => {
                      const newId = e.target.value;
                      setTemplateId(newId);
                      if (newId) clearFieldError('template');
                      const chosen = templates.find(t => String(t.id) === String(newId));
                      applyTemplateMappings(chosen);
                    }}
                    required
                    disabled={accountTemplates.length === 0}
                  >
                    {accountTemplates.length === 0 ? (
                      <option value="">No approved templates found for this number</option>
                    ) : (
                      accountTemplates.map(tpl => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.language}) - {tpl.category}
                        </option>
                      ))
                    )}
                  </select>

                  {accountTemplates.length === 0 && (
                    <div className="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-3 rounded-3">
                      <i className="bi bi-exclamation-triangle-fill fs-5 text-warning flex-shrink-0"></i>
                      <div>
                        No approved WhatsApp templates found for <strong>{currentSelectedAccount?.display_name || 'this number'}</strong>.
                        Please sync templates in <Link to="/templates" className="alert-link">Message Templates</Link> or go back to Step 1 and choose another sending number.
                      </div>
                    </div>
                  )}

                  {selectedTemplateHeaderFormat && (
                    <div id="templateHeaderMediaSection" className="mt-3 mb-3">
                      {fieldErrors.headerMedia && (
                        <div
                          className="alert alert-danger py-2 px-3 small mb-2 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                          style={{
                            borderLeft: '4px solid #ef4444',
                            backgroundColor: '#fef2f2',
                            color: '#991b1b',
                            fontSize: '0.82rem'
                          }}
                        >
                          <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                          <span className="fw-semibold">{fieldErrors.headerMedia}</span>
                        </div>
                      )}
                      <TemplateMediaSelector
                        format={selectedTemplateHeaderFormat}
                        value={headerMediaUrl}
                        onChange={(url) => {
                          setHeaderMediaUrl(url);
                          if (url) clearFieldError('headerMedia');
                        }}
                        onUploadingChange={setHeaderMediaUploading}
                      />
                    </div>
                  )}

                  {(() => {
                    const tplComps = Array.isArray(selectedTemplateObj?.components)
                      ? selectedTemplateObj.components
                      : (typeof selectedTemplateObj?.components === 'string' ? JSON.parse(selectedTemplateObj?.components || '[]') : []);
                    const bodyComp = tplComps.find(c => c.type === 'BODY' || c.type === 'body');
                    const bodyText = bodyComp?.text || '';
                    const placeholders = Array.from(new Set(bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [])).sort();

                    if (placeholders.length === 0) {
                      const isHelloWorld = selectedTemplateObj?.name === 'hello_world';
                      const hasIndianSender = selectedAccounts.some(acc => acc.phone_number?.includes('+91') || acc.display_name?.includes('Indian'));

                      return (
                        <div className={`alert ${isHelloWorld && hasIndianSender ? 'alert-warning' : 'alert-info'} py-3 small d-flex align-items-start gap-2 mt-3 mb-0`}>
                          <i className={`bi ${isHelloWorld && hasIndianSender ? 'bi-exclamation-triangle-fill text-warning' : 'bi-check-circle-fill text-info'} fs-5 mt-1`}></i>
                          <div>
                            <strong>{isHelloWorld && hasIndianSender ? 'Meta Cloud API Policy Notice (#131058):' : 'Official Approved Fixed Template:'}</strong>
                            <p className="mb-1 mt-1 text-muted">
                              {isHelloWorld && hasIndianSender ? (
                                <>
                                  Meta strictly enforces that <code>hello_world</code> can <strong>ONLY</strong> be sent from Public Test Numbers (<code>+1 555-199-9056</code>). To broadcast from your Indian number (<code>+91 86014 67210</code>), select a custom approved template like <code>welcome_msg</code>.
                                </>
                              ) : (
                                <>
                                  Template <code>{selectedTemplateObj?.name}</code> does not require custom parameter mapping. It is pre-approved by Meta and ready to send directly.
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div>
                        <h6 className="fw-bold mt-4 mb-2">Map Template Placeholders ({placeholders.length} Required)</h6>
                        {placeholders.map((ph, idx) => {
                          const varKey = `var_${idx + 1}`;
                          const cleanKey = ph.replace(/[{}]/g, '');
                          return (
                            <div key={ph} className="mb-3">
                              <label className="form-label small fw-semibold">
                                Variable {ph} {idx === 0 ? '(e.g. Customer Name)' : `(Parameter: ${cleanKey})`}
                              </label>
                              <input
                                type="text"
                                className="form-control"
                                placeholder={idx === 0 ? 'contact.name' : `Value for ${cleanKey}`}
                                value={variableMappings[cleanKey] || variableMappings[varKey] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setVariableMappings({
                                    ...variableMappings,
                                    [varKey]: val,
                                    [cleanKey]: val
                                  });
                                }}
                              />
                              {idx === 0 && <div className="form-text small">Use "contact.name" for recipient personalization.</div>}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Mobile Preview */}
                <div className="col-12 col-md-6 text-center">
                  <div className="small fw-bold text-muted mb-2 text-uppercase">Sample Recipient Preview</div>
                  <div className="wa-preview-screen">
                    <div className="wa-bubble text-start">
                      {(() => {
                        const tplComps = Array.isArray(selectedTemplateObj?.components)
                          ? selectedTemplateObj.components
                          : (typeof selectedTemplateObj?.components === 'string' ? JSON.parse(selectedTemplateObj?.components || '[]') : []);
                        const headerComp = tplComps.find(c => c.type === 'HEADER' || c.type === 'header');
                        const bodyComp = tplComps.find(c => c.type === 'BODY' || c.type === 'body');
                        const footerComp = tplComps.find(c => c.type === 'FOOTER' || c.type === 'footer');
                        const btnComp = tplComps.find(c => c.type === 'BUTTONS' || c.type === 'buttons');

                        let previewBody = bodyComp?.text || 'Hello from WhatsApp';
                        const phMatches = Array.from(new Set(previewBody.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []));
                        phMatches.forEach((ph, idx) => {
                          const varKey = `var_${idx + 1}`;
                          const cleanKey = ph.replace(/[{}]/g, '');
                          const mappedVal = variableMappings[cleanKey] || variableMappings[varKey];
                          const displayVal = (mappedVal === 'contact.name' || (!mappedVal && idx === 0)) ? 'Ananya Gupta' : (mappedVal || `[${cleanKey}]`);
                          previewBody = previewBody.split(ph).join(displayVal);
                        });

                        const resolvedPreviewMedia = headerMediaUrl
                          ? (headerMediaUrl.startsWith('/uploads/') ? `/api${headerMediaUrl}` : headerMediaUrl)
                          : '';

                        return (
                          <>
                            {selectedTemplateHeaderFormat === 'IMAGE' && (
                              resolvedPreviewMedia ? (
                                <img
                                  src={resolvedPreviewMedia}
                                  alt="Template Header"
                                  className="img-fluid rounded-2 mb-2"
                                  style={{ maxHeight: '160px', width: '100%', objectFit: 'cover' }}
                                />
                              ) : (
                                <div className="bg-light border rounded-2 p-3 text-center text-muted small mb-2">
                                  <i className="bi bi-image fs-4 d-block mb-1"></i>
                                  Image Header (Select or upload image)
                                </div>
                              )
                            )}
                            {selectedTemplateHeaderFormat === 'VIDEO' && (
                              resolvedPreviewMedia ? (
                                <video
                                  src={resolvedPreviewMedia}
                                  controls
                                  className="rounded-2 mb-2"
                                  style={{ maxHeight: '160px', width: '100%', background: '#000' }}
                                />
                              ) : (
                                <div className="bg-light border rounded-2 p-3 text-center text-muted small mb-2">
                                  <i className="bi bi-play-circle fs-4 d-block mb-1"></i>
                                  Video Header (Select or upload video)
                                </div>
                              )
                            )}
                            {selectedTemplateHeaderFormat === 'DOCUMENT' && (
                              <div className="bg-light border rounded-2 p-2 d-flex align-items-center gap-2 small mb-2">
                                <i className="bi bi-file-earmark-pdf-fill text-danger fs-4"></i>
                                <span className="text-truncate">
                                  {resolvedPreviewMedia
                                    ? decodeURIComponent(resolvedPreviewMedia.split('/').pop().split('?')[0])
                                    : 'Document Header (PDF)'}
                                </span>
                              </div>
                            )}
                            {headerComp?.text && <div className="wa-header">{headerComp.text}</div>}
                            <div className="wa-body" style={{ whiteSpace: 'pre-wrap' }}>
                              {previewBody}
                            </div>
                            {footerComp?.text && <div className="wa-footer">{footerComp.text}</div>}
                            {btnComp?.buttons?.[0]?.text && <div className="wa-button">{btnComp.buttons[0].text}</div>}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="d-flex justify-content-between mt-4">
                <button type="button" onClick={() => setStep(2)} className="btn btn-outline-secondary">
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleRunPreflight}
                  disabled={loading || headerMediaUploading || !templateId || accountTemplates.length === 0}
                  className="btn btn-cf-primary d-flex align-items-center gap-2"
                >
                  {loading ? 'Running Checks...' : (
                    <>
                      <span>Next</span>
                      <i className="bi bi-arrow-right"></i>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Compliance Preflight Checks */}
        {step === 4 && preflightData && (() => {
          const tplStatus = String(preflightData.template?.status || selectedTemplateObj?.status || 'APPROVED').toUpperCase();
          const rawTplCat = String(preflightData.template?.category || selectedTemplateObj?.category || 'MARKETING').toUpperCase();
          const formattedTplCat = rawTplCat.charAt(0) + rawTplCat.slice(1).toLowerCase();
          const dailyLimit = preflightData.dailyLimit;
          const sentLast24h = Number(preflightData.sentLast24h || 0);
          const leftToday = preflightData.leftToday;
          const hasQuotaWarning = dailyLimit !== null && preflightData.audienceCount > Number(leftToday || 0);

          return (
            <div className="cf-card mb-4">
              <div className="cf-card-header bg-light">
                <h5 className="mb-0">Step 4: Meta Compliance & Preflight Verification</h5>
              </div>
              <div className="cf-card-body">
                <div className="row g-3 mb-3">
                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-light h-100">
                      <div className="small text-muted">Audience Eligible</div>
                      <div className="fs-3 fw-bold text-success">{preflightData.audienceCount}</div>
                      <div className="small text-muted">Verified opted-in contacts</div>
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-light h-100">
                      <div className="small text-muted">Selected Senders</div>
                      <div className="fs-3 fw-bold text-dark">{selectedAccountIds.length}</div>
                      <div className="small text-muted">WhatsApp numbers connected</div>
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-light h-100">
                      <div className="small text-muted">Template Verification</div>
                      <div className={`fs-3 fw-bold ${tplStatus === 'APPROVED' ? 'text-success' : 'text-danger'}`}>
                        {tplStatus}
                      </div>
                      <div className="small text-muted">Meta {formattedTplCat} Category</div>
                    </div>
                  </div>
                </div>

                {/* Daily Sending Quota & 24h Usage Row */}
                <div className="row g-3 mb-4">
                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-white h-100">
                      <div className="small text-muted">Daily limit</div>
                      <div className="fs-3 fw-bold text-dark">
                        {dailyLimit === null ? 'Unlimited' : Number(dailyLimit).toLocaleString()}
                      </div>
                      <div className="small text-muted">
                        Tier: {preflightData.messagingTier || selectedAccounts[0]?.messaging_limit_tier || 'TIER_250'}
                      </div>
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-white h-100">
                      <div className="small text-muted">Sent in the last 24h</div>
                      <div className="fs-3 fw-bold text-primary">{sentLast24h.toLocaleString()}</div>
                      <div className="small text-muted">Messages dispatched in rolling 24h</div>
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <div className="p-3 border rounded-3 bg-white h-100">
                      <div className="small text-muted">Left today</div>
                      <div className={`fs-3 fw-bold ${leftToday === null || Number(leftToday) > 0 ? 'text-success' : 'text-danger'}`}>
                        {leftToday === null ? 'Unlimited' : Number(leftToday).toLocaleString()}
                      </div>
                      <div className={`small ${hasQuotaWarning ? 'text-warning fw-semibold' : 'text-muted'}`}>
                        {hasQuotaWarning
                          ? `Exceeds remaining quota (${leftToday} left)`
                          : 'Remaining daily sending capacity'}
                      </div>
                    </div>
                  </div>
                </div>

                {preflightData.issues.length > 0 ? (
                  <div className="alert alert-warning mb-4">
                    <h6 className="fw-bold mb-2">Issues detected that must be resolved:</h6>
                    <ul className="mb-0">
                      {preflightData.issues.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="alert alert-success d-flex align-items-center gap-2 mb-4">
                    <i className="bi bi-check-circle-fill fs-4"></i>
                    <div>
                      <strong>All Preflight Checks Passed!</strong> This broadcast complies with WhatsApp Business Cloud API policies.
                    </div>
                  </div>
                )}

                <div className="d-flex justify-content-between">
                  <button type="button" onClick={() => setStep(3)} className="btn btn-outline-secondary">
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!preflightData.canProceed}
                    onClick={() => setStep(5)}
                    className="btn btn-cf-primary d-flex align-items-center gap-2"
                  >
                    <span>Proceed to Launch</span>
                    <i className="bi bi-arrow-right"></i>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Step 5: Launch / Schedule */}
        {step === 5 && (
          <div className="cf-card mb-4">
            <div className="cf-card-header bg-success-subtle d-flex align-items-center justify-content-between">
              <h5 className="mb-0 text-success">
                <i className="bi bi-rocket-takeoff-fill me-2"></i>
                Step 5: Review & Schedule Broadcast
              </h5>
              <span className="badge bg-success-subtle text-success border border-success-subtle">
                Final Step
              </span>
            </div>
            <div className="cf-card-body">
              {/* Summary Confirmation */}
              <div className="p-4 border rounded-3 bg-light mb-4">
                <h5 className="fw-bold text-dark mb-3">Broadcast Summary Confirmation</h5>
                <div className="row g-2 small">
                  <div className="col-sm-4 text-muted">Campaign Name:</div>
                  <div className="col-sm-8 fw-bold">{campaignName}</div>

                  <div className="col-sm-4 text-muted">Estimated Recipients:</div>
                  <div className="col-sm-8 text-success fw-bold">
                    {preflightData?.audienceCount} Eligible Contacts
                    {audienceMode === 'specific' && ` (${selectedContactIds.length} Hand-Picked)`}
                  </div>

                  <div className="col-sm-4 text-muted">Sending Numbers:</div>
                  <div className="col-sm-8">
                    {selectedAccounts.map(a => (
                      <span key={a.id} className="badge bg-dark me-1">
                        {a.display_name} ({a.phone_number})
                      </span>
                    ))}
                    {selectedAccountIds.length > 1 && (
                      <span className="badge bg-info text-dark ms-1">
                        Round-Robin Rotation
                      </span>
                    )}
                  </div>

                  <div className="col-sm-4 text-muted">Template:</div>
                  <div className="col-sm-8">{selectedTemplateObj?.name}</div>

                  <div className="col-sm-4 text-muted">Background Dispatch:</div>
                  <div className="col-sm-8 text-dark">Automated Scheduler + BullMQ Worker (Rate-limited with jitter)</div>
                </div>
              </div>

              {/* Dispatch Timing Options */}
              <div className="card border rounded-3 mb-4 shadow-xs" style={{ background: '#f8fafc', borderColor: '#e2e8f0' }}>
                <div className="card-body p-4">
                  <h6 className="fw-bold text-dark mb-3 d-flex align-items-center gap-2">
                    <i className="bi bi-clock-history text-primary"></i>
                    When should this campaign be dispatched?
                  </h6>

                  <div className="row g-3 mb-3">
                    {/* Send Immediately Option */}
                    <div className="col-12 col-md-6">
                      <div
                        onClick={() => setScheduleMode('immediate')}
                        className={`p-3 rounded-3 border h-100 ${scheduleMode === 'immediate'
                          ? 'border-success bg-white shadow-sm'
                          : 'border-light-subtle bg-white text-muted'
                          }`}
                        style={{ cursor: 'pointer', transition: 'all 0.2s ease', borderWidth: scheduleMode === 'immediate' ? '2px' : '1px' }}
                      >
                        <div className="d-flex align-items-center gap-3">
                          <div
                            className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${scheduleMode === 'immediate' ? 'bg-success text-white' : 'bg-light text-secondary border'
                              }`}
                            style={{ width: '42px', height: '42px' }}
                          >
                            <i className="bi bi-send-fill fs-5"></i>
                          </div>
                          <div className="flex-grow-1">
                            <div className="fw-bold text-dark">Send Immediately</div>
                            <div className="small text-muted">Start broadcast right now as soon as you confirm</div>
                          </div>
                          <input
                            type="radio"
                            name="dispatch_mode"
                            checked={scheduleMode === 'immediate'}
                            onChange={() => setScheduleMode('immediate')}
                            className="form-check-input ms-2"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Schedule for Later Option */}
                    <div className="col-12 col-md-6">
                      <div
                        onClick={() => setScheduleMode('scheduled')}
                        className={`p-3 rounded-3 border h-100 ${scheduleMode === 'scheduled'
                          ? 'border-primary bg-white shadow-sm'
                          : 'border-light-subtle bg-white text-muted'
                          }`}
                        style={{ cursor: 'pointer', transition: 'all 0.2s ease', borderWidth: scheduleMode === 'scheduled' ? '2px' : '1px' }}
                      >
                        <div className="d-flex align-items-center gap-3">
                          <div
                            className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${scheduleMode === 'scheduled' ? 'bg-primary text-white' : 'bg-light text-secondary border'
                              }`}
                            style={{ width: '42px', height: '42px' }}
                          >
                            <i className="bi bi-calendar-event-fill fs-5"></i>
                          </div>
                          <div className="flex-grow-1">
                            <div className="fw-bold text-dark">Schedule for Later</div>
                            <div className="small text-muted">Automate broadcast for a specific date and time</div>
                          </div>
                          <input
                            type="radio"
                            name="dispatch_mode"
                            checked={scheduleMode === 'scheduled'}
                            onChange={() => setScheduleMode('scheduled')}
                            className="form-check-input ms-2"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Date & Time Picker when Schedule is chosen */}
                  {scheduleMode === 'scheduled' && (
                    <div className="p-3 bg-white border rounded-3 mt-3 shadow-xs">
                      {fieldErrors.schedule && (
                        <div
                          className="alert alert-danger py-2 px-3 small mb-3 d-flex align-items-center gap-2 rounded-2 shadow-xs"
                          style={{
                            borderLeft: '4px solid #ef4444',
                            backgroundColor: '#fef2f2',
                            color: '#991b1b',
                            fontSize: '0.82rem'
                          }}
                        >
                          <i className="bi bi-exclamation-octagon-fill text-danger flex-shrink-0"></i>
                          <span className="fw-semibold">{fieldErrors.schedule}</span>
                        </div>
                      )}
                      <div className="row g-3">
                        <div className="col-12 col-sm-6">
                          <label className="form-label small fw-semibold text-dark">
                            <i className="bi bi-calendar3 me-1 text-primary"></i> Broadcast Date <span className="text-danger">*</span>
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            min={getTodayString()}
                            value={scheduleDate}
                            onChange={(e) => {
                              setScheduleDate(e.target.value);
                              clearFieldError('schedule');
                            }}
                            required
                          />
                        </div>

                        <div className="col-12 col-sm-6">
                          <label className="form-label small fw-semibold text-dark">
                            <i className="bi bi-clock me-1 text-primary"></i> Broadcast Time <span className="text-danger">*</span>
                          </label>
                          <input
                            type="time"
                            className="form-control"
                            value={scheduleTime}
                            onChange={(e) => {
                              setScheduleTime(e.target.value);
                              clearFieldError('schedule');
                            }}
                            required
                          />
                        </div>
                      </div>

                      <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mt-3 pt-2 border-top">
                        <div className="small text-muted d-flex align-items-center gap-1">
                          <i className="bi bi-globe2 text-secondary"></i>
                          <span>Timezone: <strong>{Intl.DateTimeFormat().resolvedOptions().timeZone}</strong> (Local System Time)</span>
                        </div>
                        {scheduledPreviewText && (
                          <div className="badge bg-primary-subtle text-primary border border-primary-subtle p-2 px-3 fw-medium">
                            <i className="bi bi-calendar-check me-1"></i>
                            {scheduledPreviewText}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="d-flex justify-content-between">
                <button type="button" onClick={() => setStep(4)} className="btn btn-outline-secondary">
                  <i className="bi bi-arrow-left me-1"></i> Back
                </button>

                {scheduleMode === 'scheduled' ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleLaunchCampaign}
                    className="btn btn-primary btn-lg d-flex align-items-center gap-2 px-4 shadow"
                  >
                    {loading ? (
                      <>
                        <div className="spinner-border spinner-border-sm" role="status"></div>
                        <span>Scheduling...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-calendar-check-fill"></i>
                        <span>Schedule Campaign Broadcast</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleLaunchCampaign}
                    className="btn btn-success btn-lg d-flex align-items-center gap-2 px-4 shadow"
                  >
                    {loading ? (
                      <>
                        <div className="spinner-border spinner-border-sm" role="status"></div>
                        <span>Dispatching...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-send-fill"></i>
                        <span>Launch WhatsApp Broadcast Now</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Manual WhatsApp Account Connection Modal */}
        {showAddAccountModal && (
          <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header border-bottom">
                  <h5 className="modal-title fw-bold">
                    <i className="bi bi-whatsapp text-success me-2"></i>
                    Add WhatsApp Sending Account
                  </h5>
                  <button type="button" className="btn-close" onClick={() => setShowAddAccountModal(false)}></button>
                </div>
                <form onSubmit={handleAddManualAccount}>
                  <div className="modal-body p-4">
                    <div className="mb-3">
                      <label className="form-label small fw-semibold">Display / Brand Name <span className="text-danger">*</span></label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Acme Support Line 2"
                        value={manualAccount.displayName}
                        onChange={(e) => setManualAccount({ ...manualAccount, displayName: e.target.value })}
                        required
                      />
                    </div>

                    <div className="mb-3">
                      <label className="form-label small fw-semibold">Sender Phone Number <span className="text-danger">*</span></label>
                      <CountryPhoneInput
                        includePlus
                        value={manualAccount.phoneNumber}
                        onChange={(val) => setManualAccount({ ...manualAccount, phoneNumber: val })}
                        placeholder="9811223344"
                        required
                      />
                    </div>

                    <div className="mb-3">
                      <label className="form-label small fw-semibold">Meta Phone Number ID <span className="text-danger">*</span></label>
                      <input
                        type="text"
                        className="form-control font-monospace"
                        placeholder="e.g. 1092837465993"
                        value={manualAccount.phoneNumberId}
                        onChange={(e) => setManualAccount({ ...manualAccount, phoneNumberId: e.target.value })}
                        required
                      />
                    </div>

                    <div className="mb-3">
                      <label className="form-label small fw-semibold">Meta WABA ID <span className="text-danger">*</span></label>
                      <input
                        type="text"
                        className="form-control font-monospace"
                        placeholder="e.g. 992837465001"
                        value={manualAccount.wabaId}
                        onChange={(e) => setManualAccount({ ...manualAccount, wabaId: e.target.value })}
                        required
                      />
                    </div>

                    <div className="mb-2">
                      <label className="form-label small fw-semibold">System User Access Token</label>
                      <input
                        type="password"
                        className="form-control font-monospace"
                        placeholder="Permanent Meta Graph API Token (Optional in dev)"
                        value={manualAccount.accessToken}
                        onChange={(e) => setManualAccount({ ...manualAccount, accessToken: e.target.value })}
                      />
                      <div className="form-text small">Leave empty in development to use test mock adapter.</div>
                    </div>
                  </div>

                  <div className="modal-footer border-top bg-light">
                    <button type="button" className="btn btn-secondary" onClick={() => setShowAddAccountModal(false)}>
                      Cancel
                    </button>
                    <button type="submit" disabled={addingAccount} className="btn btn-cf-primary">
                      {addingAccount ? 'Connecting...' : 'Connect & Add to Campaign'}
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
