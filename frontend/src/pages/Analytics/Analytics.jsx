import React, { useState, useEffect } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../../services/api';
import AiwavoHeader from '../../components/AiwavoHeader';
import OverviewTab from './tabs/OverviewTab';
import CampaignsTab from './tabs/CampaignsTab';
import MessagesTab from './tabs/MessagesTab';
import TemplatesTab from './tabs/TemplatesTab';
import '../../styles/analytics.css';

export default function Analytics() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [activeTab, setActiveTab] = useState('overview');
  const [timeRange, setTimeRange] = useState('Last 7 Days');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  const [dashboardStats, setDashboardStats] = useState(null);
  const [campaignsData, setCampaignsData] = useState(null);
  const [messagesData, setMessagesData] = useState(null);
  const [templatesData, setTemplatesData] = useState(null);

  // Campaign Send Activity Viewer
  const [selectedActivityCampaign, setSelectedActivityCampaign] = useState('');
  const [activityDetail, setActivityDetail] = useState(null);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const loadAllData = async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      setLoading(true);

      const [dashRes, campRes, msgRes, tplRes] = await Promise.allSettled([
        api.get('/analytics/dashboard', { params: { timeRange } }),
        api.get('/analytics/campaigns', { params: { timeRange } }),
        api.get('/analytics/messages', { params: { timeRange } }),
        api.get('/analytics/templates')
      ]);

      if (dashRes.status === 'fulfilled' && dashRes.value.data?.success) {
        setDashboardStats(dashRes.value.data.data);
      }
      if (campRes.status === 'fulfilled' && campRes.value.data?.success) {
        setCampaignsData(campRes.value.data.data);
      }
      if (msgRes.status === 'fulfilled' && msgRes.value.data?.success) {
        setMessagesData(msgRes.value.data.data);
      }
      if (tplRes.status === 'fulfilled' && tplRes.value.data?.success) {
        setTemplatesData(tplRes.value.data.data);
      }

      if (isManual) {
        showToast('success', 'Analytics data refreshed from database.');
      }
    } catch (err) {
      console.error('[Analytics] Error fetching analytics data:', err);
      showToast('danger', 'Failed to fetch analytics from database.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [timeRange]);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const res = await api.get('/analytics/export', {
        params: { timeRange },
        responseType: 'blob'
      });

      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      const dateStr = new Date().toISOString().slice(0, 10);
      link.setAttribute('download', `analytics_report_${dateStr}.csv`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);

      showToast('success', 'Analytics report exported successfully.');
    } catch (err) {
      console.error('[Analytics] Export failed:', err);
      showToast('danger', 'Failed to export analytics report.');
    } finally {
      setExporting(false);
    }
  };

  const handleSelectActivityCampaign = async (hashId) => {
    setSelectedActivityCampaign(hashId);
    if (!hashId) {
      setActivityDetail(null);
      return;
    }
    try {
      setLoadingActivity(true);
      const res = await api.get(`/campaigns/${hashId}`);
      if (res.data?.success && res.data.data) {
        setActivityDetail(res.data.data);
      } else {
        setActivityDetail(null);
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to load campaign send activity.');
      setActivityDetail(null);
    } finally {
      setLoadingActivity(false);
    }
  };

  const campSummary = campaignsData?.summary || {};
  const totalCampaignsCount = Number(dashboardStats?.kpis?.totalCampaigns ?? campSummary.totalCampaigns ?? 0);
  const totalRecipientsCount = Number(dashboardStats?.kpis?.totalRecipients ?? campSummary.totalRecipients ?? 0);
  const totalSent = Number(dashboardStats?.kpis?.messagesSent ?? campSummary.totalSent ?? 0);
  const totalDelivered = Number(dashboardStats?.kpis?.deliveredMessages ?? dashboardStats?.kpis?.delivered ?? campSummary.totalDelivered ?? 0);
  const totalRead = Number(dashboardStats?.kpis?.readMessages ?? dashboardStats?.kpis?.read ?? campSummary.totalRead ?? 0);
  const totalFailed = Number(dashboardStats?.kpis?.failedMessages ?? dashboardStats?.kpis?.failed ?? campSummary.totalFailed ?? 0);
  const deliveryRate = Number(dashboardStats?.kpis?.deliveryRate ?? campSummary.avgDeliveryRate ?? 0);
  const readRate = Number(dashboardStats?.kpis?.readRate ?? campSummary.avgReadRate ?? 0);
  const campaignOptions = campaignsData?.campaigns || [];

  return (
    <div>
      <AiwavoHeader
        title="Analytics & Performance"
        subtitle="Track real-time delivery rates, message volume, and WhatsApp campaign performance"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mc-page-container anx-page-container">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm d-flex align-items-center gap-2 mb-3`}
            role="alert"
          >
            <i className={`bi ${toastMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-info-circle-fill text-danger'} fs-5`}></i>
            <span className="small">{toastMsg.text}</span>
            <button type="button" className="btn-close" onClick={() => setToastMsg(null)} aria-label="Close"></button>
          </div>
        )}

        {/* Top Hero Banner matching Marketing Campaigns / Lead Manager / Media Library */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <div className="mc-hero-icon">
              <i className="bi bi-graph-up-arrow"></i>
            </div>
            <div>
              <h1 className="mc-hero-title">Analytics &amp; Performance</h1>
              <p className="mc-hero-subtitle">
                Track real-time delivery rates, message volume, and WhatsApp campaign performance.
              </p>
            </div>
          </div>

          <div className="cg-hero-actions">
            <div className="mc-filter-select-wrap anx-hero-select-wrap">
              <i className="bi bi-calendar3 mc-filter-icon"></i>
              <select
                className="mc-filter-select"
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                aria-label="Analytics Time Range"
              >
                <option value="Today">Today</option>
                <option value="Last 7 Days">Last 7 Days</option>
                <option value="Last 30 Days">Last 30 Days</option>
                <option value="This Month">This Month</option>
                <option value="All Time">All Time</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => loadAllData(true)}
              disabled={refreshing}
              className="cg-hero-btn-refresh"
              title="Refresh analytics from database"
            >
              <i className={`bi bi-arrow-clockwise ${refreshing ? 'spin' : ''}`}></i>
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className="mc-hero-btn-create"
              title="Export CSV Report"
            >
              {exporting ? (
                <span className="spinner-border spinner-border-sm" role="status"></span>
              ) : (
                <i className="bi bi-download"></i>
              )}
              <span>Export Report</span>
            </button>
          </div>
        </div>

        {/* Analytics 8-Card Summary & Campaign Send Activity Viewer */}
        <div className="mc-card mb-4">
          <div className="mc-card-header mb-3">
            <h2 className="mc-card-title">Analytics</h2>
            <span className="anx-period-pill">
              <i className="bi bi-clock"></i>
              <span>{timeRange}</span>
            </span>
          </div>

          <div className="anx-grid-8">
            <div className="anx-kpi-card anx-kpi-purple">
              <div className="anx-kpi-icon">
                <i className="bi bi-megaphone"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalCampaignsCount.toLocaleString()}</div>
                <div className="anx-kpi-label">Campaigns</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-cyan">
              <div className="anx-kpi-icon">
                <i className="bi bi-people"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalRecipientsCount.toLocaleString()}</div>
                <div className="anx-kpi-label">Recipients</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-indigo">
              <div className="anx-kpi-icon">
                <i className="bi bi-send"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalSent.toLocaleString()}</div>
                <div className="anx-kpi-label">Sent</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-green">
              <div className="anx-kpi-icon">
                <i className="bi bi-check-circle"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalDelivered.toLocaleString()}</div>
                <div className="anx-kpi-label">Delivered</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-blue">
              <div className="anx-kpi-icon">
                <i className="bi bi-eye"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalRead.toLocaleString()}</div>
                <div className="anx-kpi-label">Read</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-red">
              <div className="anx-kpi-icon">
                <i className="bi bi-x-circle"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{totalFailed.toLocaleString()}</div>
                <div className="anx-kpi-label">Failed</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-teal">
              <div className="anx-kpi-icon">
                <i className="bi bi-graph-up-arrow"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{deliveryRate}%</div>
                <div className="anx-kpi-label">Delivery Rate</div>
              </div>
            </div>

            <div className="anx-kpi-card anx-kpi-orange">
              <div className="anx-kpi-icon">
                <i className="bi bi-percent"></i>
              </div>
              <div className="anx-kpi-text">
                <div className="anx-kpi-val">{readRate}%</div>
                <div className="anx-kpi-label">Read Rate</div>
              </div>
            </div>
          </div>

          {/* View a campaign's send activity selector */}
          <div className="pt-1">
            <label className="form-label small fw-semibold text-dark mb-2 d-block">
              View a campaign&apos;s send activity
            </label>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <select
                className="form-select anx-campaign-select"
                value={selectedActivityCampaign}
                onChange={(e) => handleSelectActivityCampaign(e.target.value)}
              >
                <option value="">Select a campaign</option>
                {campaignOptions.map((c) => {
                  const secureId = c.hash_id || String(c.id);
                  return (
                    <option key={c.id} value={secureId}>
                      {c.name} ({c.sent || 0} sent)
                    </option>
                  );
                })}
              </select>

              {selectedActivityCampaign && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  style={{ borderRadius: '9px', padding: '0.48rem 0.85rem' }}
                  onClick={() => handleSelectActivityCampaign('')}
                >
                  <i className="bi bi-x-lg me-1"></i>Clear
                </button>
              )}

              {activityDetail?.campaign && (
                <Link
                  to={`/campaigns/${activityDetail.campaign.hash_id || selectedActivityCampaign}`}
                  className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '9px', padding: '0.48rem 0.9rem' }}
                >
                  <span>Open Full Report</span>
                  <i className="bi bi-box-arrow-up-right"></i>
                </Link>
              )}
            </div>

            {loadingActivity && (
              <div className="text-muted small mt-3 d-flex align-items-center gap-2">
                <span className="spinner-border spinner-border-sm text-success"></span>
                <span>Loading campaign send activity...</span>
              </div>
            )}

            {!loadingActivity && activityDetail && (
              <div className="anx-activity-panel">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                  <div className="small fw-bold text-dark">
                    <i className="bi bi-broadcast text-success me-2"></i>
                    {activityDetail.campaign?.name} — Send Activity ({(activityDetail.recipients || []).length} recipients)
                  </div>
                  <div className="d-flex flex-wrap gap-2 small">
                    <span className="badge bg-white text-dark border px-2 py-1">
                      Sent: {activityDetail.campaign?.sent_count || 0}
                    </span>
                    <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                      Delivered: {activityDetail.campaign?.delivered_count || 0}
                    </span>
                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1">
                      Read: {activityDetail.campaign?.read_count || 0}
                    </span>
                    <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1">
                      Failed: {activityDetail.campaign?.failed_count || 0}
                    </span>
                  </div>
                </div>

                <div className="table-responsive anx-activity-table-wrap">
                  <table className="table analytics-table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Contact</th>
                        <th>Phone</th>
                        <th>Status</th>
                        <th>Sent At</th>
                        <th>Delivered At</th>
                        <th>Read At</th>
                        <th>Note / Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(activityDetail.recipients || []).length === 0 ? (
                        <tr>
                          <td colSpan="7" className="text-center py-4 text-muted small">
                            No recipient logs recorded for this campaign yet.
                          </td>
                        </tr>
                      ) : (
                        (activityDetail.recipients || []).slice(0, 100).map((rec) => {
                          const st = String(rec.status || 'pending').toLowerCase();
                          const badgeCls =
                            st === 'read' || st === 'delivered'
                              ? 'completed'
                              : st === 'failed'
                                ? 'failed'
                                : 'running';
                          return (
                            <tr key={rec.id || rec.phone}>
                              <td className="fw-semibold text-dark">{rec.contact_name || rec.name || 'Customer'}</td>
                              <td className="font-monospace small">{rec.phone}</td>
                              <td>
                                <span className={`analytics-badge-status ${badgeCls}`}>
                                  {st}
                                </span>
                              </td>
                              <td className="small text-muted">{rec.sent_at ? new Date(rec.sent_at).toLocaleString() : '—'}</td>
                              <td className="small text-success">{rec.delivered_at ? new Date(rec.delivered_at).toLocaleString() : '—'}</td>
                              <td className="small text-primary">{rec.read_at ? new Date(rec.read_at).toLocaleString() : '—'}</td>
                              <td className="small text-danger" style={{ maxWidth: '220px' }}>
                                {rec.error_message || rec.failed_reason || rec.skip_reason || '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Tabbed Analytics Container */}
        <div className="mc-card">
          <div className="mc-card-header pb-3 border-bottom mb-4">
            <h2 className="mc-card-title">
              {activeTab === 'overview' && 'Performance Overview'}
              {activeTab === 'campaigns' && `Campaign Analytics (${campaignsData?.campaigns?.length || 0})`}
              {activeTab === 'messages' && '24-Hour Message Volume & Peak Hours'}
              {activeTab === 'templates' && `Template Performance (${templatesData?.templates?.length || 0})`}
            </h2>

            {/* Unified Pill Tab Switcher */}
            <div className="analytics-nav-tabs">
              <button
                type="button"
                className={`analytics-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                <i className="bi bi-speedometer2"></i>
                <span>Overview</span>
              </button>

              <button
                type="button"
                className={`analytics-tab-btn ${activeTab === 'campaigns' ? 'active' : ''}`}
                onClick={() => setActiveTab('campaigns')}
              >
                <i className="bi bi-send"></i>
                <span>Campaigns</span>
              </button>

              <button
                type="button"
                className={`analytics-tab-btn ${activeTab === 'messages' ? 'active' : ''}`}
                onClick={() => setActiveTab('messages')}
              >
                <i className="bi bi-clock-history"></i>
                <span>Activity</span>
              </button>

              <button
                type="button"
                className={`analytics-tab-btn ${activeTab === 'templates' ? 'active' : ''}`}
                onClick={() => setActiveTab('templates')}
              >
                <i className="bi bi-file-earmark-text"></i>
                <span>Templates</span>
              </button>
            </div>
          </div>

          {/* Tab Content Display */}
          <div>
            {activeTab === 'overview' && (
              <OverviewTab stats={dashboardStats} loading={loading} />
            )}

            {activeTab === 'campaigns' && (
              <CampaignsTab campaignsData={campaignsData} loading={loading} />
            )}

            {activeTab === 'messages' && (
              <MessagesTab messagesData={messagesData} loading={loading} />
            )}

            {activeTab === 'templates' && (
              <TemplatesTab templatesData={templatesData} loading={loading} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
