import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../TopBar';

const SAMPLE = `const queue = await blather.tools.readWorkQueue({});
return { state: queue.state };`;

type Tab = 'editor' | 'history' | 'tools';

export default function CodeMode() {
  const [tab, setTab] = useState<Tab>('editor');
  const [code, setCode] = useState(SAMPLE);
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<Array<{ output: string; timestamp: string }>>([]);

  useEffect(() => {
    document.title = 'BLATHER — инженер';
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const run = async () => {
    setRunning(true);
    setOutput('Выполняется…');
    setTab('editor');
    try {
      const response = await fetch('/api/codemode/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Код не выполнился');
      const formatted = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      setOutput(formatted);
      setHistory((items) => [{ output: formatted, timestamp: new Date().toLocaleTimeString() }, ...items].slice(0, 10));
    } catch (error) {
      setOutput(error instanceof Error ? error.message : 'Код не выполнился');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="app">
      <TopBar />
      <main className="stage stage-wide">
        <p className="kicker"><Link to="/" className="quiet-link">К делу</Link></p>
        <h1>Инженерная консоль</h1>
        <p className="lede">Это не окно клиента. Код выполняется на этой машине. Пример не создаёт тестовый проект.</p>
        <div className="tabs" role="tablist">
          <button type="button" className={tab === 'editor' ? 'tab active' : 'tab'} onClick={() => setTab('editor')}>Редактор</button>
          <button type="button" className={tab === 'history' ? 'tab active' : 'tab'} onClick={() => setTab('history')}>История</button>
          <button type="button" className={tab === 'tools' ? 'tab active' : 'tab'} onClick={() => setTab('tools')}>Инструменты</button>
        </div>
        {tab === 'editor' && (
          <>
            <div className="actions" style={{ marginBottom: 12 }}>
              <button type="button" className="primary" onClick={run} disabled={running}>{running ? 'Выполняется…' : 'Выполнить'}</button>
            </div>
            <div className="split">
              <div className="pane">
                <label htmlFor="code">Код</label>
                <textarea id="code" className="editor" value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} />
              </div>
              <div className="pane">
                <p className="kicker">Ответ</p>
                <pre className="output">{output || 'Ответ появится здесь.'}</pre>
              </div>
            </div>
          </>
        )}
        {tab === 'history' && (
          history.length === 0 ? <p className="note">Запусков ещё не было.</p> : history.map((item) => (
            <article className="reply" key={`${item.timestamp}-${item.output.slice(0, 24)}`}>
              <span className="role">{item.timestamp}</span>
              <pre className="output">{item.output}</pre>
            </article>
          ))
        )}
        {tab === 'tools' && (
          <div className="tool-grid">
            <div className="tool-card">
              <strong>Местные</strong>
              <p className="note">readWorkQueue, writeWorkQueue, calculateWsjf, formatHtmlReport</p>
            </div>
            <div className="tool-card">
              <strong>Выключены</strong>
              <p className="note">Neo4j и Graphiti на этом экране не предлагаются. Память клиента — файл дела.</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
