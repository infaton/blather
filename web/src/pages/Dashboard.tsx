import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

interface Stats {
  projects: number;
  worlds: number;
  memoryEpisodes: number;
  codeRuns: number;
}

function when(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return iso;
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return iso.slice(0, 10);
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats>({ projects: 0, worlds: 0, memoryEpisodes: 0, codeRuns: 0 });
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [recentActivity, setRecentActivity] = useState<Array<{ type: string; title: string; time: string }>>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/stats').then((response) => response.json()),
      fetch('/api/activity').then((response) => response.json()),
    ]).then(([nextStats, activity]) => {
      setStats(nextStats);
      setRecentActivity((activity as Array<{ type: string; title: string; at: string }>).map((item) => ({
        type: item.type,
        title: item.title,
        time: when(item.at),
      })));
      setConnected(true);
    }).catch(() => {
      setConnected(false);
    }).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="empty-state"><div className="empty-state-icon">⏳</div>Loading dashboard...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">{connected ? 'Counts from the notebook on this machine' : 'Local server is off. Start it with blather dev'}</p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon projects">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          </div>
          <div className="stat-value mono">{stats.projects}</div>
          <div className="stat-label">Projects</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon worlds">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/></svg>
          </div>
          <div className="stat-value mono">{stats.worlds}</div>
          <div className="stat-label">World Runs</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon memory">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5"/><polyline points="14 2 14 8 20 8"/></svg>
          </div>
          <div className="stat-value mono">{stats.memoryEpisodes}</div>
          <div className="stat-label">Memory Episodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon code">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
          </div>
          <div className="stat-value mono">{stats.codeRuns}</div>
          <div className="stat-label">Code Mode Runs</div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 16, fontSize: 16, fontWeight: 600 }}>Recent Activity</h3>
        {recentActivity.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📭</div>
            <div className="empty-state-title">No recent activity</div>
            <p className="empty-state-desc">Activity will appear here as you use the platform</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {recentActivity.map((activity, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-sm)' }}>
                <span className={`badge ${activity.type === 'project' ? 'badge-info' : activity.type === 'world' ? 'badge-warning' : activity.type === 'memory' ? 'badge-success' : 'badge-info'}`}>
                  {activity.type.toUpperCase()}
                </span>
                <span style={{ flex: 1 }}>{activity.title}</span>
                <span className="mono" style={{ color: 'var(--text-secondary)' }}>{activity.time}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h3 style={{ marginBottom: 16, fontSize: 16, fontWeight: 600 }}>Quick Actions</h3>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link className="btn btn-primary" to="/projects">Projects</Link>
          <Link className="btn btn-secondary" to="/worlds">World runs</Link>
          <Link className="btn btn-secondary" to="/code-mode">Code Mode</Link>
          <Link className="btn btn-secondary" to="/memory">Memory</Link>
        </div>
      </div>
    </div>
  );
}