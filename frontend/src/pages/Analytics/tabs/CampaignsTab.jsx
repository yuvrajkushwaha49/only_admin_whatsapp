import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';

export default function CampaignsTab({ campaignsData, loading }) {
  const [searchTerm, setSearchTerm] = useState('');

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-success" role="status"></div>
        <div className="text-secondary small mt-2">Loading campaign analytics from database...</div>
      </div>
    );
  }

  const campaigns = campaignsData?.campaigns || [];
  const summary = campaignsData?.summary || {};

  const filtered = campaigns.filter(c =>
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (c.templateName && c.templateName.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const chartData = campaigns.slice(0, 8).map(c => ({
    name: c.name.length > 14 ? c.name.slice(0, 14) + '...' : c.name,
    sent: c.sent,
    delivered: c.delivered
  }));

  if (campaigns.length === 0) {
    return (
      <div className="text-center py-5 text-muted">
        <i className="bi bi-send fs-1 text-secondary d-block mb-2"></i>
        <h5 className="fw-bold text-dark">No Campaigns Recorded in Database</h5>
        <p className="small text-secondary mb-3">Send your first WhatsApp broadcast to track real-time delivery and open rates.</p>
        <Link to="/campaigns/new" className="mc-hero-btn-create text-decoration-none">
          <i className="bi bi-plus-lg"></i>
          <span>Create New Campaign</span>
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Unified KPI mini-cards row */}
      <div className="anx-stats-3">
        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-purple">
            <i className="bi bi-broadcast"></i>
          </div>
          <div>
            <div className="mc-stat-label">Campaigns Analyzed</div>
            <div className="mc-stat-value">{summary.totalCampaigns || campaigns.length}</div>
          </div>
        </div>

        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-green">
            <i className="bi bi-check2-all"></i>
          </div>
          <div>
            <div className="mc-stat-label">Average Delivery Rate</div>
            <div className="mc-stat-value text-success">{summary.avgDeliveryRate || 0}%</div>
          </div>
        </div>

        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-blue">
            <i className="bi bi-eye-fill"></i>
          </div>
          <div>
            <div className="mc-stat-label">Average Read Rate</div>
            <div className="mc-stat-value">{summary.avgReadRate || 0}%</div>
          </div>
        </div>
      </div>

      {/* Bar Chart comparing campaigns */}
      {chartData.length > 0 && (
        <div className="analytics-chart-box mb-4">
          <div className="analytics-chart-header">
            <h3 className="analytics-chart-title">
              <span className="anx-chart-icon">
                <i className="bi bi-bar-chart-fill"></i>
              </span>
              <span>Campaign Delivery Comparison</span>
            </h3>
            <div className="d-flex align-items-center gap-3 small text-secondary fw-semibold">
              <span className="d-flex align-items-center gap-1">
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#059669', display: 'inline-block' }}></span>
                <span>Sent</span>
              </span>
              <span className="d-flex align-items-center gap-1">
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#38bdf8', display: 'inline-block' }}></span>
                <span>Delivered</span>
              </span>
            </div>
          </div>

          <div style={{ width: '100%', height: 265 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: -18, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} interval={0} angle={-15} textAnchor="end" tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="sent" name="Sent" fill="#059669" radius={[5, 5, 0, 0]} />
                <Bar dataKey="delivered" name="Delivered" fill="#38bdf8" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Detailed Campaigns Table */}
      <div className="analytics-chart-box">
        <div className="analytics-chart-header">
          <h3 className="analytics-chart-title">
            <span className="anx-chart-icon">
              <i className="bi bi-table"></i>
            </span>
            <span>Campaign Performance Records</span>
          </h3>
          <div className="mc-search-box">
            <i className="bi bi-search mc-search-icon"></i>
            <input
              type="text"
              className="mc-search-input"
              placeholder="Search campaigns..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="table-responsive">
          <table className="table analytics-table align-middle mb-0">
            <thead>
              <tr>
                <th>Campaign Name</th>
                <th>Status</th>
                <th>Recipients</th>
                <th>Sent</th>
                <th>Delivered</th>
                <th>Read</th>
                <th>Delivery Rate</th>
                <th>Read Rate</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-4 text-muted">
                    No campaigns found matching criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link
                        to={`/campaigns/${c.hash_id || c.id}`}
                        className="anx-campaign-link d-block"
                      >
                        {c.name}
                      </Link>
                      <div className="text-muted small mt-1">
                        {c.templateName && <span className="me-2"><i className="bi bi-file-text me-1"></i>{c.templateName}</span>}
                        {c.accountName && <span><i className="bi bi-whatsapp me-1 text-success"></i>{c.accountName}</span>}
                      </div>
                    </td>
                    <td>
                      <span className={`analytics-badge-status ${c.status === 'completed' ? 'completed' : (c.status === 'failed' ? 'failed' : 'running')}`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="fw-semibold">{c.totalRecipients}</td>
                    <td>{c.sent}</td>
                    <td className="text-success fw-semibold">{c.delivered}</td>
                    <td className="text-primary fw-semibold">{c.read}</td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <span className="fw-bold">{c.deliveryRate}%</span>
                        <div style={{ width: 48, height: 6, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, c.deliveryRate)}%`, height: '100%', background: '#10b981' }}></div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <span className="fw-bold">{c.readRate}%</span>
                        <div style={{ width: 48, height: 6, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, c.readRate)}%`, height: '100%', background: '#06b6d4' }}></div>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
