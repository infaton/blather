// React is automatically available in JSX

interface WorldRun {
  id: string;
  name: string;
  project: string;
  replicas: number;
  rounds: number;
  status: string;
  createdAt: string;
}

const MOCK_WORLDS: WorldRun[] = [
  { id: '1', name: 'Architecture Discussion', project: 'Website Redesign', replicas: 4, rounds: 6, status: 'Completed', createdAt: '2026-11-28' },
  { id: '2', name: 'Tech Stack Decision', project: 'API Integration', replicas: 3, rounds: 4, status: 'Running', createdAt: '2026-12-01' },
  { id: '3', name: 'UI/UX Review', project: 'Mobile App', replicas: 2, rounds: 3, status: 'Planned', createdAt: '2026-12-05' },
];

export default function Worlds() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Worlds</h1>
          <p className="page-subtitle">Run and manage world discussions</p>
        </div>
        <button className="btn btn-primary">+ New World Run</button>
      </div>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Project</th>
              <th>Replicas</th>
              <th>Rounds</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {MOCK_WORLDS.map((world) => (
              <tr key={world.id}>
                <td><strong>{world.name}</strong></td>
                <td>{world.project}</td>
                <td className="mono">{world.replicas}</td>
                <td className="mono">{world.rounds}</td>
                <td><span className={`badge ${world.status === 'Completed' ? 'badge-success' : world.status === 'Running' ? 'badge-warning' : 'badge-info'}`}>{world.status}</span></td>
                <td className="mono">{world.createdAt}</td>
                <td>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>View</button>
                    <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>Export</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}