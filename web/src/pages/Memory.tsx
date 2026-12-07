// React is automatically available in JSX

export default function Memory() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Memory</h1>
          <p className="page-subtitle">Episodic memory with Neo4j and Graphiti</p>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="btn btn-secondary">Neo4j Status</button>
          <button className="btn btn-secondary">Graphiti Status</button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon memory">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5"/><polyline points="14 2 14 8 20 8"/></svg>
          </div>
          <div className="stat-value mono">45</div>
          <div className="stat-label">Episodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon memory">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/></svg>
          </div>
          <div className="stat-value mono">12</div>
          <div className="stat-label">Graph Nodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon memory">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </div>
          <div className="stat-value mono">28</div>
          <div className="stat-label">Edges</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon memory">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/></svg>
          </div>
          <div className="stat-value mono">Neo4j</div>
          <div className="stat-label">Backend</div>
        </div>
      </div>

      <div className="tab-bar">
        <button className="tab active">Neo4j Episodes</button>
        <button className="tab">Graphiti Episodes</button>
        <button className="tab">Graph View</button>
        <button className="tab">Search</button>
      </div>

      <div className="card">
        <div className="code-block mono">
{`Neo4j Connection: Connected (bolt://localhost:7687)
Graphiti Connection: Connected (http://localhost:8000)

Recent Episodes:
- episode_001: "Project kickoff discussion" (2026-12-07)
- episode_002: "Architecture decision: React vs Vue" (2026-12-06)
- episode_003: "API design review" (2026-12-05)
- episode_004: "Database schema migration" (2026-12-04)
- episode_005: "CI/CD pipeline setup" (2026-12-03)

Graph Stats:
  Nodes: 12 | Edges: 28 | Communities: 3`}
        </div>
      </div>
    </div>
  );
}