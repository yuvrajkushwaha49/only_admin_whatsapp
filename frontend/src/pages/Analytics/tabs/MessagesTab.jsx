import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';

export default function MessagesTab({ messagesData, loading }) {
  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-success" role="status"></div>
        <div className="text-secondary small mt-2">Loading message activity metrics...</div>
      </div>
    );
  }

  const hourly = messagesData?.hourlyActivity || [];
  const inboundCount = messagesData?.inboundCount || 0;
  const outboundCount = messagesData?.outboundCount || 0;
  const readCount = messagesData?.readCount || 0;
  const failedCount = messagesData?.failedCount || 0;
  const totalVolume = inboundCount + outboundCount;

  return (
    <div>
      {/* 4 Unified Stats Cards */}
      <div className="mc-stats-grid mb-4">
        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-green">
            <i className="bi bi-send-fill"></i>
          </div>
          <div>
            <div className="mc-stat-label">Outbound Messages</div>
            <div className="mc-stat-value">{outboundCount.toLocaleString()}</div>
            <div className="small text-muted mt-1">{totalVolume > 0 ? Math.round((outboundCount / totalVolume) * 100) : 0}% of traffic</div>
          </div>
        </div>

        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-blue">
            <i className="bi bi-reply-fill"></i>
          </div>
          <div>
            <div className="mc-stat-label">Inbound Replies</div>
            <div className="mc-stat-value">{inboundCount.toLocaleString()}</div>
            <div className="small text-muted mt-1">{totalVolume > 0 ? Math.round((inboundCount / totalVolume) * 100) : 0}% response share</div>
          </div>
        </div>

        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap mc-stat-icon-purple">
            <i className="bi bi-check2-all"></i>
          </div>
          <div>
            <div className="mc-stat-label">Read Receipts</div>
            <div className="mc-stat-value">{readCount.toLocaleString()}</div>
            <div className="small text-muted mt-1">{outboundCount > 0 ? Math.round((readCount / outboundCount) * 100) : 0}% confirmed reads</div>
          </div>
        </div>

        <div className="mc-stat-card">
          <div className="mc-stat-icon-wrap" style={{ background: '#fee2e2', color: '#dc2626' }}>
            <i className="bi bi-exclamation-octagon-fill"></i>
          </div>
          <div>
            <div className="mc-stat-label">Failed Dispatches</div>
            <div className="mc-stat-value text-danger">{failedCount.toLocaleString()}</div>
            <div className="small text-muted mt-1">{outboundCount > 0 ? Math.round((failedCount / outboundCount) * 100) : 0}% failure rate</div>
          </div>
        </div>
      </div>

      {/* Hourly Activity Bar Chart */}
      <div className="analytics-chart-box">
        <div className="analytics-chart-header">
          <div>
            <h3 className="analytics-chart-title">
              <span className="anx-chart-icon">
                <i className="bi bi-clock-history"></i>
              </span>
              <span>Peak Engagement Hours (24-Hour Distribution)</span>
            </h3>
            <p className="text-muted small m-0 mt-1">Discover what time of day your audience is most responsive on WhatsApp.</p>
          </div>
          <div className="d-flex align-items-center gap-3 small text-secondary fw-semibold">
            <span className="d-flex align-items-center gap-1">
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#059669', display: 'inline-block' }}></span>
              <span>Outbound</span>
            </span>
            <span className="d-flex align-items-center gap-1">
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0ea5e9', display: 'inline-block' }}></span>
              <span>Inbound</span>
            </span>
          </div>
        </div>

        <div style={{ width: '100%', height: 320 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="hour" tick={{ fill: '#64748b', fontSize: 11 }} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0' }} />
              <Bar dataKey="outbound" name="Outbound" fill="#059669" radius={[3, 3, 0, 0]} stackId="a" />
              <Bar dataKey="inbound" name="Inbound" fill="#0ea5e9" radius={[3, 3, 0, 0]} stackId="a" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
