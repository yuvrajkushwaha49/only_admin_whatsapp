import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import TemplateMediaSelector from '../components/TemplateMediaSelector';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function CampaignBuilder() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editCampaignId = searchParams.get('edit') || '';
  const isEditMode = Boolean(editCampaignId);
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [loading, setLoading] = useState(false);
  const [preparingReview, setPreparingReview] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  // Core Form State
  const [campaignName, setCampaignName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [scheduledDateTime, setScheduledDateTime] = useState('');
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);

  // Template Media & Variable State
  const [headerMediaUrl, setHeaderMediaUrl] = useState('');
  const [headerMediaUploading, setHeaderMediaUploading] = useState(false);
  const [variableMappings, setVariableMappings] = useState({});

  // Dropdown Open/Close State
  const [templateDropdownOpen, setTemplateDropdownOpen] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false);
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);

  const templateDropdownRef = useRef(null);
  const groupDropdownRef = useRef(null);
  const tagDropdownRef = useRef(null);
  const scheduleInputRef = useRef(null);

  // Loaded Resources
  const [accounts, setAccounts] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [groups, setGroups] = useState([]);
  const [tags, setTags] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loadingPrereqs, setLoadingPrereqs] = useState(true);

  // Review Modal State
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewExpanded, setReviewExpanded] = useState(false);
  const [preflightData, setPreflightData] = useState(null);
  const [reviewAudienceCount, setReviewAudienceCount] = useState(0);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (templateDropdownRef.current && !templateDropdownRef.current.contains(e.target)) {
        setTemplateDropdownOpen(false);
      }
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target)) {
        setGroupDropdownOpen(false);
      }
      if (tagDropdownRef.current && !tagDropdownRef.current.contains(e.target)) {
        setTagDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    loadPrerequisites();
  }, []);

  const loadPrerequisites = async () => {
    try {
      setLoadingPrereqs(true);
      const [accRes, tagRes, tplRes, contactRes, groupRes, editRes] = await Promise.all([
        api.get('/whatsapp/accounts'),
        api.get('/contacts/tags'),
        api.get('/whatsapp/templates?status=APPROVED&limit=100'),
        api.get('/contacts?limit=500'),
        api.get('/contact-groups'),
        editCampaignId ? api.get(`/campaigns/${editCampaignId}`) : Promise.resolve(null)
      ]);

      if (accRes.data?.success && accRes.data.data?.length > 0) {
        setAccounts(accRes.data.data);
        setSelectedAccountIds([accRes.data.data[0].id]);
      }
      if (tagRes.data?.success) setTags(tagRes.data.data || []);
      if (groupRes.data?.success) setGroups(groupRes.data.data || []);
      if (tplRes.data?.success) setTemplates(tplRes.data.data || []);
      if (contactRes.data?.contacts) setContacts(contactRes.data.contacts || []);

      if (editRes?.data?.success && editRes.data.data?.campaign) {
        const camp = editRes.data.data.campaign;
        setCampaignName(camp.name || '');
        if (camp.template_id) setTemplateId(String(camp.template_id));
        if (camp.whatsapp_account_id) setSelectedAccountIds([camp.whatsapp_account_id]);
        let mappings = camp.variable_mappings || {};
        if (typeof mappings === 'string') {
          try { mappings = JSON.parse(mappings); } catch { mappings = {}; }
        }
        if (mappings.header_media_url) setHeaderMediaUrl(mappings.header_media_url);
        if (mappings.audience_selection) {
          if (Array.isArray(mappings.audience_selection.groupIds)) setSelectedGroupIds(mappings.audience_selection.groupIds);
          if (Array.isArray(mappings.audience_selection.tagIds)) setSelectedTagIds(mappings.audience_selection.tagIds);
        }
        const cleanedVars = {};
        Object.entries(mappings).forEach(([k, v]) => {
          if (!['sender_account_ids', 'audience_selection', 'header_media_url'].includes(k)) {
            cleanedVars[k] = v;
          }
        });
        setVariableMappings(cleanedVars);
        if (camp.scheduled_at) {
          const dt = new Date(camp.scheduled_at);
          if (!isNaN(dt.getTime())) {
            const pad = (n) => String(n).padStart(2, '0');
            setScheduledDateTime(`${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`);
          }
        }
      }
    } catch (err) {
      console.error('Failed to load campaign builder prerequisites:', err);
      showToast('danger', 'Failed to load templates, groups, or tags.');
    } finally {
      setLoadingPrereqs(false);
    }
  };

  const selectedTemplateObj = useMemo(() => {
    if (!templateId) return null;
    return templates.find((t) => Number(t.id) === Number(templateId)) || null;
  }, [templates, templateId]);

  const parsedTemplateComponents = useMemo(() => {
    if (!selectedTemplateObj) return [];
    const raw = selectedTemplateObj.components;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }, [selectedTemplateObj]);

  const selectedTemplateHeaderComp = useMemo(
    () => parsedTemplateComponents.find((c) => (c.type || '').toUpperCase() === 'HEADER') || null,
    [parsedTemplateComponents]
  );

  const selectedTemplateHeaderFormat = useMemo(() => {
    const fmt = (selectedTemplateHeaderComp?.format || '').toUpperCase();
    return ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(fmt) ? fmt : null;
  }, [selectedTemplateHeaderComp]);

  const selectedTemplateBodyComp = useMemo(
    () => parsedTemplateComponents.find((c) => (c.type || '').toUpperCase() === 'BODY') || null,
    [parsedTemplateComponents]
  );

  const selectedTemplateFooterComp = useMemo(
    () => parsedTemplateComponents.find((c) => (c.type || '').toUpperCase() === 'FOOTER') || null,
    [parsedTemplateComponents]
  );

  const selectedTemplateButtons = useMemo(() => {
    const btnComp = parsedTemplateComponents.find((c) => (c.type || '').toUpperCase() === 'BUTTONS');
    return Array.isArray(btnComp?.buttons) ? btnComp.buttons : [];
  }, [parsedTemplateComponents]);

  const templatePlaceholders = useMemo(() => {
    const bodyText = selectedTemplateBodyComp?.text || '';
    const headerText =
      selectedTemplateHeaderComp?.format?.toUpperCase() === 'TEXT'
        ? selectedTemplateHeaderComp?.text || ''
        : '';
    const combined = `${headerText}\n${bodyText}`;
    return Array.from(new Set(combined.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []));
  }, [selectedTemplateBodyComp, selectedTemplateHeaderComp]);

  const activeAccount = useMemo(() => {
    if (selectedTemplateObj?.whatsapp_account_id) {
      const matched = accounts.find(
        (a) => Number(a.id) === Number(selectedTemplateObj.whatsapp_account_id)
      );
      if (matched) return matched;
    }
    return accounts.find((a) => Number(a.id) === Number(selectedAccountIds[0])) || accounts[0] || null;
  }, [accounts, selectedAccountIds, selectedTemplateObj]);

  const handleSelectTemplate = (tpl) => {
    setTemplateDropdownOpen(false);
    setTemplateSearch('');
    setHeaderMediaUrl('');

    if (!tpl) {
      setTemplateId('');
      setVariableMappings({});
      return;
    }

    setTemplateId(tpl.id);
    if (tpl.whatsapp_account_id) {
      setSelectedAccountIds([Number(tpl.whatsapp_account_id)]);
    }

    const comps = Array.isArray(tpl.components)
      ? tpl.components
      : typeof tpl.components === 'string'
        ? (() => {
            try {
              return JSON.parse(tpl.components || '[]');
            } catch {
              return [];
            }
          })()
        : [];
    const body = comps.find((c) => (c.type || '').toUpperCase() === 'BODY');
    const phs = Array.from(new Set(body?.text?.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []));
    const updated = {};
    phs.forEach((ph, idx) => {
      const clean = ph.replace(/[{}]/g, '');
      const isName = clean.toLowerCase() === 'name' || clean.toLowerCase() === 'customer_name' || idx === 0;
      updated[clean] = isName ? 'contact.name' : '';
      updated[`var_${idx + 1}`] = isName ? 'contact.name' : '';
    });
    setVariableMappings(updated);
  };

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q)
    );
  }, [templates, templateSearch]);

  // Narrow available tags to only tags carried by contacts in selected groups (when groups are chosen)
  const availableTagsForSelection = useMemo(() => {
    if (selectedGroupIds.length === 0) return tags;
    const selectedSet = new Set(selectedGroupIds.map(Number));
    const carriedTagKeys = new Set();
    contacts.forEach((c) => {
      const cGroups = Array.isArray(c.groupIds) ? c.groupIds.map(Number) : [];
      const inSelectedGroup = cGroups.some((gid) => selectedSet.has(gid));
      if (inSelectedGroup && Array.isArray(c.tags)) {
        c.tags.forEach((t) => {
          if (t?.id) carriedTagKeys.add(Number(t.id));
        });
      }
    });
    return tags.filter((t) => carriedTagKeys.has(Number(t.id)));
  }, [tags, contacts, selectedGroupIds]);

  const toggleGroup = (groupId) => {
    const numId = Number(groupId);
    setSelectedGroupIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    );
  };

  const toggleTag = (tagId) => {
    const numId = Number(tagId);
    setSelectedTagIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    );
  };

  // Build audience payload compatible with backend /campaigns/preview, /preflight & /campaigns
  const buildAudiencePayload = () => {
    if (selectedGroupIds.length > 0 && selectedTagIds.length > 0) {
      const gSet = new Set(selectedGroupIds.map(Number));
      const tSet = new Set(selectedTagIds.map(Number));
      const matchedContactIds = contacts
        .filter((c) => {
          const isActive = !c.status || c.status === 'active';
          const cGroups = Array.isArray(c.groupIds) ? c.groupIds.map(Number) : [];
          const cTags = Array.isArray(c.tags) ? c.tags.map((t) => Number(t.id)) : [];
          return isActive && cGroups.some((gid) => gSet.has(gid)) && cTags.some((tid) => tSet.has(tid));
        })
        .map((c) => Number(c.id));
      return { contactIds: matchedContactIds, isIntersectionZero: matchedContactIds.length === 0 };
    }
    if (selectedGroupIds.length > 0) {
      return { groupIds: selectedGroupIds };
    }
    if (selectedTagIds.length > 0) {
      return { tagIds: selectedTagIds };
    }
    return {};
  };

  const renderPreviewBodyText = useMemo(() => {
    let text = selectedTemplateBodyComp?.text || '';
    templatePlaceholders.forEach((ph, idx) => {
      const cleanKey = ph.replace(/[{}]/g, '');
      const varKey = `var_${idx + 1}`;
      const val = variableMappings[cleanKey] ?? variableMappings[varKey];
      const isAutoName =
        val === 'contact.name' ||
        ((!val || !val.trim()) &&
          (cleanKey.toLowerCase() === 'name' || cleanKey.toLowerCase() === 'customer_name' || idx === 0));
      const displayVal = isAutoName ? 'Priya' : val && val.trim() ? val : `{{${cleanKey}}}`;
      text = text.split(ph).join(displayVal);
    });
    return text;
  }, [selectedTemplateBodyComp, templatePlaceholders, variableMappings]);

  const previewTime = useMemo(() => {
    return new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }, []);

  const handleOpenReview = async () => {
    if (!campaignName.trim()) {
      showToast('warning', 'Please enter a Campaign Name.');
      return;
    }
    if (!templateId || !selectedTemplateObj) {
      showToast('warning', 'Please select an approved WhatsApp template.');
      return;
    }
    if (headerMediaUploading) {
      showToast('warning', 'Please wait for header media upload to finish.');
      return;
    }
    if (selectedTemplateHeaderFormat && !headerMediaUrl.trim()) {
      showToast(
        'warning',
        `Please select or upload a ${selectedTemplateHeaderFormat.toLowerCase()} for the template header.`
      );
      return;
    }
    if (scheduledDateTime) {
      const target = new Date(scheduledDateTime);
      if (isNaN(target.getTime()) || target.getTime() <= Date.now() + 60000) {
        showToast('warning', 'Scheduled time must be at least 2 minutes in the future.');
        return;
      }
    }

    const audiencePayload = buildAudiencePayload();
    if (audiencePayload.isIntersectionZero) {
      showToast('warning', 'No contacts match both the selected groups and tags.');
      return;
    }

    try {
      setPreparingReview(true);
      const accountIdToSend =
        selectedTemplateObj.whatsapp_account_id ||
        activeAccount?.id ||
        selectedAccountIds[0] ||
        1;

      const { isIntersectionZero, ...cleanAudience } = audiencePayload;
      const [preflightRes, previewRes] = await Promise.all([
        api.post('/campaigns/preflight', {
          whatsappAccountId: accountIdToSend,
          templateId,
          ...cleanAudience
        }),
        api.post('/campaigns/preview', cleanAudience)
      ]);

      const pf = preflightRes.data?.data || {};
      const estCount =
        previewRes.data?.data?.estimatedCount ?? pf.audienceCount ?? 0;

      setPreflightData(pf);
      setReviewAudienceCount(estCount);
      setShowReviewModal(true);
    } catch (err) {
      console.error('Failed to prepare campaign review:', err);
      showToast(
        'danger',
        err.response?.data?.message || 'Failed to validate campaign audience.'
      );
    } finally {
      setPreparingReview(false);
    }
  };

  const handleLaunchCampaign = async () => {
    const audiencePayload = buildAudiencePayload();
    if (audiencePayload.isIntersectionZero) {
      showToast('warning', 'No contacts match the selected filters.');
      return;
    }

    const { isIntersectionZero, ...cleanAudience } = audiencePayload;
    const isScheduled = Boolean(scheduledDateTime);
    const scheduledAt = isScheduled ? new Date(scheduledDateTime).toISOString() : null;
    const accountIdToSend =
      selectedTemplateObj?.whatsapp_account_id ||
      activeAccount?.id ||
      selectedAccountIds[0] ||
      1;

    try {
      setLoading(true);
      const requestBody = {
        name: campaignName.trim(),
        whatsappAccountId: accountIdToSend,
        whatsappAccountIds: [accountIdToSend],
        templateId,
        variableMappings,
        headerMediaUrl: headerMediaUrl.trim() || undefined,
        scheduledAt,
        ...cleanAudience
      };

      if (isEditMode) {
        await api.put(`/campaigns/${editCampaignId}`, requestBody);
      } else {
        await api.post('/campaigns', requestBody);
      }

      setShowReviewModal(false);
      navigate('/campaigns', {
        state: {
          toast: {
            type: 'success',
            text: isScheduled
              ? `Campaign "${campaignName.trim()}" scheduled!`
              : isEditMode
                ? `Draft campaign "${campaignName.trim()}" updated!`
                : `Campaign "${campaignName.trim()}" saved in Draft! Click Shoot to send.`
          }
        }
      });
    } catch (err) {
      console.error('Failed to create campaign:', err);
      showToast(
        'danger',
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          'Failed to create campaign.'
      );
    } finally {
      setLoading(false);
    }
  };

  const resolvedPreviewMedia = headerMediaUrl
    ? headerMediaUrl.startsWith('/uploads/')
      ? `/api${headerMediaUrl}`
      : headerMediaUrl
    : '';

  const buttonGroupName = useMemo(() => {
    const btnComp = parsedTemplateComponents.find((c) => (c.type || '').toUpperCase() === 'BUTTONS');
    return btnComp?.group_name || btnComp?.name || '';
  }, [parsedTemplateComponents]);

  const scheduleSummaryText = useMemo(() => {
    if (!scheduledDateTime) return 'Send immediately';
    const d = new Date(scheduledDateTime);
    if (isNaN(d.getTime())) return 'Send immediately';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }, [scheduledDateTime]);

  const selectedGroupObjects = useMemo(
    () => groups.filter((g) => selectedGroupIds.includes(Number(g.id))),
    [groups, selectedGroupIds]
  );

  const selectedTagObjects = useMemo(
    () => tags.filter((t) => selectedTagIds.includes(Number(t.id))),
    [tags, selectedTagIds]
  );

  return (
    <div>
      <AiwavoHeader
        title={isEditMode ? 'Edit Campaign' : 'New Campaign'}
        subtitle="Create and save your campaign as a draft, then shoot it from Campaigns"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cg2-viewport">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm position-fixed top-0 end-0 m-3`}
            role="alert"
            style={{ maxWidth: '420px', zIndex: 1090 }}
          >
            <div className="d-flex align-items-center gap-2">
              <i
                className={`bi ${
                  toastMsg.type === 'success'
                    ? 'bi-check-circle-fill'
                    : toastMsg.type === 'warning'
                    ? 'bi-exclamation-triangle-fill'
                    : 'bi-x-circle-fill'
                }`}
              />
              <span>{toastMsg.text}</span>
            </div>
            <button
              type="button"
              className="btn-close"
              aria-label="Close"
              onClick={() => setToastMsg(null)}
            />
          </div>
        )}

        {/* Top Card: New Campaign Form + WhatsApp Preview */}
        <div className="cnt-v2-card mb-3">
          <h1 className="cnt-v2-title mb-3">{isEditMode ? 'Edit Campaign' : 'New Campaign'}</h1>

          <div className="row g-4 align-items-start">
            {/* Left Side: Campaign Inputs */}
            <div className="col-12 col-lg-8">
              <div className="row g-3">
                {/* Campaign Name * */}
                <div className="col-12 col-md-6">
                  <label htmlFor="nc-campaign-name" className="imp-v2-field-label">
                    Campaign Name *
                  </label>
                  <input
                    id="nc-campaign-name"
                    type="text"
                    className="form-control"
                    placeholder=""
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    style={{
                      borderRadius: '8px',
                      border: '1px solid #d1d5db',
                      padding: '0.52rem 0.75rem',
                      fontSize: '0.9rem'
                    }}
                  />
                </div>

                {/* Template Picker with Clear (X) & Searchable Dropdown */}
                <div className="col-12 col-md-6" ref={templateDropdownRef}>
                  <label className="imp-v2-field-label">Template</label>
                  <div className="position-relative">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setTemplateDropdownOpen((o) => !o)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setTemplateDropdownOpen((o) => !o);
                        }
                      }}
                      className="form-control d-flex align-items-center justify-content-between gap-2"
                      style={{
                        borderRadius: '8px',
                        border: '1px solid #d1d5db',
                        padding: '0.52rem 0.75rem',
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        backgroundColor: '#ffffff'
                      }}
                    >
                      <span
                        className="text-truncate"
                        style={{ color: selectedTemplateObj ? '#111827' : '#64748b' }}
                      >
                        {selectedTemplateObj
                          ? `${selectedTemplateObj.name} (${selectedTemplateObj.language || 'en_US'})`
                          : loadingPrereqs
                          ? 'Loading templates...'
                          : 'Select an approved template'}
                      </span>

                      <span className="d-flex align-items-center gap-2 flex-shrink-0 text-muted">
                        {selectedTemplateObj && (
                          <button
                            type="button"
                            className="btn btn-link p-0 text-muted text-decoration-none lh-1"
                            aria-label="Clear template"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectTemplate(null);
                            }}
                          >
                            <i className="bi bi-x-lg" style={{ fontSize: '0.75rem' }}></i>
                          </button>
                        )}
                        <i className="bi bi-chevron-down" style={{ fontSize: '0.78rem' }}></i>
                      </span>
                    </div>

                    {templateDropdownOpen && (
                      <div
                        className="position-absolute start-0 end-0 mt-1 bg-white border rounded-3 shadow-sm p-2"
                        style={{ zIndex: 1050, maxHeight: '260px', overflowY: 'auto' }}
                      >
                        <input
                          type="text"
                          className="form-control form-control-sm mb-2"
                          placeholder="Search approved templates..."
                          value={templateSearch}
                          onChange={(e) => setTemplateSearch(e.target.value)}
                          autoFocus
                        />
                        {filteredTemplates.length === 0 ? (
                          <div className="small text-muted px-2 py-2 text-center">
                            No approved templates found.{' '}
                            <Link to="/templates" className="text-success">
                              Go to Templates
                            </Link>
                          </div>
                        ) : (
                          filteredTemplates.map((tpl) => {
                            const isSelected = Number(tpl.id) === Number(templateId);
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => handleSelectTemplate(tpl)}
                                className={`w-100 text-start btn btn-sm d-flex align-items-center justify-content-between px-2 py-2 rounded-2 ${
                                  isSelected ? 'bg-success bg-opacity-10 text-success fw-semibold' : 'btn-light bg-white border-0'
                                }`}
                              >
                                <span className="text-truncate">
                                  {tpl.name} ({tpl.language || 'en_US'})
                                </span>
                                {tpl.category && (
                                  <span
                                    className="badge ms-2"
                                    style={{
                                      backgroundColor: '#eff6ff',
                                      color: '#2563eb',
                                      fontSize: '0.68rem'
                                    }}
                                  >
                                    {tpl.category}
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Interactive Buttons Box (when selected template has buttons) */}
              {selectedTemplateObj && selectedTemplateButtons.length > 0 && (
                <div
                  className="mt-3 p-3 rounded-3"
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0'
                  }}
                >
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <div className="d-flex align-items-center gap-2 small fw-semibold text-dark">
                      <i className="bi bi-grid text-success"></i>
                      <span>Interactive buttons</span>
                    </div>
                    {buttonGroupName && (
                      <span className="small text-muted">{buttonGroupName}</span>
                    )}
                  </div>

                  <div className="d-flex flex-wrap gap-2 mb-2">
                    {selectedTemplateButtons.map((btn, idx) => (
                      <span
                        key={idx}
                        className="badge bg-white text-dark border px-2 py-1 fw-normal"
                        style={{ borderRadius: '6px', fontSize: '0.78rem' }}
                      >
                        {btn.text}
                      </span>
                    ))}
                  </div>

                  <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                    These come from the template and were approved with it, so they cannot be
                    changed for a single campaign.{' '}
                    <Link to="/templates" className="text-success text-decoration-none fw-medium">
                      View the template.
                    </Link>
                  </div>
                </div>
              )}

              {/* Header Media Selector (if selected template requires IMAGE / VIDEO / DOCUMENT) */}
              {selectedTemplateObj && selectedTemplateHeaderFormat && (
                <div
                  className="mt-3 p-3 rounded-3"
                  style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}
                >
                  <div className="small fw-semibold text-dark mb-2">
                    Header Media ({selectedTemplateHeaderFormat}) *
                  </div>
                  <TemplateMediaSelector
                    format={selectedTemplateHeaderFormat}
                    value={headerMediaUrl}
                    onChange={(url) => setHeaderMediaUrl(url)}
                    onUploadingChange={setHeaderMediaUploading}
                  />
                </div>
              )}

              {/* Parameter Values (only shown if selected template has {{placeholders}}) */}
              {selectedTemplateObj && templatePlaceholders.length > 0 && (
                <div
                  className="mt-3 p-3 rounded-3"
                  style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}
                >
                  <div className="small fw-semibold text-dark mb-2">
                    Parameter Values
                  </div>
                  <div className="row g-2">
                    {templatePlaceholders.map((ph, idx) => {
                      const varKey = `var_${idx + 1}`;
                      const cleanKey = ph.replace(/[{}]/g, '');
                      const currentVal = variableMappings[cleanKey] ?? variableMappings[varKey] ?? '';
                      return (
                        <div key={ph} className="col-12 col-md-6">
                          <label className="form-label small text-muted mb-1">
                            {ph}
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder={
                              cleanKey.toLowerCase() === 'name' || idx === 0
                                ? 'contact.name (auto per contact)'
                                : `Value for ${cleanKey}`
                            }
                            value={currentVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              setVariableMappings((prev) => ({
                                ...prev,
                                [varKey]: val,
                                [cleanKey]: val
                              }));
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 2: Groups, Tags (optional), Schedule For (optional) */}
              <div className="row g-3 mt-1">
                {/* Groups Multi-Select */}
                <div className="col-12 col-md-4" ref={groupDropdownRef}>
                  <label className="imp-v2-field-label">Groups</label>
                  <div className="position-relative">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setGroupDropdownOpen((o) => !o)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setGroupDropdownOpen((o) => !o);
                        }
                      }}
                      className="form-control d-flex align-items-center justify-content-between gap-2 flex-wrap"
                      style={{
                        borderRadius: '8px',
                        border: '1px solid #d1d5db',
                        padding: '0.42rem 0.65rem',
                        minHeight: '38px',
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                        backgroundColor: '#ffffff'
                      }}
                    >
                      <div className="d-flex flex-wrap align-items-center gap-1 flex-grow-1">
                        {selectedGroupObjects.length === 0 ? (
                          <span className="text-muted">All contacts</span>
                        ) : (
                          selectedGroupObjects.map((g) => (
                            <span
                              key={g.id}
                              className="badge d-inline-flex align-items-center gap-1 fw-medium"
                              style={{
                                backgroundColor: '#f1f5f9',
                                color: '#334155',
                                borderRadius: '999px',
                                padding: '0.28rem 0.55rem',
                                fontSize: '0.76rem'
                              }}
                            >
                              <span>
                                {g.name} ({g.member_count ?? g.contact_count ?? 0})
                              </span>
                              <button
                                type="button"
                                className="btn btn-link p-0 text-muted lh-1"
                                aria-label={`Remove ${g.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleGroup(g.id);
                                }}
                              >
                                <i className="bi bi-x-circle-fill" style={{ fontSize: '0.72rem' }}></i>
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                      <i className="bi bi-chevron-down text-muted" style={{ fontSize: '0.75rem' }}></i>
                    </div>

                    {groupDropdownOpen && (
                      <div
                        className="position-absolute start-0 end-0 mt-1 bg-white border rounded-3 shadow-sm p-2"
                        style={{ zIndex: 1050, maxHeight: '220px', overflowY: 'auto' }}
                      >
                        {groups.length === 0 ? (
                          <div className="small text-muted px-2 py-1">No groups found</div>
                        ) : (
                          groups.map((g) => {
                            const checked = selectedGroupIds.includes(Number(g.id));
                            return (
                              <label
                                key={g.id}
                                className="d-flex align-items-center justify-content-between px-2 py-1 rounded-2 small mb-0"
                                style={{ cursor: 'pointer' }}
                              >
                                <span className="d-flex align-items-center gap-2">
                                  <input
                                    type="checkbox"
                                    className="form-check-input mt-0"
                                    checked={checked}
                                    onChange={() => toggleGroup(g.id)}
                                  />
                                  <span>{g.name}</span>
                                </span>
                                <span className="text-muted">
                                  {g.member_count ?? g.contact_count ?? 0}
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                  <div className="form-text text-muted" style={{ fontSize: '0.74rem' }}>
                    Leave empty to reach every contact.
                  </div>
                </div>

                {/* Tags (optional) Multi-Select */}
                <div className="col-12 col-md-4" ref={tagDropdownRef}>
                  <label className="imp-v2-field-label">Tags (optional)</label>
                  <div className="position-relative">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setTagDropdownOpen((o) => !o)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setTagDropdownOpen((o) => !o);
                        }
                      }}
                      className="form-control d-flex align-items-center justify-content-between gap-2 flex-wrap"
                      style={{
                        borderRadius: '8px',
                        border: '1px solid #d1d5db',
                        padding: '0.42rem 0.65rem',
                        minHeight: '38px',
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                        backgroundColor: '#ffffff'
                      }}
                    >
                      <div className="d-flex flex-wrap align-items-center gap-1 flex-grow-1 text-truncate">
                        {selectedTagObjects.length === 0 ? (
                          <span className="text-muted text-truncate">
                            {selectedGroupIds.length > 0
                              ? 'Narrow within these groups'
                              : 'Any tag'}
                          </span>
                        ) : (
                          selectedTagObjects.map((t) => (
                            <span
                              key={t.id}
                              className="badge d-inline-flex align-items-center gap-1 fw-medium"
                              style={{
                                backgroundColor: '#f1f5f9',
                                color: '#334155',
                                borderRadius: '999px',
                                padding: '0.28rem 0.55rem',
                                fontSize: '0.76rem'
                              }}
                            >
                              <span>{t.name}</span>
                              <button
                                type="button"
                                className="btn btn-link p-0 text-muted lh-1"
                                aria-label={`Remove ${t.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleTag(t.id);
                                }}
                              >
                                <i className="bi bi-x-circle-fill" style={{ fontSize: '0.72rem' }}></i>
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                      <i className="bi bi-chevron-down text-muted" style={{ fontSize: '0.75rem' }}></i>
                    </div>

                    {tagDropdownOpen && (
                      <div
                        className="position-absolute start-0 end-0 mt-1 bg-white border rounded-3 shadow-sm p-2"
                        style={{ zIndex: 1050, maxHeight: '220px', overflowY: 'auto' }}
                      >
                        {availableTagsForSelection.length === 0 ? (
                          <div className="small text-muted px-2 py-1">
                            {selectedGroupIds.length > 0
                              ? 'No tags on contacts in chosen groups'
                              : 'No tags found'}
                          </div>
                        ) : (
                          availableTagsForSelection.map((t) => {
                            const checked = selectedTagIds.includes(Number(t.id));
                            return (
                              <label
                                key={t.id}
                                className="d-flex align-items-center gap-2 px-2 py-1 rounded-2 small mb-0"
                                style={{ cursor: 'pointer' }}
                              >
                                <input
                                  type="checkbox"
                                  className="form-check-input mt-0"
                                  checked={checked}
                                  onChange={() => toggleTag(t.id)}
                                />
                                <span>{t.name}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                  <div className="form-text text-muted" style={{ fontSize: '0.74rem' }}>
                    {selectedGroupIds.length > 0
                      ? 'Only tags carried by contacts in the chosen groups.'
                      : 'Narrows the audience — contacts must carry one of these.'}
                  </div>
                </div>

                {/* Schedule For (optional) */}
                <div className="col-12 col-md-4">
                  <label htmlFor="nc-schedule-input" className="imp-v2-field-label">
                    Schedule For (optional)
                  </label>
                  {!showSchedulePicker && !scheduledDateTime ? (
                    <button
                      id="nc-schedule-input"
                      type="button"
                      onClick={() => {
                        setShowSchedulePicker(true);
                        setTimeout(() => {
                          scheduleInputRef.current?.showPicker?.();
                          scheduleInputRef.current?.focus();
                        }, 20);
                      }}
                      className="form-control text-start text-muted d-flex align-items-center justify-content-between"
                      style={{
                        borderRadius: '8px',
                        border: '1px solid #d1d5db',
                        padding: '0.48rem 0.75rem',
                        fontSize: '0.88rem',
                        backgroundColor: '#ffffff'
                      }}
                    >
                      <span>Send immediately</span>
                    </button>
                  ) : (
                    <div className="input-group">
                      <input
                        id="nc-schedule-input"
                        ref={scheduleInputRef}
                        type="datetime-local"
                        className="form-control"
                        value={scheduledDateTime}
                        min={new Date(Date.now() + 2 * 60000).toISOString().slice(0, 16)}
                        onChange={(e) => setScheduledDateTime(e.target.value)}
                        onBlur={() => {
                          if (!scheduledDateTime) setShowSchedulePicker(false);
                        }}
                        style={{
                          borderRadius: scheduledDateTime ? '8px 0 0 8px' : '8px',
                          border: '1px solid #d1d5db',
                          fontSize: '0.82rem'
                        }}
                      />
                      {scheduledDateTime && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          title="Reset to send immediately"
                          onClick={() => {
                            setScheduledDateTime('');
                            setShowSchedulePicker(false);
                          }}
                        >
                          <i className="bi bi-x-lg" style={{ fontSize: '0.75rem' }}></i>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Create Campaign CTA */}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleOpenReview}
                  disabled={preparingReview}
                  className="btn d-inline-flex align-items-center gap-2"
                  style={{
                    backgroundColor: '#1cc861',
                    borderColor: '#1cc861',
                    color: '#ffffff',
                    fontWeight: 600,
                    fontSize: '0.92rem',
                    padding: '0.55rem 1.25rem',
                    borderRadius: '8px',
                    boxShadow: '0 4px 10px rgba(28, 200, 97, 0.25)'
                  }}
                >
                  {preparingReview ? (
                    <>
                      <span
                        className="spinner-border spinner-border-sm"
                        role="status"
                        aria-hidden="true"
                      />
                      Checking...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check2"></i>
                      <span>Create Campaign</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Right Side: Live WhatsApp Preview */}
            <div className="col-12 col-lg-4">
              <div className="imp-v2-field-label">Preview</div>

              {!selectedTemplateObj ? (
                <div
                  className="d-flex flex-column align-items-center justify-content-center text-center px-3 py-4"
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    minHeight: '112px'
                  }}
                >
                  <i className="bi bi-chat text-muted fs-4 mb-1"></i>
                  <span className="small text-muted">
                    Choose a template to see how it will look.
                  </span>
                </div>
              ) : (
                <div>
                  <div
                    className="rounded-3 overflow-hidden shadow-sm border"
                    style={{ maxWidth: '330px', borderColor: '#d1d5db' }}
                  >
                    {/* WhatsApp Dark Teal Header */}
                    <div
                      className="d-flex align-items-center gap-2 px-3 py-2 text-white"
                      style={{ backgroundColor: '#075e54' }}
                    >
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center fw-bold flex-shrink-0"
                        style={{
                          width: '30px',
                          height: '30px',
                          backgroundColor: '#128c7e',
                          fontSize: '0.78rem'
                        }}
                      >
                        {(activeAccount?.verified_name || activeAccount?.display_name || 'B').charAt(0).toUpperCase()}
                      </div>
                      <div className="lh-sm overflow-hidden">
                        <div className="fw-semibold text-truncate" style={{ fontSize: '0.84rem' }}>
                          {activeAccount?.verified_name || activeAccount?.display_name || 'WhatsApp Business'}
                        </div>
                        <div style={{ fontSize: '0.7rem', opacity: 0.85 }}>
                          business account
                        </div>
                      </div>
                    </div>

                    {/* Chat Background & Message Bubble */}
                    <div
                      className="p-2"
                      style={{
                        backgroundColor: '#e5ddd5',
                        backgroundImage:
                          'radial-gradient(rgba(0,0,0,0.03) 1px, transparent 0)',
                        backgroundSize: '14px 14px'
                      }}
                    >
                      <div
                        className="bg-white rounded-3 p-2 shadow-sm"
                        style={{ fontSize: '0.84rem', color: '#111827' }}
                      >
                        {selectedTemplateHeaderFormat === 'IMAGE' &&
                          (resolvedPreviewMedia ? (
                            <img
                              src={resolvedPreviewMedia}
                              alt="Header"
                              className="img-fluid rounded-2 mb-2"
                              style={{ maxHeight: '140px', width: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <div className="bg-light border rounded-2 p-2 text-center text-muted small mb-2">
                              <i className="bi bi-image me-1"></i>Image Header
                            </div>
                          ))}

                        {selectedTemplateHeaderFormat === 'VIDEO' &&
                          (resolvedPreviewMedia ? (
                            <video
                              src={resolvedPreviewMedia}
                              controls
                              className="rounded-2 mb-2"
                              style={{ maxHeight: '140px', width: '100%', background: '#000' }}
                            />
                          ) : (
                            <div className="bg-light border rounded-2 p-2 text-center text-muted small mb-2">
                              <i className="bi bi-play-circle me-1"></i>Video Header
                            </div>
                          ))}

                        {selectedTemplateHeaderFormat === 'DOCUMENT' && (
                          <div className="bg-light border rounded-2 p-2 d-flex align-items-center gap-2 small mb-2">
                            <i className="bi bi-file-earmark-pdf-fill text-danger"></i>
                            <span className="text-truncate">
                              {resolvedPreviewMedia
                                ? decodeURIComponent(
                                    resolvedPreviewMedia.split('/').pop().split('?')[0]
                                  )
                                : 'Document Header'}
                            </span>
                          </div>
                        )}

                        {selectedTemplateHeaderComp?.format?.toUpperCase() === 'TEXT' &&
                          selectedTemplateHeaderComp?.text && (
                            <div className="fw-bold mb-1" style={{ fontSize: '0.86rem' }}>
                              {selectedTemplateHeaderComp.text}
                            </div>
                          )}

                        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                          {renderPreviewBodyText}
                        </div>

                        {selectedTemplateFooterComp?.text && (
                          <div className="text-muted mt-1" style={{ fontSize: '0.73rem' }}>
                            {selectedTemplateFooterComp.text}
                          </div>
                        )}

                        <div
                          className="text-end text-muted mt-1"
                          style={{ fontSize: '0.66rem' }}
                        >
                          {previewTime}
                        </div>
                      </div>

                      {/* WhatsApp Action / Quick Reply Buttons */}
                      {selectedTemplateButtons.length > 0 && (
                        <div className="mt-1 d-flex flex-column gap-1">
                          {selectedTemplateButtons.map((btn, idx) => (
                            <div
                              key={idx}
                              className="bg-white rounded-2 py-2 px-2 text-center fw-medium shadow-sm"
                              style={{ color: '#00796b', fontSize: '0.8rem' }}
                            >
                              {btn.type === 'URL' && (
                                <i className="bi bi-box-arrow-up-right me-1"></i>
                              )}
                              {btn.type === 'PHONE_NUMBER' && (
                                <i className="bi bi-telephone me-1"></i>
                              )}
                              {btn.text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="text-muted mt-2"
                    style={{ fontSize: '0.75rem', maxWidth: '330px' }}
                  >
                    An approximation — WhatsApp controls the final rendering.{' '}
                    <code>{'{{name}}'}</code> is shown as &ldquo;Priya&rdquo;; each contact sees
                    their own.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Card: How a campaign gets sent */}
        <div className="cnt-v2-card">
          <div className="wa-conn-guide-header mb-2">
            <i className="bi bi-info-circle"></i>
            <h5 className="wa-conn-guide-title">How a campaign gets sent</h5>
          </div>

          <p className="wa-conn-guide-text mb-3">
            Creating a campaign is a five-step flow — fill these in from top to bottom:
          </p>

          <div className="wa-conn-guide-section">
            <h6>1. Name it</h6>
            <p>A label for your own reference — customers never see it.</p>
          </div>

          <div className="wa-conn-guide-section">
            <h6>2. Pick a Template</h6>
            <p>
              Only templates already approved by Meta appear here. Nothing to choose? Go create
              and submit one first from WhatsApp → Templates.
            </p>
          </div>

          <div className="wa-conn-guide-section">
            <h6>3. Choose your Audience</h6>
            <p>Send to All Contacts, everyone in one Group, or everyone with one Tag.</p>
          </div>

          <div className="wa-conn-guide-section">
            <h6>4. Fill Parameter Values</h6>
            <p>
              If your template has <code>{'{{placeholders}}'}</code>, give each one a value here.
              A <code>{'{{name}}'}</code> placeholder fills itself in automatically per contact.
            </p>
          </div>

          <div className="wa-conn-guide-section mb-0">
            <h6>5. Schedule (optional)</h6>
            <p className="mb-0">
              Leave blank to send immediately, or pick a future date/time to send later.
            </p>
          </div>
        </div>
      </div>

      {/* Review Before Sending Modal */}
      {showReviewModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          role="dialog"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1080 }}
        >
          <div
            className={`modal-dialog modal-dialog-centered ${
              reviewExpanded ? 'modal-lg' : ''
            }`}
            style={{ maxWidth: reviewExpanded ? '720px' : '540px' }}
          >
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-0 pb-2 pt-3 px-4">
                <h5 className="modal-title fw-bold" style={{ color: '#111827', fontSize: '1.08rem' }}>
                  Review before sending
                </h5>
                <div className="d-flex align-items-center gap-2 ms-auto">
                  <button
                    type="button"
                    className="btn btn-link p-1 text-muted text-decoration-none"
                    title={reviewExpanded ? 'Compact view' : 'Expand'}
                    onClick={() => setReviewExpanded((v) => !v)}
                  >
                    <i
                      className={`bi ${
                        reviewExpanded ? 'bi-arrows-angle-contract' : 'bi-arrows-angle-expand'
                      }`}
                      style={{ fontSize: '0.85rem' }}
                    ></i>
                  </button>
                  <button
                    type="button"
                    className="btn-close"
                    aria-label="Close"
                    onClick={() => setShowReviewModal(false)}
                  />
                </div>
              </div>

              <div className="modal-body px-4 pt-1 pb-4">
                <div className="divide-y">
                  <div className="d-flex align-items-center justify-content-between py-2 border-bottom">
                    <span className="text-muted small">Campaign</span>
                    <span className="fw-medium small text-dark">{campaignName.trim()}</span>
                  </div>

                  <div className="d-flex align-items-center justify-content-between py-2 border-bottom">
                    <span className="text-muted small">Template</span>
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-medium small text-dark">
                        {selectedTemplateObj?.name}
                      </span>
                      {selectedTemplateObj?.category && (
                        <span
                          className="badge fw-semibold"
                          style={{
                            backgroundColor: '#0ea5e9',
                            color: '#ffffff',
                            fontSize: '0.68rem',
                            borderRadius: '6px'
                          }}
                        >
                          {selectedTemplateObj.category}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="d-flex align-items-center justify-content-between py-2 border-bottom gap-2">
                    <span className="text-muted small">
                      {selectedGroupObjects.length > 0
                        ? 'Groups'
                        : selectedTagObjects.length > 0
                        ? 'Tags'
                        : 'Audience'}
                    </span>
                    <div className="d-flex flex-wrap justify-content-end gap-1">
                      {selectedGroupObjects.length === 0 && selectedTagObjects.length === 0 ? (
                        <span className="fw-medium small text-dark">All contacts</span>
                      ) : (
                        <>
                          {selectedGroupObjects.map((g) => (
                            <span key={g.id} className="cnt-v2-pill is-green">
                              {g.name}
                            </span>
                          ))}
                          {selectedTagObjects.map((t) => (
                            <span key={t.id} className="cnt-v2-pill is-slate">
                              {t.name}
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="d-flex align-items-center justify-content-between py-2 border-bottom">
                    <span className="text-muted small">Schedule</span>
                    <span className="fw-medium small text-dark">{scheduleSummaryText}</span>
                  </div>

                  <div className="d-flex align-items-center justify-content-between py-2 border-bottom">
                    <span className="text-muted small d-inline-flex align-items-center gap-1">
                      <span>Sending number</span>
                      <i
                        className="bi bi-info-circle text-success"
                        title={
                          activeAccount
                            ? `${activeAccount.verified_name || activeAccount.display_name || ''} (${activeAccount.phone_number || ''})`
                            : 'Connected WhatsApp Business number'
                        }
                      ></i>
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      <span
                        className="badge fw-semibold"
                        style={{
                          backgroundColor: '#1cc861',
                          color: '#ffffff',
                          fontSize: '0.68rem',
                          borderRadius: '6px'
                        }}
                      >
                        {(activeAccount?.quality_rating || 'GREEN').toUpperCase()}
                      </span>
                      <span className="small text-dark fw-medium">
                        {preflightData?.messagingTier ||
                          activeAccount?.messaging_limit_tier ||
                          'TIER_250'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Big Recipient Count Box */}
                <div
                  className="text-center py-3 px-3 mt-3 rounded-3"
                  style={{ backgroundColor: '#f1f5f9' }}
                >
                  <div className="fw-bold" style={{ fontSize: '1.65rem', color: '#1e293b' }}>
                    {Number(reviewAudienceCount || 0).toLocaleString()}
                  </div>
                  <div className="small text-muted">
                    {reviewAudienceCount === 1 ? 'contact' : 'contacts'} will receive this
                  </div>
                </div>

                {/* Daily Limit Summary Box */}
                <div
                  className="d-flex align-items-center justify-content-between flex-wrap gap-2 px-3 py-2 mt-3 rounded-3"
                  style={{ border: '1px solid #e2e8f0', fontSize: '0.82rem' }}
                >
                  <span className="fw-medium text-dark">
                    Daily limit{' '}
                    {preflightData?.dailyLimit !== null && preflightData?.dailyLimit !== undefined
                      ? Number(preflightData.dailyLimit).toLocaleString()
                      : 'Unlimited'}
                  </span>
                  <span className="text-muted">
                    {Number(preflightData?.sentLast24h || 0).toLocaleString()} sent in the last 24h
                    {' · '}
                    {preflightData?.leftToday !== null && preflightData?.leftToday !== undefined
                      ? `${Number(preflightData.leftToday).toLocaleString()} left today`
                      : 'Unlimited left today'}
                  </span>
                </div>

                {Array.isArray(preflightData?.issues) && preflightData.issues.length > 0 && (
                  <div className="alert alert-warning small mt-3 mb-0 py-2">
                    {preflightData.issues.map((issue, idx) => (
                      <div key={idx}>
                        <i className="bi bi-exclamation-triangle-fill me-1"></i>
                        {issue.message || issue}
                      </div>
                    ))}
                  </div>
                )}

                {/* Modal Footer Actions */}
                <div className="d-flex align-items-center justify-content-end gap-3 mt-4">
                  <button
                    type="button"
                    className="btn btn-link text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                    style={{ color: '#16a34a', fontSize: '0.9rem' }}
                    onClick={() => setShowReviewModal(false)}
                    disabled={loading}
                  >
                    <i className="bi bi-arrow-left"></i>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    className="btn d-inline-flex align-items-center gap-2"
                    style={{
                      backgroundColor: '#1cc861',
                      borderColor: '#1cc861',
                      color: '#ffffff',
                      fontWeight: 600,
                      fontSize: '0.9rem',
                      padding: '0.52rem 1.2rem',
                      borderRadius: '8px',
                      boxShadow: '0 4px 10px rgba(28, 200, 97, 0.25)'
                    }}
                    onClick={handleLaunchCampaign}
                    disabled={loading || reviewAudienceCount === 0}
                  >
                    {loading ? (
                      <>
                        <span
                          className="spinner-border spinner-border-sm"
                          role="status"
                          aria-hidden="true"
                        />
                        <span>{isEditMode ? 'Saving...' : 'Saving Draft...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-check2"></i>
                        <span>{isEditMode ? 'Update Draft' : (scheduledDateTime ? 'Schedule Campaign' : 'Save as Draft')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
