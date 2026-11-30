import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { useAuth } from '../hooks/useAuth';
import '../styles/dashboard.css';

const SAMPLE_CSV = `name,phone
Priya Sharma,9876543210
Rahul Verma,9123456780`;

function crc32Bytes(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildMinimalXlsxBlob() {
  const enc = new TextEncoder();
  const files = [
    {
      name: '[Content_Types].xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>'
      )
    },
    {
      name: '_rels/.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
      )
    },
    {
      name: 'xl/workbook.xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Contacts" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>'
      )
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>'
      )
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<sheetData>' +
        '<row r="1"><c r="A1" t="inlineStr"><is><t>name</t></is></c><c r="B1" t="inlineStr"><is><t>phone</t></is></c></row>' +
        '<row r="2"><c r="A2" t="inlineStr"><is><t>Priya Sharma</t></is></c><c r="B2" t="inlineStr"><is><t>9876543210</t></is></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>Rahul Verma</t></is></c><c r="B3" t="inlineStr"><is><t>9123456780</t></is></c></row>' +
        '</sheetData>' +
        '</worksheet>'
      )
    }
  ];

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32Bytes(f.data);
    const size = f.data.length;

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, f.data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

export default function CsvImport() {
  const { user, isSuperAdmin } = useAuth();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || user?.role === 'superadmin' || user?.role === 'owner');
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const fileInputRef = useRef(null);

  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('csv');
  const [fileSize, setFileSize] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [csvText, setCsvText] = useState('');

  const [headers, setHeaders] = useState([]);
  const [sampleRows, setSampleRows] = useState([]);
  const [totalEstimatedRows, setTotalEstimatedRows] = useState(0);

  const [columnMapping, setColumnMapping] = useState({
    phone: '',
    name: '',
    email: '',
    tag: '',
    consent: ''
  });

  const [batchTag, setBatchTag] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [availableTags, setAvailableTags] = useState([]);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroupInput, setShowNewGroupInput] = useState(false);

  // Step 1 Interactive Combobox & Tags Dropdown States
  const [groupInputText, setGroupInputText] = useState('');
  const [isGroupMenuOpen, setIsGroupMenuOpen] = useState(false);
  const [groupError, setGroupError] = useState(false);
  const [isTagsMenuOpen, setIsTagsMenuOpen] = useState(false);
  const [step1TagSearch, setStep1TagSearch] = useState('');
  const impGroupMenuRef = useRef(null);
  const impTagsMenuRef = useRef(null);

  useEffect(() => {
    const handleOutside = (ev) => {
      if (impGroupMenuRef.current && !impGroupMenuRef.current.contains(ev.target)) {
        setIsGroupMenuOpen(false);
      }
      if (impTagsMenuRef.current && !impTagsMenuRef.current.contains(ev.target)) {
        setIsTagsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const [importResult, setImportResult] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Delete modal state
  const [deleteTargetJob, setDeleteTargetJob] = useState(null);
  const [alsoDeleteContacts, setAlsoDeleteContacts] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Change Tag modal state
  const [editTagTargetJob, setEditTagTargetJob] = useState(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [replaceOldTag, setReplaceOldTag] = useState(true);
  const [updatingTag, setUpdatingTag] = useState(false);

  useEffect(() => {
    fetchHistory();
    fetchTags();
    fetchGroups();
  }, []);

  // Polling for active background import job progress
  useEffect(() => {
    let timer = null;
    const activeJobId = importResult?.id || importResult?.jobId;
    const isProcessing = importResult?.status === 'processing' || importResult?.status === 'pending';

    if (activeJobId && isProcessing) {
      timer = setInterval(async () => {
        try {
          const res = await api.get(`/imports/${activeJobId}`);
          if (res.data?.success && res.data.data) {
            const job = res.data.data;
            setImportResult(prev => ({
              ...prev,
              ...job,
              totalRows: job.total_rows,
              processedRows: job.processed_rows,
              successful: job.successful_rows,
              duplicates: job.duplicate_rows,
              failed: job.failed_rows,
              status: job.status
            }));

            if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
              clearInterval(timer);
              // Fetch error rows audit report
              try {
                const errRes = await api.get(`/imports/${activeJobId}/errors`);
                if (errRes.data?.success) {
                  setImportResult(prev => ({
                    ...prev,
                    rowReports: errRes.data.data || []
                  }));
                }
              } catch (_) {}
              fetchHistory();
            }
          }
        } catch (e) {
          console.warn('[Imports] Polling error:', e);
        }
      }, 1500);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [importResult?.id, importResult?.jobId, importResult?.status]);

  const fetchTags = async () => {
    try {
      const res = await api.get('/contacts/tags');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setAvailableTags(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load existing tags', err);
    }
  };

  const fetchGroups = async () => {
    try {
      const res = await api.get('/contact-groups');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setAvailableGroups(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load contact groups', err);
    }
  };

  const fetchHistory = async () => {
    try {
      const res = await api.get('/imports');
      if (res.data?.success) setImportHistory(res.data.data);
    } catch (err) {
      console.error('Failed to load import history', err);
    }
  };

  // Drag and Drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      handleFileSelected(droppedFile);
    }
  };

  const handleFileInputChange = async (e) => {
    const selected = e.target.files[0];
    e.target.value = '';
    if (selected) {
      const ok = handleFileSelected(selected);
      if (ok) {
        await uploadAndPreviewFile(selected);
      }
    }
  };

  const handleFileSelected = (selectedFile) => {
    const allowed = ['.csv', '.xlsx', '.xls', '.xlsm', '.ods'];
    const name = selectedFile.name.toLowerCase();
    const isAllowed = allowed.some(ext => name.endsWith(ext));

    if (!isAllowed) {
      setError('Please select a valid Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), or CSV file.');
      return false;
    }

    if (selectedFile.size > 104857600) { // 100MB limit
      setError('File size exceeds the limit. Please upload a smaller file.');
      return false;
    }

    setError('');
    setFile(selectedFile);
    setFileName(selectedFile.name);
    setFileSize(selectedFile.size);
    setFileType(name.endsWith('.csv') ? 'csv' : 'xlsx');
    return true;
  };

  const uploadAndPreviewFile = async (targetFile) => {
    setError('');
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', targetFile);

      const res = await api.post('/imports/upload-preview', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        const d = res.data.data;
        setFileKey(d.fileKey);
        setHeaders(d.headers);
        setSampleRows(d.sampleRows);
        setTotalEstimatedRows(d.totalEstimatedRows);
        setColumnMapping({
          phone: d.mappingSuggestions.phone || d.headers[0] || '',
          name: d.mappingSuggestions.name || '',
          email: d.mappingSuggestions.email || '',
          tag: d.mappingSuggestions.tag || '',
          consent: d.mappingSuggestions.consent || ''
        });
        setStep(2);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to analyze file. Please ensure the file is valid.');
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerChooseFile = () => {
    if (!selectedGroupId && !newGroupName.trim()) {
      setGroupError(true);
      setIsGroupMenuOpen(true);
      return;
    }
    setGroupError(false);
    fileInputRef.current?.click();
  };

  const selectedTagsList = batchTag
    ? batchTag.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  const toggleStep1Tag = (tagName) => {
    const clean = String(tagName || '').trim();
    if (!clean) return;
    if (selectedTagsList.includes(clean)) {
      setBatchTag(selectedTagsList.filter(t => t !== clean).join(', '));
    } else {
      setBatchTag([...selectedTagsList, clean].join(', '));
    }
  };

  // Upload file and get streaming preview (Step 1 -> Step 2)
  const handleUploadAndPreview = async () => {
    if (!file && !csvText.trim()) {
      setError('Please choose an Excel/CSV file or paste CSV text to continue.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      if (file) {
        // Multipart file upload with streaming preview
        const formData = new FormData();
        formData.append('file', file);

        const res = await api.post('/imports/upload-preview', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        if (res.data?.success) {
          const d = res.data.data;
          setFileKey(d.fileKey);
          setHeaders(d.headers);
          setSampleRows(d.sampleRows);
          setTotalEstimatedRows(d.totalEstimatedRows);
          setColumnMapping({
            phone: d.mappingSuggestions.phone || d.headers[0] || '',
            name: d.mappingSuggestions.name || '',
            email: d.mappingSuggestions.email || '',
            tag: d.mappingSuggestions.tag || '',
            consent: d.mappingSuggestions.consent || ''
          });
          setStep(2);
        }
      } else {
        // Raw CSV text fallback
        const res = await api.post('/imports/preview', { csvText });
        if (res.data?.success) {
          setHeaders(res.data.data.headers);
          setSampleRows(res.data.data.sample);
          setTotalEstimatedRows(res.data.data.totalRows);
          setColumnMapping({
            phone: res.data.data.mappingSuggestions.phone || res.data.data.headers[0] || '',
            name: res.data.data.mappingSuggestions.name || '',
            email: res.data.data.mappingSuggestions.email || '',
            tag: res.data.data.mappingSuggestions.tag || '',
            consent: res.data.data.mappingSuggestions.consent || ''
          });
          setStep(2);
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to analyze file. Please ensure the file is valid.');
    } finally {
      setLoading(false);
    }
  };

  // Queue import job (Step 2 -> Step 3)
  const handleCreateImportJob = async () => {
    if (!columnMapping.phone) {
      setError('Please select which column contains the Phone Number.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      let finalGroupId = selectedGroupId ? Number(selectedGroupId) : null;

      // If user typed a new group name, create it first
      if (showNewGroupInput && newGroupName.trim()) {
        try {
          const gRes = await api.post('/contact-groups', {
            name: newGroupName.trim(),
            description: `Auto-created during import of ${fileName || 'contacts'}`
          });
          if (gRes.data?.success && gRes.data.data) {
            finalGroupId = gRes.data.data.id;
          }
        } catch (gErr) {
          console.warn('Failed to create new group, proceeding without group:', gErr);
        }
      }

      let res;
      if (fileKey) {
        // Clean high-performance background queue
        res = await api.post('/imports/create-job', {
          fileKey,
          fileName,
          columnMapping,
          batchTag: batchTag.trim(),
          groupId: finalGroupId,
          consentSource: 'excel_csv_batch',
          defaultCountryCode: '91'
        });
      } else {
        // Raw text fallback
        res = await api.post('/imports/execute', {
          csvText,
          fileName: fileName || 'contacts.csv',
          columnMapping,
          batchTag: batchTag.trim(),
          groupId: finalGroupId,
          consentSource: 'csv_upload_batch',
          defaultCountryCode: '91'
        });
      }

      if (res.data?.success) {
        setImportResult(res.data.data);
        setStep(3);
        fetchHistory();
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to start import job.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryJob = async (jobId) => {
    try {
      setError('');
      setLoading(true);
      const res = await api.post(`/imports/${jobId}/retry`);
      if (res.data?.success) {
        setSuccessMsg(`Job #${jobId} re-queued successfully.`);
        fetchHistory();
        // If retrying active job in view, update state
        if (importResult?.id === jobId) {
          setImportResult(prev => ({ ...prev, status: 'pending', processed_rows: 0 }));
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to retry job.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelJob = async (jobId) => {
    try {
      const res = await api.post(`/imports/${jobId}/cancel`);
      if (res.data?.success) {
        fetchHistory();
        if (importResult?.id === jobId) {
          setImportResult(prev => ({ ...prev, status: 'cancelled' }));
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to cancel job.');
    }
  };

  const confirmDeleteJob = async () => {
    if (!deleteTargetJob) return;
    try {
      setDeleting(true);
      setError('');
      const res = await api.delete(`/imports/${deleteTargetJob.id}?deleteContacts=${alsoDeleteContacts}`);
      if (res.data?.success) {
        setSuccessMsg(res.data.message || 'Import record deleted successfully.');
        fetchHistory();
        if (importResult?.id === deleteTargetJob.id) {
          setImportResult(null);
          setStep(1);
        }
        setDeleteTargetJob(null);
        setAlsoDeleteContacts(false);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to delete import job.');
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenEditTag = (job) => {
    setEditTagTargetJob(job);
    const currentTag = job.options?.batchTag || '';
    setNewTagInput(currentTag);
    setReplaceOldTag(true);
  };

  const confirmUpdateTag = async () => {
    if (!editTagTargetJob || !newTagInput.trim()) return;
    try {
      setUpdatingTag(true);
      setError('');
      const res = await api.patch(`/imports/${editTagTargetJob.id}/tag`, {
        newTag: newTagInput.trim(),
        replaceOldTag
      });
      if (res.data?.success) {
        setSuccessMsg(res.data.message || 'Tag updated successfully!');
        fetchHistory();
        fetchTags();
        setEditTagTargetJob(null);
        setNewTagInput('');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update tag.');
    } finally {
      setUpdatingTag(false);
    }
  };

  const handleDownloadErrorReport = (jobId) => {
    const targetId = jobId || importResult?.id || importResult?.jobId;
    if (!targetId) return;
    window.open(`/api/imports/${targetId}/export-errors`, '_blank');
  };

  const loadSampleData = () => {
    setCsvText(SAMPLE_CSV);
    setFileName('sample_festive_audience.csv');
    setFile(null);
    setFileKey('');
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_contacts_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSampleXlsx = () => {
    const blob = buildMinimalXlsxBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_contacts_template.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div>
      <AiwavoHeader
        title="Contacts"
        subtitle="High-performance bulk contact ingestion (up to 100,000 records) with streaming, E.164 normalization, deduplication & audit trail"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cg2-viewport">
        {error && (
          <div className="alert alert-danger alert-dismissible fade show mb-3 rounded-3 shadow-sm small" role="alert">
            <i className="bi bi-exclamation-triangle-fill me-2"></i>
            {error}
            <button type="button" className="btn-close" onClick={() => setError('')}></button>
          </div>
        )}

        {successMsg && (
          <div className="alert alert-success alert-dismissible fade show mb-3 rounded-3 shadow-sm small" role="alert">
            <i className="bi bi-check-circle-fill me-2"></i>
            {successMsg}
            <button type="button" className="btn-close" onClick={() => setSuccessMsg('')}></button>
          </div>
        )}

        {/* Stepper shown during Step 2 & Step 3 */}
        {step > 1 && (
          <div className="em-stepper-wrap mb-4">
            <div className="em-stepper-line">
              <div
                className="em-stepper-line-progress"
                style={{ width: step === 2 ? '50%' : '100%' }}
              ></div>
            </div>

            <div className="em-step-item">
              <div className="em-step-circle completed">
                <i className="bi bi-check-lg"></i>
              </div>
              <div className="em-step-label">Upload File</div>
            </div>

            <div className="em-step-item">
              <div className={`em-step-circle ${step === 2 ? 'active' : 'completed'}`}>
                {step > 2 ? <i className="bi bi-check-lg"></i> : '2'}
              </div>
              <div className={`em-step-label ${step === 2 ? 'active' : ''}`}>Column Mapping &amp; Options</div>
            </div>

            <div className="em-step-item">
              <div className={`em-step-circle ${step === 3 ? 'active' : ''}`}>
                3
              </div>
              <div className={`em-step-label ${step === 3 ? 'active' : ''}`}>Live Progress &amp; Results</div>
            </div>
          </div>
        )}

        {/* Step 1: Redesigned Import Contacts Card + Preparing Your File Guide */}
        {step === 1 && (
          <div className="row g-4 align-items-start mb-4">
            {/* Left Column: Import Contacts Card */}
            <div className="col-12 col-lg-8">
              <div className="imp-v2-card">
                <h1 className="imp-v2-title">Import Contacts</h1>

                {/* Soft Blue Info Banner */}
                <div className="imp-v2-info-banner">
                  <i className="bi bi-info-circle"></i>
                  <span>Excel (.xlsx, .xls) or CSV. Duplicate and invalid rows are flagged for review before anything is saved.</span>
                </div>

                {/* Format Example Box */}
                <div className="imp-v2-example-box">
                  <div className="d-flex align-items-start justify-content-between flex-wrap gap-2 mb-3">
                    <div>
                      <div className="imp-v2-example-title">Your file should look like this</div>
                      <div className="imp-v2-example-sub">
                        The first row must be the column headers, spelled <strong>name</strong> and <strong>phone</strong>.
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadSampleXlsx}
                        className="imp-v2-sample-outline-btn"
                      >
                        <i className="bi bi-download"></i>
                        <span>Sample .xlsx</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadSampleCsv}
                        className="imp-v2-sample-link-btn"
                      >
                        <i className="bi bi-download"></i>
                        <span>Sample .csv</span>
                      </button>
                    </div>
                  </div>

                  {/* Mini Excel Grid */}
                  <div className="table-responsive mb-3">
                    <table className="imp-v2-mini-grid">
                      <thead>
                        <tr>
                          <th className="imp-v2-grid-corner"></th>
                          <th>A</th>
                          <th>B</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="imp-v2-grid-rownum">1</td>
                          <td className="fw-bold text-dark">name</td>
                          <td className="fw-bold text-dark">phone</td>
                        </tr>
                        <tr>
                          <td className="imp-v2-grid-rownum">2</td>
                          <td>Priya Sharma</td>
                          <td>9876543210</td>
                        </tr>
                        <tr>
                          <td className="imp-v2-grid-rownum">3</td>
                          <td>Rahul Verma</td>
                          <td>9123456780</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <p className="imp-v2-example-foot mb-0">
                    Extra columns are ignored. Phone must be a 10-digit Indian mobile starting 6&ndash;9, and a file can hold up to 20,000 rows. Saving from Excel, Google Sheets or Numbers in any format works &mdash; no need to convert to CSV.
                  </p>
                </div>

                {/* Group * & Apply Tags (optional) Row */}
                <div className="row g-3 mb-4">
                  {/* Group * Combobox */}
                  <div className="col-12 col-md-6" ref={impGroupMenuRef} style={{ position: 'relative' }}>
                    <label className="imp-v2-field-label">
                      Group <span className="text-danger">*</span>
                    </label>
                    <div
                      className={`imp-v2-combo-wrap ${groupError ? 'has-error' : ''}`}
                      onClick={() => setIsGroupMenuOpen(true)}
                    >
                      <input
                        type="text"
                        className="imp-v2-combo-input"
                        placeholder="Choose a group, or type a new name"
                        value={groupInputText}
                        onFocus={() => setIsGroupMenuOpen(true)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setGroupInputText(val);
                          setIsGroupMenuOpen(true);
                          setGroupError(false);
                          const exactMatch = availableGroups.find(
                            (g) => g.name.toLowerCase() === val.trim().toLowerCase()
                          );
                          if (exactMatch) {
                            setSelectedGroupId(String(exactMatch.id));
                            setShowNewGroupInput(false);
                            setNewGroupName('');
                          } else if (val.trim()) {
                            setSelectedGroupId('');
                            setShowNewGroupInput(true);
                            setNewGroupName(val.trim());
                          } else {
                            setSelectedGroupId('');
                            setShowNewGroupInput(false);
                            setNewGroupName('');
                          }
                        }}
                      />
                      <i
                        className={`bi bi-chevron-${isGroupMenuOpen ? 'up' : 'down'} text-muted small`}
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsGroupMenuOpen((prev) => !prev);
                        }}
                      ></i>
                    </div>

                    {groupError && (
                      <div className="imp-v2-error-hint">
                        Pick a group or type a new one &mdash; contacts must land somewhere.
                      </div>
                    )}

                    {isGroupMenuOpen && (
                      <div className="imp-v2-dropdown shadow-sm">
                        {availableGroups
                          .filter(
                            (g) =>
                              !groupInputText.trim() ||
                              g.name.toLowerCase().includes(groupInputText.trim().toLowerCase())
                          )
                          .map((g) => {
                            const active = String(selectedGroupId) === String(g.id);
                            return (
                              <div
                                key={g.id}
                                className={`imp-v2-dropdown-item ${active ? 'active' : ''}`}
                                onClick={() => {
                                  setSelectedGroupId(String(g.id));
                                  setShowNewGroupInput(false);
                                  setNewGroupName('');
                                  setGroupInputText(g.name);
                                  setGroupError(false);
                                  setIsGroupMenuOpen(false);
                                }}
                              >
                                <span>{g.name}</span>
                                <span className="text-muted small">{g.member_count || 0}</span>
                              </div>
                            );
                          })}

                        {groupInputText.trim() &&
                          !availableGroups.some(
                            (g) => g.name.toLowerCase() === groupInputText.trim().toLowerCase()
                          ) && (
                            <div
                              className="imp-v2-dropdown-item text-success fw-semibold"
                              onClick={() => {
                                setSelectedGroupId('');
                                setShowNewGroupInput(true);
                                setNewGroupName(groupInputText.trim());
                                setGroupError(false);
                                setIsGroupMenuOpen(false);
                              }}
                            >
                              <span>
                                <i className="bi bi-plus-circle me-1"></i>
                                Create group &ldquo;{groupInputText.trim()}&rdquo;
                              </span>
                            </div>
                          )}

                        {availableGroups.length === 0 && !groupInputText.trim() && (
                          <div className="px-3 py-2 small text-muted">
                            No existing groups &mdash; type a new name above.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Apply Tags (optional) Dropdown */}
                  <div className="col-12 col-md-6" ref={impTagsMenuRef} style={{ position: 'relative' }}>
                    <label className="imp-v2-field-label">Apply Tags (optional)</label>
                    <div
                      className="imp-v2-combo-wrap"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setIsTagsMenuOpen((prev) => !prev)}
                    >
                      <div className="d-flex align-items-center flex-wrap gap-1 flex-grow-1 min-w-0">
                        {selectedTagsList.length > 0 ? (
                          selectedTagsList.map((tName) => (
                            <span
                              key={tName}
                              className="badge bg-success text-white d-inline-flex align-items-center gap-1"
                              style={{ fontSize: '0.74rem', borderRadius: '5px' }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span>{tName}</span>
                              <span
                                role="button"
                                className="fw-bold"
                                style={{ cursor: 'pointer' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleStep1Tag(tName);
                                }}
                              >
                                &times;
                              </span>
                            </span>
                          ))
                        ) : (
                          <span className="text-muted small">No tags</span>
                        )}
                      </div>
                      <i className={`bi bi-chevron-${isTagsMenuOpen ? 'up' : 'down'} text-muted small`}></i>
                    </div>

                    {isTagsMenuOpen && (
                      <div className="imp-v2-dropdown shadow-sm">
                        <div className="p-2 border-bottom bg-light">
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Search or type new tag..."
                            value={step1TagSearch}
                            onChange={(e) => setStep1TagSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (step1TagSearch.trim()) {
                                  toggleStep1Tag(step1TagSearch.trim());
                                  setStep1TagSearch('');
                                }
                              }
                            }}
                          />
                        </div>
                        <div style={{ maxHeight: '180px', overflowY: 'auto' }}>
                          {availableTags
                            .filter(
                              (t) =>
                                !step1TagSearch.trim() ||
                                t.name.toLowerCase().includes(step1TagSearch.trim().toLowerCase())
                            )
                            .map((t) => {
                              const checked = selectedTagsList.includes(t.name);
                              return (
                                <div
                                  key={t.id || t.name}
                                  className={`imp-v2-dropdown-item ${checked ? 'active' : ''}`}
                                  onClick={() => toggleStep1Tag(t.name)}
                                >
                                  <span>{t.name}</span>
                                  {checked && <i className="bi bi-check-lg text-success"></i>}
                                </div>
                              );
                            })}

                          {step1TagSearch.trim() &&
                            !availableTags.some(
                              (t) => t.name.toLowerCase() === step1TagSearch.trim().toLowerCase()
                            ) && (
                              <div
                                className="imp-v2-dropdown-item text-success fw-semibold"
                                onClick={() => {
                                  toggleStep1Tag(step1TagSearch.trim());
                                  setStep1TagSearch('');
                                }}
                              >
                                <span>
                                  <i className="bi bi-plus-circle me-1"></i>
                                  Add &ldquo;{step1TagSearch.trim()}&rdquo;
                                </span>
                              </div>
                            )}

                          {availableTags.length === 0 && !step1TagSearch.trim() && (
                            <div className="px-3 py-2 small text-muted">
                              No existing tags &mdash; type above to add one.
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Hidden File Picker + + Choose File Button */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileInputChange}
                  accept=".csv, .xlsx, .xls, .xlsm, .ods, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel, text/csv"
                  style={{ display: 'none' }}
                />

                <div>
                  <button
                    type="button"
                    onClick={handleTriggerChooseFile}
                    disabled={loading}
                    className="imp-v2-choose-btn"
                  >
                    {loading ? (
                      <>
                        <span className="spinner-border spinner-border-sm" role="status"></span>
                        <span>Analyzing File...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-plus-lg"></i>
                        <span>Choose File</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Preparing your file Guide */}
            <div className="col-12 col-lg-4">
              <div className="wa-conn-guide-card">
                <div className="wa-conn-guide-header">
                  <i className="bi bi-info-circle text-success"></i>
                  <h2 className="wa-conn-guide-title">Preparing your file</h2>
                </div>

                <div className="wa-conn-guide-section">
                  <h3>File format</h3>
                  <p>
                    Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods) or CSV &mdash; whatever Excel, Google Sheets or Numbers gives you. Up to 8 MB.
                  </p>
                </div>

                <div className="wa-conn-guide-section">
                  <h3>Required columns</h3>
                  <p>
                    Your file needs exactly two column headers, spelled exactly as: name and phone. Extra columns are ignored.
                  </p>
                </div>

                <div className="wa-conn-guide-section">
                  <h3>Group &amp; Tags</h3>
                  <p>
                    Optionally apply one group and any tags to every contact in this file at once &mdash; this saves tagging them one by one afterwards.
                  </p>
                </div>

                <div className="wa-conn-callout">
                  After uploading, you&apos;ll see a preview marking each row as valid, duplicate, or invalid before anything is actually saved &mdash; remove any rows you don&apos;t want, then confirm.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Column Mapping & Options */}
        {step === 2 && (
          <div className="em-card">
            <div className="em-card-header">
              <div>
                <h2 className="em-card-title">Step 2: Map File Headers & Assign Audience Attributes</h2>
                <div className="text-muted small mt-1">
                  {totalEstimatedRows > 0 ? `~${totalEstimatedRows.toLocaleString()} rows detected in file` : 'Preview generated'} &bull; {sampleRows.length} sample rows analyzed
                </div>
              </div>
              <span className="badge bg-light text-dark border px-3 py-2">
                <i className={`bi ${fileType === 'xlsx' ? 'bi-file-earmark-excel text-success' : 'bi-file-earmark-text text-primary'} me-1`}></i>
                {fileName || 'File'}
              </span>
            </div>

            {/* Column Mapping Grid */}
            <div className="row g-3 mb-4">
              <div className="col-12 col-md-6 col-lg-4">
                <label className="form-label fw-bold text-dark small">
                  Phone Column <span className="text-danger">*</span>
                </label>
                <select
                  className="form-select border-success rounded-3 shadow-none"
                  value={columnMapping.phone}
                  onChange={(e) => setColumnMapping({ ...columnMapping, phone: e.target.value })}
                  required
                >
                  <option value="">-- Select Phone Column --</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="form-text small text-muted">Mandatory for WhatsApp sending</div>
              </div>

              <div className="col-12 col-md-6 col-lg-4">
                <label className="form-label fw-bold text-dark small">Name Column</label>
                <select
                  className="form-select rounded-3 shadow-none"
                  value={columnMapping.name}
                  onChange={(e) => setColumnMapping({ ...columnMapping, name: e.target.value })}
                >
                  <option value="">-- None / Skip --</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="form-text small text-muted">Used for template variable substitution</div>
              </div>

              <div className="col-12 col-md-6 col-lg-4">
                <label className="form-label fw-bold text-dark small">Email Column</label>
                <select
                  className="form-select rounded-3 shadow-none"
                  value={columnMapping.email}
                  onChange={(e) => setColumnMapping({ ...columnMapping, email: e.target.value })}
                >
                  <option value="">-- None / Skip --</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="form-text small text-muted">Secondary contact identifier</div>
              </div>

              <div className="col-12 col-md-6 col-lg-6">
                <label className="form-label fw-bold text-dark small">Segment Tag Column (Optional)</label>
                <select
                  className="form-select rounded-3 shadow-none"
                  value={columnMapping.tag}
                  onChange={(e) => setColumnMapping({ ...columnMapping, tag: e.target.value })}
                >
                  <option value="">-- None / Skip (Use Batch Tag Below) --</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="form-text small text-muted">Reads tags dynamically per row from file</div>
              </div>

              <div className="col-12 col-md-6 col-lg-6">
                <label className="form-label fw-bold text-dark small">Consent / Opt-In Column (Optional)</label>
                <select
                  className="form-select rounded-3 shadow-none"
                  value={columnMapping.consent || ''}
                  onChange={(e) => setColumnMapping({ ...columnMapping, consent: e.target.value })}
                >
                  <option value="">-- Auto Opt-In All (Recommended) --</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <div className="form-text small text-muted">Keep as Auto Opt-In unless file has explicit Yes/No column</div>
              </div>
            </div>

            {/* Audience Assignment: Contact Groups */}
            <div className="p-3 bg-light rounded-3 border mb-4">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <div className="d-flex align-items-center gap-2">
                  <div className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center" style={{ width: '28px', height: '28px', fontSize: '0.85rem' }}>
                    <i className="bi bi-people-fill"></i>
                  </div>
                  <div>
                    <label className="form-label fw-bold text-dark small mb-0">
                      Assign to Contact Group (Audience List)
                    </label>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Import hone wale sabhi contacts ko is group me add kar diya jayega (Broadcast campaigns target karne ke liye).
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewGroupInput(!showNewGroupInput)}
                  className="btn btn-sm btn-outline-primary"
                >
                  {showNewGroupInput ? 'Select Existing Group' : '+ Create New Group'}
                </button>
              </div>

              {showNewGroupInput ? (
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white"><i className="bi bi-plus-circle text-primary"></i></span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Enter new group name (e.g., Diwali VIP Audience 2026)..."
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                  />
                </div>
              ) : (
                <select
                  className="form-select form-select-sm rounded-3 shadow-none"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  <option value="">-- None / Do not assign to a group --</option>
                  {availableGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.member_count || 0} existing contacts)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Batch Tag Input for Entire Import */}
            <div className="p-3 bg-light rounded-3 border mb-4">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <div className="d-flex align-items-center gap-2">
                  <div className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center" style={{ width: '28px', height: '28px', fontSize: '0.85rem' }}>
                    <i className="bi bi-tags-fill"></i>
                  </div>
                  <div>
                    <label className="form-label fw-bold text-dark small mb-0">
                      Assign Tag(s) to Entire File Import
                    </label>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Pure file ke sabhi contacts ko ek sath ye tag assign ho jayega (e.g. VIP Customer, Lead 2026).
                    </div>
                  </div>
                </div>
                <span className="badge bg-white text-secondary border small">Batch Tagging</span>
              </div>

              <div className="input-group input-group-sm mb-2">
                <span className="input-group-text bg-white text-muted"><i className="bi bi-tag"></i></span>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Diwali Festival 2026, VIP Customer, New Leads..."
                  value={batchTag}
                  onChange={(e) => setBatchTag(e.target.value)}
                />
                {batchTag && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setBatchTag('')}
                  >
                    <i className="bi bi-x"></i>
                  </button>
                )}
              </div>

              {availableTags && availableTags.length > 0 && (
                <div className="d-flex align-items-center flex-wrap gap-1 mt-1">
                  <span className="text-muted small me-1" style={{ fontSize: '0.75rem' }}>Quick select:</span>
                  {availableTags.map(t => {
                    const isSelected = batchTag.includes(t.name);
                    return (
                      <button
                        key={t.id || t.name}
                        type="button"
                        className={`btn btn-sm py-0 px-2 rounded-pill ${isSelected ? 'btn-success text-white' : 'btn-outline-secondary bg-white'}`}
                        style={{ fontSize: '0.75rem' }}
                        onClick={() => {
                          if (!batchTag) {
                            setBatchTag(t.name);
                          } else if (!batchTag.includes(t.name)) {
                            setBatchTag(`${batchTag}, ${t.name}`);
                          }
                        }}
                      >
                        {isSelected ? '✓ ' : '+ '}{t.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compliance Confirmation Checkbox */}
            <div className="p-3 bg-light rounded-3 border mb-4">
              <div className="d-flex align-items-center gap-2 mb-1">
                <i className="bi bi-shield-check text-success fs-5"></i>
                <span className="fw-bold text-dark">Verifiable WhatsApp Consent Check</span>
              </div>
              <p className="text-muted small mb-2">
                Under WhatsApp Business Platform policies, marketing broadcasts may only be sent to customers who explicitly opted in. 
                Any row where consent is explicitly rejected or whose previous unsubscribe record exists in your workspace will be automatically protected and skipped.
              </p>
              <div className="form-check">
                <input 
                  className="form-check-input" 
                  type="checkbox" 
                  id="consentCheckConfirm" 
                  defaultChecked 
                  required 
                />
                <label className="form-check-label small fw-semibold" htmlFor="consentCheckConfirm">
                  I confirm that our business holds auditable marketing opt-in records for these imported customers.
                </label>
              </div>
            </div>

            <div className="d-flex justify-content-between align-items-center">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn btn-outline-secondary rounded-3 px-4 fw-semibold"
              >
                ← Back
              </button>
              <button 
                type="button"
                onClick={handleCreateImportJob} 
                disabled={loading} 
                className="em-btn-next"
              >
                {loading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                    <span>Starting Background Worker...</span>
                  </>
                ) : (
                  <>
                    <i className="bi bi-cloud-arrow-up"></i>
                    <span>Queue Background Import & Verify</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Live Progress & Results */}
        {step === 3 && importResult && (
          <div className="em-card">
            <div className="em-card-header">
              {importResult.status === 'processing' || importResult.status === 'pending' ? (
                <h2 className="em-card-title text-primary d-flex align-items-center gap-2">
                  <span className="spinner-border spinner-border-sm text-primary" role="status"></span>
                  {importResult.status === 'pending' ? 'Import Queued in Background...' : 'Import Processing in Background...'}
                </h2>
              ) : importResult.status === 'failed' ? (
                <h2 className="em-card-title text-danger d-flex align-items-center gap-2">
                  <i className="bi bi-x-circle-fill"></i>
                  Import Failed
                </h2>
              ) : importResult.status === 'cancelled' ? (
                <h2 className="em-card-title text-secondary d-flex align-items-center gap-2">
                  <i className="bi bi-slash-circle"></i>
                  Import Cancelled
                </h2>
              ) : (
                <h2 className="em-card-title text-success d-flex align-items-center gap-2">
                  <i className="bi bi-check-circle-fill"></i>
                  Import Completed Successfully
                </h2>
              )}

              <div className="d-flex align-items-center gap-2">
                {importResult.status === 'failed' && (
                  <button
                    type="button"
                    onClick={() => handleRetryJob(importResult.id || importResult.jobId)}
                    className="btn btn-sm btn-outline-danger"
                  >
                    <i className="bi bi-arrow-repeat me-1"></i> Retry Import
                  </button>
                )}
                {(importResult.status === 'processing' || importResult.status === 'pending') && (
                  <button
                    type="button"
                    onClick={() => handleCancelJob(importResult.id || importResult.jobId)}
                    className="btn btn-sm btn-outline-secondary"
                  >
                    <i className="bi bi-x-circle me-1"></i> Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Background Live Progress Bar */}
            {(importResult.status === 'processing' || importResult.status === 'pending') && (
              <div className="mb-4 p-3 bg-light rounded-3 border">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="fw-semibold text-dark small">
                    Processing Contacts in Batches of 500: {importResult.processed_rows || importResult.processedRows || 0} / {importResult.total_rows || importResult.totalRows || 0} rows
                  </span>
                  <span className="badge bg-primary text-white">
                    {Math.min(100, Math.round(((importResult.processed_rows || importResult.processedRows || 0) / (importResult.total_rows || importResult.totalRows || 1)) * 100))}%
                  </span>
                </div>
                <div className="progress" style={{ height: '10px', borderRadius: '6px' }}>
                  <div
                    className="progress-bar progress-bar-striped progress-bar-animated bg-success"
                    role="progressbar"
                    style={{
                      width: `${Math.min(100, Math.round(((importResult.processed_rows || importResult.processedRows || 0) / (importResult.total_rows || importResult.totalRows || 1)) * 100))}%`
                    }}
                  ></div>
                </div>
                <div className="text-muted small mt-2 d-flex align-items-center gap-1">
                  <i className="bi bi-info-circle text-primary"></i>
                  <span>Aap is page par reh sakte hain ya doosre tab par jaa sakte hain — contacts background me aaram se securely save ho rahe hain. Browser band hone par bhi processing continue rahegi.</span>
                </div>
              </div>
            )}
            
            <div className="row g-3 text-center mb-4">
              <div className="col-4">
                <div className="p-3 border rounded-3 bg-light">
                  <div className="text-muted small">Total Rows</div>
                  <div className="fs-3 fw-bold text-dark">{importResult.total_rows || importResult.totalRows || 0}</div>
                </div>
              </div>
              <div className="col-4">
                <div className="p-3 border rounded-3 bg-success-subtle">
                  <div className="text-success small fw-semibold">Imported / Updated</div>
                  <div className="fs-3 fw-bold text-success">{importResult.successful_rows ?? importResult.successful ?? 0}</div>
                </div>
              </div>
              <div className="col-4">
                <div className="p-3 border rounded-3 bg-danger-subtle">
                  <div className="text-danger small fw-semibold">Failed / Ineligible</div>
                  <div className="fs-3 fw-bold text-danger">{importResult.failed_rows ?? importResult.failed ?? 0}</div>
                </div>
              </div>
            </div>

            {/* Error Report Download & Audit Table */}
            {((importResult.failed_rows || importResult.failed || 0) > 0 || (importResult.rowReports && importResult.rowReports.length > 0)) && (
              <div className="mt-4 p-3 bg-light rounded-3 border">
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <i className="bi bi-exclamation-triangle-fill text-warning fs-5"></i>
                    <div>
                      <h6 className="fw-bold text-dark mb-0">Audit Report: Skipped & Ineligible Rows</h6>
                      <div className="text-muted small">Review records that were duplicate or missing compliance</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadErrorReport()}
                    className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                  >
                    <i className="bi bi-download"></i>
                    <span>Download Error Report (CSV)</span>
                  </button>
                </div>

                {importResult.rowReports && importResult.rowReports.length > 0 && (
                  <div className="table-responsive bg-white rounded-2 border">
                    <table className="table table-sm cf-table mb-0">
                      <thead>
                        <tr>
                          <th>Row #</th>
                          <th>Phone</th>
                          <th>Status</th>
                          <th>Reason / Compliance Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importResult.rowReports.slice(0, 50).map((r, i) => (
                          <tr key={i}>
                            <td>{r.row_number}</td>
                            <td><code>{r.phone || 'N/A'}</code></td>
                            <td>
                              <span className={`badge ${r.status === 'skipped' ? 'bg-warning text-dark' : 'bg-danger'}`}>
                                {r.status}
                              </span>
                            </td>
                            <td className="text-muted small">{r.error_reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="d-flex justify-content-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setFile(null);
                  setFileKey('');
                  setFileName('');
                  setCsvText('');
                  setImportResult(null);
                }}
                className="btn btn-outline-secondary rounded-3 px-4 fw-semibold"
              >
                Import Another File
              </button>
              <a href="/contacts" className="em-btn-next text-decoration-none">
                <span>View Audience Database</span>
                <i className="bi bi-arrow-right"></i>
              </a>
            </div>
          </div>
        )}

        {/* Past CSV Import Jobs Table */}
        <div className="em-card">
          <div className="em-card-header">
            <div>
              <h2 className="em-card-title">Past Import Jobs Queue</h2>
              <div className="text-muted small mt-1">Audit log of all background imports and worker queue history</div>
            </div>
            <button
              type="button"
              onClick={fetchHistory}
              className="btn btn-sm btn-outline-secondary"
            >
              <i className="bi bi-arrow-clockwise me-1"></i> Refresh History
            </button>
          </div>
          <div className="table-responsive">
            <table className="table cf-table align-middle">
              <thead>
                <tr>
                  <th>File Name</th>
                  <th>Format</th>
                  <th>Batch Tag</th>
                  <th>Total Rows</th>
                  <th>Imported / Updated</th>
                  <th>Failed</th>
                  <th>Status</th>
                  <th>Import Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {importHistory.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="text-center py-4 text-muted">
                      No past imports recorded.
                    </td>
                  </tr>
                ) : (
                  importHistory.map(job => (
                    <tr key={job.id}>
                      <td>
                        <i className={`bi ${job.file_type === 'xlsx' ? 'bi-file-earmark-excel text-success' : 'bi-file-earmark-text text-primary'} me-2 fs-6`}></i>
                        <span className="fw-semibold text-dark">{job.file_name}</span>
                      </td>
                      <td>
                        <span className="badge bg-light text-secondary border uppercase">
                          {job.file_type ? job.file_type.toUpperCase() : 'CSV'}
                        </span>
                      </td>
                      <td>
                        {job.options?.batchTag ? (
                          <span className="badge bg-primary-subtle text-primary border border-primary-subtle d-inline-flex align-items-center gap-1">
                            <i className="bi bi-tag-fill" style={{ fontSize: '10px' }}></i>
                            <span>{job.options.batchTag}</span>
                          </span>
                        ) : (
                          <span className="text-muted small">No tag</span>
                        )}
                      </td>
                      <td>{Number(job.total_rows || 0).toLocaleString()}</td>
                      <td className="text-success fw-bold">{Number(job.successful_rows || 0).toLocaleString()}</td>
                      <td className="text-danger fw-bold">{Number(job.failed_rows || 0).toLocaleString()}</td>
                      <td>
                        {job.status === 'processing' ? (
                          <span className="badge bg-primary d-inline-flex align-items-center gap-1">
                            <span className="spinner-border spinner-border-sm" style={{ width: '10px', height: '10px' }} role="status"></span>
                            Processing ({job.processed_rows || 0}/{job.total_rows})
                          </span>
                        ) : job.status === 'pending' ? (
                          <span className="badge bg-secondary d-inline-flex align-items-center gap-1">
                            <i className="bi bi-clock"></i> Queued
                          </span>
                        ) : job.status === 'completed' ? (
                          <span className="badge bg-success">Completed</span>
                        ) : job.status === 'cancelled' ? (
                          <span className="badge bg-secondary">Cancelled</span>
                        ) : (
                          <span className="badge bg-danger">Failed</span>
                        )}
                      </td>
                      <td className="text-muted small">
                        {new Date(job.created_at).toLocaleString()}
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditTag(job)}
                            className="btn btn-sm btn-outline-secondary p-1"
                            title="Change / Assign Tag to this Import"
                          >
                            <i className="bi bi-tag"></i>
                          </button>
                          {Number(job.failed_rows || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => handleDownloadErrorReport(job.id)}
                              className="btn btn-sm btn-outline-danger p-1"
                              title="Download Error Report CSV"
                            >
                              <i className="bi bi-download"></i>
                            </button>
                          )}
                          {job.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => handleRetryJob(job.id)}
                              className="btn btn-sm btn-outline-primary p-1"
                              title="Retry Import"
                            >
                              <i className="bi bi-arrow-repeat"></i>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTargetJob(job);
                                setAlsoDeleteContacts(false);
                              }}
                              className="btn btn-sm btn-outline-danger p-1"
                              title="Delete Import Job & Records"
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Change Tag Modal */}
        {editTagTargetJob && (
          <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header border-bottom">
                  <h5 className="modal-title fw-bold text-dark d-flex align-items-center gap-2">
                    <i className="bi bi-tag-fill text-primary"></i>
                    <span>Change Past Import Tag</span>
                  </h5>
                  <button
                    type="button"
                    className="btn-close"
                    disabled={updatingTag}
                    onClick={() => setEditTagTargetJob(null)}
                  ></button>
                </div>
                <div className="modal-body p-4">
                  <div className="p-3 bg-light rounded-3 mb-3 small border">
                    <div><strong>File Name:</strong> {editTagTargetJob.file_name}</div>
                    <div><strong>Current Tag:</strong> <span className="badge bg-secondary ms-1">{editTagTargetJob.options?.batchTag || 'None'}</span></div>
                    <div><strong>Total Contacts:</strong> {Number(editTagTargetJob.successful_rows || editTagTargetJob.total_rows || 0).toLocaleString()}</div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Naya Tag Select Karein ya Type Karein</label>
                    <input
                      type="text"
                      className="form-control mb-2"
                      placeholder="e.g. Festive_Offer, High_Value, November_Leads"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      autoFocus
                    />

                    {availableTags && availableTags.length > 0 && (
                      <div>
                        <div className="text-muted small mb-1">Existing Tags (Click to select):</div>
                        <div className="d-flex flex-wrap gap-1">
                          {availableTags.slice(0, 15).map(t => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setNewTagInput(t.name)}
                              className={`badge border text-decoration-none ${newTagInput.toLowerCase() === t.name.toLowerCase() ? 'bg-primary text-white border-primary' : 'bg-light text-dark border-secondary-subtle'}`}
                              style={{ cursor: 'pointer' }}
                            >
                              {t.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="form-check p-3 bg-light rounded-3 border">
                    <input
                      className="form-check-input ms-0 me-2"
                      type="checkbox"
                      id="replaceOldTagCheck"
                      checked={replaceOldTag}
                      onChange={(e) => setReplaceOldTag(e.target.checked)}
                    />
                    <label className="form-check-label small fw-semibold text-dark" htmlFor="replaceOldTagCheck">
                      Purane tag ko naye tag se Replace karein
                    </label>
                    <div className="text-muted small mt-1 ms-4">
                      Agar checked rahega, toh is file ke sabhi contacts se purana tag hatkar naya tag apply ho jayega.
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top bg-light">
                  <button
                    type="button"
                    className="btn btn-secondary px-3"
                    disabled={updatingTag}
                    onClick={() => setEditTagTargetJob(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary px-4 fw-semibold"
                    disabled={updatingTag || !newTagInput.trim()}
                    onClick={confirmUpdateTag}
                  >
                    {updatingTag ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                        Updating Tags...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-check2-circle me-1"></i>
                        Save & Update Tag
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTargetJob && (
          <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
                <div className="modal-header border-bottom">
                  <h5 className="modal-title fw-bold text-danger d-flex align-items-center gap-2">
                    <i className="bi bi-trash-fill"></i>
                    <span>Delete Import Job</span>
                  </h5>
                  <button
                    type="button"
                    className="btn-close"
                    disabled={deleting}
                    onClick={() => setDeleteTargetJob(null)}
                  ></button>
                </div>
                <div className="modal-body p-4">
                  <p className="mb-3 text-dark">
                    Are you sure you want to delete this imported file and its audit history?
                  </p>
                  <div className="p-3 bg-light rounded-3 mb-3 small border">
                    <div><strong>File Name:</strong> {deleteTargetJob.file_name}</div>
                    <div><strong>Total Rows:</strong> {Number(deleteTargetJob.total_rows || 0).toLocaleString()}</div>
                    <div><strong>Imported / Updated:</strong> {Number(deleteTargetJob.successful_rows || 0).toLocaleString()}</div>
                    <div><strong>Upload Date:</strong> {new Date(deleteTargetJob.created_at).toLocaleString()}</div>
                  </div>

                  <div className="form-check p-3 bg-danger-subtle rounded-3 border border-danger-subtle">
                    <input
                      className="form-check-input ms-0 me-2"
                      type="checkbox"
                      id="alsoDeleteContactsCheck"
                      checked={alsoDeleteContacts}
                      onChange={(e) => setAlsoDeleteContacts(e.target.checked)}
                    />
                    <label className="form-check-label small fw-semibold text-danger" htmlFor="alsoDeleteContactsCheck">
                      Also permanently delete contacts imported from this file
                    </label>
                    <div className="text-muted small mt-1 ms-4">
                      If checked, all contacts added from this Excel/CSV file will be permanently deleted from the CRM.
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top bg-light">
                  <button
                    type="button"
                    className="btn btn-secondary px-3"
                    disabled={deleting}
                    onClick={() => setDeleteTargetJob(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger px-4 fw-semibold"
                    disabled={deleting}
                    onClick={confirmDeleteJob}
                  >
                    {deleting ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                        Deleting...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-trash me-1"></i>
                        Confirm Delete
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
