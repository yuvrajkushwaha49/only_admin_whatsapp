import React, { useState, useEffect } from 'react';
import api from '../services/api';
import '../styles/dashboard.css';

export default function ExportContacts() {
    const [groups, setGroups] = useState([]);
    const [tags, setTags] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState('all');
    const [selectedTag, setSelectedTag] = useState('all');
    const [matchingCount, setMatchingCount] = useState(null);
    const [loadingCount, setLoadingCount] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [toastMsg, setToastMsg] = useState(null);

    const showToast = (type, text) => {
        setToastMsg({ type, text });
        setTimeout(() => {
            setToastMsg(null);
        }, 4000);
    };

    useEffect(() => {
        loadFilterOptions();
    }, []);

    useEffect(() => {
        loadMatchingCount();
    }, [selectedGroup, selectedTag]);

    const loadFilterOptions = async () => {
        try {
            const [groupsRes, tagsRes] = await Promise.all([
                api.get('/contact-groups'),
                api.get('/contacts/tags'),
            ]);
            setGroups(groupsRes.data?.data || []);
            setTags(tagsRes.data?.data || []);
        } catch (err) {
            console.error('Failed to load export filter options:', err);
        }
    };

    const loadMatchingCount = async () => {
        try {
            setLoadingCount(true);
            const params = {};
            if (selectedGroup !== 'all') params.groupId = selectedGroup;
            if (selectedTag !== 'all') params.tagId = selectedTag;

            const res = await api.get('/contacts/export/count', { params });
            setMatchingCount(res.data?.count ?? 0);
        } catch (err) {
            console.error('Failed to load matching contact count:', err);
        } finally {
            setLoadingCount(false);
        }
    };

    const handleExport = async () => {
        if (!loadingCount && matchingCount === 0) {
            showToast('warning', 'No contacts match the selected filters.');
            return;
        }

        try {
            setExporting(true);
            const params = { format: 'csv' };
            if (selectedGroup !== 'all') params.groupId = selectedGroup;
            if (selectedTag !== 'all') params.tagId = selectedTag;

            const res = await api.get('/contacts/export', {
                params,
                responseType: 'blob',
            });

            const dateStr = new Date().toISOString().slice(0, 10);
            const filename = `contacts_export_${dateStr}.csv`;
            const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', filename);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            const countText = matchingCount !== null ? `${matchingCount} ` : '';
            showToast('success', `Successfully exported ${countText}contacts as CSV.`);
        } catch (err) {
            console.error('Failed to export contacts:', err);
            showToast('danger', 'Failed to export contacts. Please try again or verify filters.');
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="container-fluid py-3 px-2 px-md-3 cg2-viewport">
            {toastMsg && (
                <div
                    className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm position-fixed top-0 end-0 m-3`}
                    role="alert"
                    style={{ maxWidth: '420px', zIndex: 1080 }}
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

            <div className="row g-3 align-items-start">
                {/* Left Column: Export Contacts Card */}
                <div className="col-12 col-lg-8">
                    <div className="cg2-card">
                        <h4 className="cg2-title mb-3">Export Contacts</h4>

                        <div className="row g-3">
                            <div className="col-12 col-md-6">
                                <label
                                    htmlFor="export-group-select"
                                    className="imp-v2-field-label"
                                >
                                    Group (optional)
                                </label>
                                <select
                                    id="export-group-select"
                                    className="form-select"
                                    style={{
                                        borderRadius: '8px',
                                        border: '1px solid #d1d5db',
                                        padding: '0.625rem 2.25rem 0.625rem 0.875rem',
                                        fontSize: '0.9375rem',
                                        color: '#1e293b',
                                    }}
                                    value={selectedGroup}
                                    onChange={(e) => setSelectedGroup(e.target.value)}
                                >
                                    <option value="all">All Groups</option>
                                    {groups.map((g) => (
                                        <option key={g.id} value={g.id}>
                                            {g.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="col-12 col-md-6">
                                <label
                                    htmlFor="export-tag-select"
                                    className="imp-v2-field-label"
                                >
                                    Tag (optional)
                                </label>
                                <select
                                    id="export-tag-select"
                                    className="form-select"
                                    style={{
                                        borderRadius: '8px',
                                        border: '1px solid #d1d5db',
                                        padding: '0.625rem 2.25rem 0.625rem 0.875rem',
                                        fontSize: '0.9375rem',
                                        color: '#1e293b',
                                    }}
                                    value={selectedTag}
                                    onChange={(e) => setSelectedTag(e.target.value)}
                                >
                                    <option value="all">All Tags</option>
                                    {tags.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="mt-4 d-flex align-items-center gap-3 flex-wrap">
                            <button
                                type="button"
                                className="btn d-inline-flex align-items-center gap-2"
                                style={{
                                    backgroundColor: '#1cc861',
                                    borderColor: '#1cc861',
                                    color: '#ffffff',
                                    fontWeight: 600,
                                    fontSize: '0.9375rem',
                                    padding: '0.6rem 1.25rem',
                                    borderRadius: '8px',
                                    boxShadow: '0 4px 10px rgba(28, 200, 97, 0.25)',
                                }}
                                onClick={handleExport}
                                disabled={exporting}
                            >
                                {exporting ? (
                                    <>
                                        <span
                                            className="spinner-border spinner-border-sm"
                                            role="status"
                                            aria-hidden="true"
                                        />
                                        Exporting...
                                    </>
                                ) : (
                                    <>
                                        <i className="bi bi-download" />
                                        Export CSV
                                    </>
                                )}
                            </button>

                            {matchingCount !== null && !loadingCount && (
                                <span className="text-muted" style={{ fontSize: '0.85rem' }}>
                                    {matchingCount.toLocaleString()} matching{' '}
                                    {matchingCount === 1 ? 'contact' : 'contacts'}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Right Column: About this export Guide Card */}
                <div className="col-12 col-lg-4">
                    <div className="wa-conn-guide-card">
                        <div className="wa-conn-guide-header">
                            <i className="bi bi-info-circle" />
                            <h5 className="wa-conn-guide-title">About this export</h5>
                        </div>

                        <p className="wa-conn-guide-text">
                            Downloads your contacts as a CSV file. Leave both filters on “All” to
                            export everything, or narrow the file down to a single group, a single
                            tag, or both at once.
                        </p>

                        <div className="wa-conn-guide-section">
                            <h6>What&apos;s in the file</h6>
                            <p>
                                Four columns — Name, Phone, Group and Tags — sorted by name. A
                                contact with several tags gets them all in one cell, separated by
                                semicolons.
                            </p>
                        </div>

                        <div className="wa-conn-guide-section">
                            <h6>Opted-out contacts are included</h6>
                            <p>
                                This is a record of every contact matching your filters, including
                                people who have opted out. It is not a ready-to-send list — check
                                consent before messaging anyone from it.
                            </p>
                        </div>

                        <div className="wa-conn-guide-section">
                            <h6>It does not round-trip</h6>
                            <p>
                                Import CSV only reads the name and phone columns, so re-importing
                                this file recreates the contacts but not their group or tag
                                assignments. Reassign those after importing.
                            </p>
                        </div>

                        <div className="wa-conn-guide-section">
                            <h6>You only export what you can see</h6>
                            <p>
                                Admins export the whole company. Team leads and members export
                                their own team’s contacts only. Every export is written to the
                                audit log.
                            </p>
                        </div>

                        <div className="wa-conn-callout">
                            Exports open cleanly in Excel, Numbers and Google Sheets. Keep the
                            file somewhere safe — it contains your customers’ phone numbers.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
