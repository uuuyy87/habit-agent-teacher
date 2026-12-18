import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export class HabitStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async list() {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  async add(habit) {
    const list = await this.list();
    list.push(habit);
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(list, null, 2), 'utf8');
    return habit;
  }

  async get(id) {
    const list = await this.list();
    return list.find((h) => h.id === id);
  }
}

// 通用 JSON 陣列儲存（行程等）：與 HabitStore 相同的讀寫模式，補上更新與刪除。
export class ScheduleStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async list() {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  async save(list) {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(list, null, 2), 'utf8');
  }

  async add(item) {
    const list = await this.list();
    list.push(item);
    await this.save(list);
    return item;
  }

  async get(id) {
    const list = await this.list();
    return list.find((s) => s.id === id || s.schedule_id === id);
  }

  async update(id, patch) {
    const list = await this.list();
    const index = list.findIndex((s) => s.id === id || s.schedule_id === id);
    if (index < 0) return null;
    const next = { ...list[index], ...patch, id: list[index].id, schedule_id: list[index].schedule_id };
    list[index] = next;
    await this.save(list);
    return next;
  }

  async remove(id) {
    const list = await this.list();
    const next = list.filter((s) => s.id !== id && s.schedule_id !== id);
    if (next.length === list.length) return false;
    await this.save(next);
    return true;
  }
}
