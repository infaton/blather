import { useEffect, useState } from 'react';

interface Episode {
  id: string;
  title: string;
  createdAt: string;
}

export default function Memory() {
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    fetch('/api/memory')
      .then((response) => {
        if (!response.ok) throw new Error('off');
        return response.json();
      })
      .then((body: { episodes: Episode[] }) => {
        setEpisodes(body.episodes ?? []);
        setConnected(true);
      })
      .catch(() => setConnected(false));
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Memory</h1>
          <p className="page-subtitle">{connected ? 'Память — местный файл. Neo4j и Graphiti выключены, чужие цифры сюда не подставляются.' : 'Local server is off. Start it with blather dev'}</p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value mono">{episodes.length}</div>
          <div className="stat-label">Episodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-value mono">off</div>
          <div className="stat-label">Neo4j</div>
        </div>
        <div className="stat-card">
          <div className="stat-value mono">off</div>
          <div className="stat-label">Graphiti</div>
        </div>
      </div>

      {episodes.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📭</div>
          <div className="empty-state-title">No episodes stored</div>
          <p className="empty-state-desc">Nothing is invented here. An episode appears only after it is written into the notebook.</p>
        </div>
      ) : (
        <div className="card">
          {episodes.map((episode) => (
            <div key={episode.id} style={{ padding: 12 }}>{episode.title} · {episode.createdAt}</div>
          ))}
        </div>
      )}
    </div>
  );
}
