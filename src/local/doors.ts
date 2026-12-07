import fs from 'fs';

export interface DoorSpec {
  id: 'chatmcp' | 'indevra' | 'eventcode';
  title: string;
  forWhom: string;
  env: string;
}

export const DOORS: DoorSpec[] = [
  {
    id: 'chatmcp',
    title: 'ChatMCP',
    forWhom: 'Это единственное окно клиента. Он говорит обычными словами и получает рабочее место в 1С.',
    env: 'BLATHER_DOOR_CHATMCP',
  },
  {
    id: 'indevra',
    title: 'INDEVRA',
    forWhom: 'Завод кода. Клиент его не открывает. Он дописывает и чинит программы остальных дверей.',
    env: 'BLATHER_DOOR_INDEVRA',
  },
  {
    id: 'eventcode',
    title: 'EventCode',
    forWhom: 'Окно команды: задача, чат и деньги. Деньги не двигаются без слова человека.',
    env: 'BLATHER_DOOR_EVENTCODE',
  },
];

export interface DoorStatus {
  id: string;
  title: string;
  forWhom: string;
  env: string;
  configured: boolean;
  present: boolean;
  writes: 'closed';
}

export function doorReport(): DoorStatus[] {
  return DOORS.map((door) => {
    const folder = process.env[door.env] || '';
    return {
      id: door.id,
      title: door.title,
      forWhom: door.forWhom,
      env: door.env,
      configured: Boolean(folder),
      present: Boolean(folder) && fs.existsSync(folder),
      writes: 'closed',
    };
  });
}

export function findDoor(id: string): DoorSpec {
  const door = DOORS.find((item) => item.id === id);
  if (!door) throw new Error(`Unknown door: ${id}. Use chatmcp, indevra, or eventcode.`);
  return door;
}
