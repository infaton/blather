import { useState } from 'react';

interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  versions: number;
  createdAt: string;
  updatedAt: string;
}

const MOCK_PROJECTS: Project[] = [
  { id: '1', name: 'Website Redesign', description: 'Complete redesign of company website', status: 'Active', versions: 3, createdAt: '2026-11-15', updatedAt: '2026-12-01' },
  { id: '2', name: 'API Integration', description: 'Integrate third-party payment API', status: 'In Progress', versions: 1, createdAt: '2026-11-20', updatedAt: '2026-11-28' },
  { id: '3', name: 'Mobile App', description: 'React Native mobile application', status: 'Planning', versions: 0, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
];

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>(MOCK_PROJECTS);
  const [showCreate, setShowCreate] = useState(false);
  const [newProject, setNewProject] = useState({ name: '', description: '' });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProject.name) return;
    const project: Project = {
      id: Date.now().toString(),
      name: newProject.name,
      description: newProject.description,
      status: 'Planning',
      versions: 0,
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
    };
    setProjects([...projects, project]);
    setShowCreate(false);
    setNewProject({ name: '', description: '' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Projects</h1>
          <p className="page-subtitle">Manage projects, versions, and materials</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ New Project</button>
      </div>

      {showCreate && (
        <div className="card" style={{ marginBottom: 24 }}>
          <h3 style={{ marginBottom: 16 }}>Create New Project</h3>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 500 }}>
            <div>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Name</label>
              <input value={newProject.name} onChange={(e) => setNewProject({ ...newProject, name: e.target.value })} placeholder="Project name" required />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 8, fontWeight: 500 }}>Description</label>
              <textarea value={newProject.description} onChange={(e) => setNewProject({ ...newProject, description: e.target.value })} placeholder="Project description" rows={3} />
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <button type="submit" className="btn btn-primary">Create</button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Description</th>
              <th>Status</th>
              <th>Versions</th>
              <th>Created</th>
              <th>Updated</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((project) => (
              <tr key={project.id}>
                <td><strong>{project.name}</strong></td>
                <td style={{ color: 'var(--text-secondary)', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{project.description}</td>
                <td><span className={`badge ${project.status === 'Active' ? 'badge-success' : project.status === 'In Progress' ? 'badge-warning' : 'badge-info'}`}>{project.status}</span></td>
                <td className="mono">{project.versions}</td>
                <td className="mono">{project.createdAt}</td>
                <td className="mono">{project.updatedAt}</td>
                <td>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>Open</button>
                    <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>Versions</button>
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