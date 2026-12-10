import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

interface DeskStatus {
  model?: { ok?: boolean; model?: string };
  doors?: Array<{ present?: boolean }>;
}

export default function TopBar() {
  const [modelOn, setModelOn] = useState(false);
  const [modelLine, setModelLine] = useState('Проверяем модель');
  const [doorLine, setDoorLine] = useState('Запись закрыта');

  useEffect(() => {
    fetch('/api/desk')
      .then((response) => {
        if (!response.ok) throw new Error('off');
        return response.json() as Promise<DeskStatus>;
      })
      .then((desk) => {
        const model = desk.model;
        setModelOn(Boolean(model?.ok));
        setModelLine(model?.ok ? `Модель отвечает · ${model.model}` : 'Модель молчит');
        const doors = desk.doors ?? [];
        const present = doors.filter((door) => door.present).length;
        setDoorLine(`Запись закрыта · папок на месте ${present} из ${doors.length || 3}`);
      })
      .catch(() => {
        setModelOn(false);
        setModelLine('Сервер выключен');
        setDoorLine('Запись закрыта');
      });
  }, []);

  return (
    <header className="top">
      <Link to="/" className="brand">BLATHER</Link>
      <div className="top-status">
        <span><i className={modelOn ? 'mark on' : 'mark'} />{modelLine}</span>
        <span>{doorLine}</span>
        <Link to="/status" className="quiet-link">Состояние</Link>
        <Link to="/engineer" className="quiet-link">Инженер</Link>
      </div>
    </header>
  );
}
