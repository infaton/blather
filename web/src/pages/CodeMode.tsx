import { useState, useRef, useEffect } from 'react';

export default function CodeMode() {
  const [code, setCode] = useState(`// BLATHER Code Mode Example
// Execute multiple operations in one sandboxed call

const project = await blather.tools.project.createProject({
  name: "Test Project",
  description: "Created via Code Mode",
  materials: [{ type: "text", content: "Initial requirements", source: "user" }],
  constraints: { maxRoles: 8, maxRounds: 4, maxTokens: 6000 }
});

console.log("Created project:", project.projectId);

const queue = await blather.tools.readWorkQueue({});
console.log("Queue state:", queue.state);

const wsjf = await blather.tools.calculateWsjf({
  userBusinessValue: 8,
  timeCriticality: 7,
  riskReduction: 6,
  jobSize: 3
});
console.log("WSJF:", wsjf);

const report = await blather.tools.formatHtmlReport({
  title: "Code Mode Test Report",
  subtitle: "Generated via BLATHER Code Mode",
  sections: [
    { heading: "Project Created", content: \`Project ID: \${project.projectId}\` },
    { heading: "WSJF Score", content: \`WSJF: \${wsjf.wsjf}\` },
    { heading: "Queue Status", content: \`State: \${queue.state}\` }
  ]
});

return { project, wsjf, report: report.html.length };`);
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<Array<{ code: string; output: string; timestamp: string }>>([]);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const handleRun = async () => {
    setRunning(true);
    setOutput('Running...');
    try {
      const response = await fetch('/api/codemode/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Code Mode failed');
      const formatted = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      setOutput(formatted);
      setHistory([{ code, output: formatted, timestamp: new Date().toLocaleTimeString() }, ...history.slice(0, 9)]);
    } catch (e: any) {
      setOutput(`Error: ${e.message}`);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.style.height = '300px';
    }
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Code Mode</h1>
          <p className="page-subtitle">Execute TypeScript with access to all BLATHER tools in one call</p>
        </div>
        <button className="btn btn-primary" onClick={handleRun} disabled={running}>
          {running ? 'Running...' : '▶ Execute'}
        </button>
      </div>

      <div className="tab-bar">
        <button className="tab active">Editor</button>
        <button className="tab">History</button>
        <button className="tab">Tools Reference</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <strong>Editor</strong>
            <span className="mono" style={{ color: 'var(--text-secondary)' }}>{code.split('\n').length} lines</span>
          </div>
          <textarea
            ref={editorRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="mono"
            style={{
              flex: 1,
              minHeight: 300,
              resize: 'vertical',
              fontSize: '13px',
              lineHeight: '1.6',
              padding: 12,
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-sm)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-mono)',
            }}
            spellCheck={false}
          />
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <strong>Output</strong>
            <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setOutput('')}>
              Clear
            </button>
          </div>
          <pre className="mono" style={{
            flex: 1,
            minHeight: 300,
            overflow: 'auto',
            background: 'var(--bg-primary)',
            padding: 12,
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-color)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}>
            {output || '// Output will appear here...'}
          </pre>
        </div>
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h3 style={{ marginBottom: 16 }}>Available Tools in Code Mode</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
          {[
            { category: 'MCP Servers', tools: ['project.*', 'world.*', 'memory.*', 'cabinet.*', 'brand.*'] },
            { category: 'MCP Clients', tools: ['neo4j.*', 'graphiti.*'] },
            { category: 'Local Tools', tools: ['calculateWsjf', 'selectNextRow', 'readWorkQueue', 'writeWorkQueue', 'readObsidianFile', 'writeObsidianFile', 'appendObsidianLog', 'formatHtmlReport', 'publishHtml', 'createSha256'] },
          ].map(({ category, tools }) => (
            <div key={category} style={{ padding: 12, background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ fontWeight: 600, marginBottom: 8, color: 'var(--accent-primary)' }}>{category}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {tools.map(t => (
                  <span key={t} className="mono" style={{ background: 'var(--bg-primary)', padding: '2px 8px', borderRadius: '4px', fontSize: 12, border: '1px solid var(--border-color)' }}>{t}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}