import { useEffect, useState } from 'react';

interface Stats {
  projects: number;
  worlds: number;
  memoryEpisodes: number;
  codeRuns: number;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats>({ projects: 0, worlds: 0, memoryEpisodes: 0, codeRuns: 0 });
  const [loading, setLoading] = useState(true);
  const [recentActivity, setRecentActivity] = useState<Array<{ type: string; title: string; time: string }>>([]);

  useEffect(() => {
    fetchStats();
    fetchActivity();
  }, []);

  const fetchStats = async () => {
    try {
      // In real app, call API endpoints
      // For now, mock data
      setStats({ projects: 3, worlds: 12, memoryEpisodes: 45, codeRuns: 8 });
      setLoading(false);
    } catch (e) {
      setLoading(false);
    }
  };

  const fetchActivity = async () => {
    setRecentActivity([
      { type: 'project', title: 'Created project "Website Redesign"', time: '2 min ago' },
      { type: 'world', title: 'World run completed: "Architecture Discussion"', time: '15 min ago' },
      { type: 'memory', title: 'Stored 5 episodes from Graphiti', time: '1 hour ago' },
      { type: 'code', title: 'Code Mode: WSJF calculation batch', time: '3 hours ago' },
    ]);
  };

  if (loading) {
    return <div className="empty-state"><div className="empty-state-icon">⏳</div>Loading dashboard...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Overview of your BLATHER platform</p>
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
          <button className="btn btn-primary">+ New Project</button>
          <button className="btn btn-secondary">+ New World Run</button>
          <button className="btn btn-secondary">Open Code Mode</button>
          <button className="btn btn-secondary">View Memory</button>
        </div>
      </div>
    </div>
  );
}