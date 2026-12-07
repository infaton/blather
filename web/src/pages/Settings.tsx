// React is automatically available in JSX

export default function Settings() {
  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Configure BLATHER platform</p>
      </div>

      <div className="card" style={{ maxWidth: 800 }}>
        <h3 style={{ marginBottom: 20, fontSize: 16, fontWeight: 600 }}>General</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Platform Name</label>
            <input defaultValue="BLATHER" />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Port</label>
            <input type="number" defaultValue={3000} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Environment</label>
            <select defaultValue="development">
              <option value="development">Development</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 800, marginTop: 24 }}>
        <h3 style={{ marginBottom: 20, fontSize: 16, fontWeight: 600 }}>Database</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Database URL</label>
            <input defaultValue="file:/var/lib/blather/blather-memory.db" />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Database ID</label>
            <input defaultValue="blather-storage" />
          </div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 800, marginTop: 24 }}>
        <h3 style={{ marginBottom: 20, fontSize: 16, fontWeight: 600 }}>External Services</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
          <div style={{ padding: 16, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <h4 style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-danger)' }} />
              Neo4j
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input placeholder="bolt://localhost:7687" defaultValue="bolt://localhost:7687" />
              <input placeholder="username" defaultValue="neo4j" />
              <input type="password" placeholder="password" />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" /> Enabled
              </label>
            </div>
          </div>
          <div style={{ padding: 16, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <h4 style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--accent-danger)' }} />
              Graphiti
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input placeholder="http://localhost:8000" defaultValue="http://localhost:8000" />
              <input placeholder="API Key (optional)" type="password" />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" /> Enabled
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 800, marginTop: 24 }}>
        <h3 style={{ marginBottom: 20, fontSize: 16, fontWeight: 600 }}>Code Mode</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Sandbox</label>
            <select defaultValue="vm2">
              <option value="vm2">vm2 (current)</option>
              <option value="isolated-vm" disabled>isolated-vm (requires Node 20+)</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Timeout (ms)</label>
            <input type="number" defaultValue={60000} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Memory Limit (MB)</label>
            <input type="number" defaultValue={128} />
          </div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 800, marginTop: 24 }}>
        <h3 style={{ marginBottom: 20, fontSize: 16, fontWeight: 600 }}>Paths</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
          <input placeholder="Project Root" defaultValue="/var/lib/blather" />
          <input placeholder="Obsidian Root" defaultValue="/var/lib/blather/obsidian" />
          <input placeholder="Data Dir" defaultValue="/var/lib/blather" />
          <input placeholder="Log Dir" defaultValue="/var/log/blather" />
          <input placeholder="Config Dir" defaultValue="/etc/blather" />
        </div>
      </div>

      <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary">Cancel</button>
        <button className="btn btn-primary">Save Settings</button>
      </div>
    </div>
  );
}