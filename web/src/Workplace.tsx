import { FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import TopBar from './TopBar';

interface CaseMaterial {
  content: string;
}

interface CaseRecord {
  id: string;
  name: string;
  description: string;
  materials: CaseMaterial[];
  currentVersion: number;
  constraints: { maxRoles: number; maxRounds: number; maxTokens: number };
  updatedAt: string;
}

interface Episode {
  id: string;
  role: string;
  content: string;
  round: number;
}

interface Approval {
  id: string;
  door: string;
  summary: string;
  status: 'noted' | 'pending' | 'approved';
  role?: string;
  localFile?: string;
}

interface CaseDetail {
  case: CaseRecord;
  episodes: Episode[];
  approvals: Approval[];
}

function explain(error: string): string {
  if (error.includes('already exists')) return 'Дело с таким названием уже есть.';
  if (error.includes('name is required') || error.includes('Project name')) return 'Нужно название дела.';
  if (/model|ECONNREFUSED|fetch failed|timeout/i.test(error)) {
    return 'Модель не ответила. Она должна быть запущена на этой машине.';
  }
  return error;
}

function stamp(value: string): string {
  return value ? value.slice(0, 16).replace('T', ' ') : '';
}

export default function Workplace() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('case');
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ name: '', material: '' });
  const [task, setTask] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadCases = () => {
    fetch('/api/cases')
      .then((response) => {
        if (!response.ok) throw new Error('off');
        return response.json() as Promise<CaseRecord[]>;
      })
      .then((items) => {
        setCases(items);
        setOffline(false);
        setReady(true);
      })
      .catch(() => {
        setOffline(true);
        setReady(true);
      });
  };

  const loadDetail = (id: string) => {
    fetch(`/api/cases/${encodeURIComponent(id)}`)
      .then((response) => {
        if (!response.ok) throw new Error('missing');
        return response.json() as Promise<CaseDetail>;
      })
      .then((body) => {
        setDetail(body);
        const phrase = body.case.materials[0]?.content || body.case.description;
        setTask(phrase);
        setError('');
      })
      .catch(() => setDetail(null));
  };

  useEffect(() => {
    document.title = 'BLATHER — к делу';
    loadCases();
  }, []);

  useEffect(() => {
    if (offline || selected || cases.length === 0) return;
    setParams({ case: cases[0].id }, { replace: true });
  }, [cases, offline, selected, setParams]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    loadDetail(selected);
  }, [selected]);

  const openCase = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const response = await fetch('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: draft.name, description: draft.material, material: draft.material }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(explain(body.error || 'Не удалось открыть дело'));
      return;
    }
    setDraft({ name: '', material: '' });
    setCreating(false);
    loadCases();
    setParams({ case: body.id });
  };

  const talk = async (event: FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/talk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task,
          caseId: detail.case.id,
          name: detail.case.name,
          rounds: Math.min(2, detail.case.constraints.maxRounds || 1),
          replicas: 1,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Модель не ответила');
      loadDetail(detail.case.id);
    } catch (reason) {
      setError(explain(reason instanceof Error ? reason.message : 'Модель не ответила'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (id: string) => {
    if (!detail) return;
    setError('');
    const response = await fetch(`/api/approvals/${encodeURIComponent(id)}/yes`, { method: 'POST' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(explain(body.error || 'Не удалось записать решение'));
      return;
    }
    loadDetail(detail.case.id);
  };

  const current = detail?.case;
  const episodes = [...(detail?.episodes ?? [])].reverse();
  const answer = (detail?.episodes ?? []).find((item) => item.role === 'Проверка') ?? null;
  const pending = (detail?.approvals ?? []).filter((item) => item.status === 'pending');
  const decided = (detail?.approvals ?? []).filter((item) => item.status === 'approved');
  const rounds = Math.min(2, current?.constraints.maxRounds || 1);

  return (
    <div className="app">
      <TopBar />
      <div className="workspace">
        <aside className="rail">
          <div className="rail-head">
            <p className="kicker">Дела</p>
            <button className="quiet" type="button" onClick={() => setCreating((open) => !open)}>
              {creating ? 'Закрыть' : 'Новое дело'}
            </button>
          </div>
          {creating && (
            <form className="stack" onSubmit={openCase} style={{ marginBottom: 18 }}>
              <label htmlFor="case-name">Название</label>
              <input id="case-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required placeholder="Заказы поставщику" />
              <label htmlFor="case-phrase">Что сказал клиент</label>
              <textarea id="case-phrase" value={draft.material} onChange={(event) => setDraft({ ...draft, material: event.target.value })} rows={4} placeholder="Пять последних заказов, без записи в 1С" />
              <button className="primary" type="submit">Открыть дело</button>
            </form>
          )}
          {!ready ? (
            <p className="note">Читаем дела на этой машине.</p>
          ) : cases.length === 0 ? (
            <p className="note">Дел пока нет. Откройте первое: название и фраза клиента.</p>
          ) : (
            <div className="case-list">
              {cases.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === selected ? 'case selected' : 'case'}
                  onClick={() => setParams({ case: item.id })}
                >
                  <strong>{item.name}</strong>
                  <small>{stamp(item.updatedAt)} · {item.materials[0]?.content || item.description || 'Без материала'}</small>
                </button>
              ))}
            </div>
          )}
        </aside>
        <main className="stage">
          {offline && <p className="error">Местный сервер выключен. Запустите blather dev в папке с делами.</p>}
          {error && <p className="error">{error}</p>}
          {ready && !current && !offline && (
            <div>
              <h1>Одно дело</h1>
              <p className="lede">Слева фраза клиента. Здесь разговор двух ролей и слово человека. Запись наружу закрыта.</p>
            </div>
          )}
          {current && (
            <div>
              <p className="kicker">Дело</p>
              <h1>{current.name}</h1>
              <div className="meta">
                <span>Версия {current.currentVersion || '—'}</span>
                <span>Черновик и проверка, {rounds === 1 ? 'один круг' : 'два круга'}</span>
                <span>{stamp(current.updatedAt)}</span>
              </div>
              <section className="section">
                <p className="kicker">Материал</p>
                {current.materials.length === 0 ? (
                  <p className="note">Материала пока нет.</p>
                ) : current.materials.map((material, index) => (
                  <p className="material" key={`${index}-${material.content.slice(0, 12)}`}>{material.content}</p>
                ))}
              </section>
              <section className="section">
                <p className="kicker">Ответ</p>
                <form className="stack" onSubmit={talk}>
                  <label htmlFor="task">Что сделать сейчас</label>
                  <textarea id="task" value={task} onChange={(event) => setTask(event.target.value)} required />
                  <div className="actions">
                    <button className="primary" type="submit" disabled={busy || !task.trim()}>
                      {busy ? 'Ждём модель…' : 'Провести разговор'}
                    </button>
                  </div>
                </form>
                {answer ? (
                  <article className="reply">
                    <span className="role">Проверка · круг {answer.round}</span>
                    <div>{answer.content}</div>
                  </article>
                ) : (
                  <p className="note">Ответа ещё нет. Сначала говорит черновик, затем проверка.</p>
                )}
                {pending.map((item) => (
                  <div className="decision" key={item.id}>
                    <p>Это слово проверки. «Да» оставит текст файлом в папке дела. В 1С, в код и в деньги он не уйдёт.</p>
                    {item.summary !== answer?.content && <blockquote className="quote">{item.summary}</blockquote>}
                    <button className="primary" type="button" onClick={() => confirm(item.id)}>Да, подтверждаю</button>
                  </div>
                ))}
                {decided.map((item) => (
                  <p className="note" key={item.id}>
                    Подтверждено.{item.localFile ? ` Файл в папке дела: ${item.localFile}.` : ''} В 1С, в код и в деньги ничего не ушло.
                  </p>
                ))}
              </section>
              <section className="section">
                <p className="kicker">Разговор</p>
                {episodes.length === 0 ? (
                  <p className="note">Разговора ещё не было.</p>
                ) : episodes.map((episode) => (
                  <article className="reply" key={episode.id}>
                    <span className="role">{episode.role} · круг {episode.round}</span>
                    <div>{episode.content}</div>
                  </article>
                ))}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
