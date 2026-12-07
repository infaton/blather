import { useEffect, useState } from 'react';

interface WorldRun {
  id: string;
  name: string;
  project: string;
  replicas: number;
  rounds: number;
  status: string;
  createdAt: string;
}

export default function Worlds() {
  const [worlds, setWorlds] = useState<WorldRun[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [draft, setDraft] = useState({ name: '', project: '', replicas: '1', rounds: '1' });
  const [task, setTask] = useState('');
  const [talk, setTalk] = useState<Array<{ role: string; content: string }>>([]);
  const [busy, setBusy] = useState(false);

  const load = () => {
    fetch('/api/worlds')
      .then((response) => {
        if (!response.ok) throw new Error('The local server did not answer');
        return response.json();
      })
      .then((items: WorldRun[]) => {
        setWorlds(items);
        setConnected(true);
      })
      .catch(() => {
        setConnected(false);
        setWorlds([]);
      });
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const response = await fetch('/api/worlds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: draft.name,
        project: draft.project,
        replicas: Number(draft.replicas),
        rounds: Number(draft.rounds),
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error || 'Could not save the world run');
      return;
    }
    setShowCreate(false);
    setDraft({ name: '', project: '', replicas: '1', rounds: '1' });
    load();
  };

  const handleTalk = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setTalk([]);
    try {
      const response = await fetch('/api/talk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task, rounds: 1, replicas: 1 }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'The model did not answer');
      setTalk(body.replies || []);
      load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The model did not answer');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Worlds</h1>
          <p className="page-subtitle">{connected ? 'Planned runs from the notebook on this machine' : 'Local server is off. Start it with blather dev'}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ New World Run</button>
      </div>

      {error && <div className="card" style={{ marginBottom: 24 }}>{error}</div>}

      <div className="card" style={{ marginBottom: 24 }}>
        <form onSubmit={handleTalk} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <strong>Спросить модель</strong>
          <p className="page-subtitle">Два участника: один пишет черновик, второй говорит, что должен подтвердить человек. В 1С это не уходит.</p>
          <textarea value={task} onChange={(e) => setTask(e.target.value)} placeholder="Что нужно клиенту" required rows={3} />
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Ждём модель…' : 'Провести разговор'}</button>
        </form>
        {talk.map((reply, index) => (
          <div key={index} style={{ paddingTop: 12 }}>
            <strong>{reply.role}</strong>
            <div>{reply.content}</div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="card" style={{ marginBottom: 24 }}>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 500 }}>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="World name" required />
            <input value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })} placeholder="Project name" />
            <div style={{ display: 'flex', gap: 12 }}>
              <input type="number" min={1} value={draft.replicas} onChange={(e) => setDraft({ ...draft, replicas: e.target.value })} />
              <input type="number" min={1} value={draft.rounds} onChange={(e) => setDraft({ ...draft, rounds: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <button type="submit" className="btn btn-primary">Plan</button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {worlds.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🌍</div>
          <div className="empty-state-title">No world runs yet</div>
          <p className="empty-state-desc">Plan one here, or run blather world create "Name"</p>
        </div>
      ) : (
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
              </tr>
            </thead>
            <tbody>
              {worlds.map((world) => (
                <tr key={world.id}>
                  <td><strong>{world.name}</strong></td>
                  <td>{world.project}</td>
                  <td className="mono">{world.replicas}</td>
                  <td className="mono">{world.rounds}</td>
                  <td><span className="badge badge-info">{world.status}</span></td>
                  <td className="mono">{world.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
