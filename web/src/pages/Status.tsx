import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../TopBar';

interface StatusBody {
  root?: string;
  stateFile?: string;
  database?: string;
  neo4j?: string;
  graphiti?: string;
  memory?: string;
}

interface SystemInfo {
  nodeVersion?: string;
  platform?: string;
  arch?: string;
  memoryMb?: number;
  uptimeMinutes?: number;
}

export default function Status() {
  const [status, setStatus] = useState<StatusBody | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch('/api/status').then((response) => response.json()),
      fetch('/api/system').then((response) => response.json()),
    ]).then(([nextStatus, nextSystem]) => {
      if (!nextStatus || nextStatus.error) throw new Error('off');
      setStatus(nextStatus);
      setSystem(nextSystem?.nodeVersion ? nextSystem : null);
    }).catch(() => setOffline(true));
  }, []);

  return (
    <div className="app">
      <TopBar />
      <main className="stage">
        <p className="kicker"><Link to="/" className="quiet-link">К делу</Link></p>
        <h1>Состояние</h1>
        <p className="lede">Эта страница только читает сервер. Порт, секреты и Neo4j отсюда не меняются.</p>
        {offline && <p className="error">Местный сервер выключен. Запустите blather dev в папке с делами.</p>}
        {status && (
          <ul className="facts">
            <li>Папка дел: {status.root}</li>
            <li>Тетрадь: {status.stateFile}</li>
            <li>База: {status.database}</li>
            <li>Память разговора: {status.memory === 'local-file' ? 'местный файл' : status.memory}</li>
            <li>Neo4j: {status.neo4j === 'off' ? 'выключен' : status.neo4j}</li>
            <li>Graphiti: {status.graphiti === 'off' ? 'выключен' : status.graphiti}</li>
            {system && (
              <li>
                Процесс: {system.nodeVersion}, {system.platform}/{system.arch}, память {system.memoryMb} МБ, работает {system.uptimeMinutes} мин
              </li>
            )}
          </ul>
        )}
      </main>
    </div>
  );
}
