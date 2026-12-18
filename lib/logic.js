export function normalizeWeekday(days) {
  const set = new Set();
  for (const d of days) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) set.add(d);
  }
  return [...set].sort((a, b) => a - b);
}

export function normalizePriority(p) {
  const v = String(p == null ? '' : p).trim().toLowerCase();
  if (v === 'high' || v === '高') return 'high';
  if (v === 'low' || v === '低') return 'low';
  return 'medium';
}

export function newHabit(input) {
  return {
    id: crypto.randomUUID(),
    name: input.name,
    weekday: normalizeWeekday(input.weekday),
    startTime: input.startTime,
    durationMinutes: input.durationMinutes,
    priority: normalizePriority(input.priority),
    createdAt: new Date().toISOString(),
  };
}

function parseTime(t) {
  const [h, m] = t.split(':').map(Number);
  return { h, m };
}

function atLocalDay(base, h, m) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
}

export function overlaps(eventStart, eventEnd, habit) {
  const { h, m } = parseTime(habit.startTime);
  const durMs = habit.durationMinutes * 60000;
  const startDay = new Date(eventStart.getFullYear(), eventStart.getMonth(), eventStart.getDate() - 1);
  const endDay = new Date(eventEnd.getFullYear(), eventEnd.getMonth(), eventEnd.getDate() + 1);
  for (let d = new Date(startDay); d <= endDay; d.setDate(d.getDate() + 1)) {
    if (!habit.weekday.includes(d.getDay())) continue;
    const habitStart = atLocalDay(d, h, m);
    const habitEnd = new Date(habitStart.getTime() + durMs);
    if (habitStart < eventEnd && eventStart < habitEnd) return true;
  }
  return false;
}

export function checkFit(habit, event, now = new Date()) {
  const start = new Date(event.start);
  const end = new Date(event.end);
  if (overlaps(start, end, habit)) {
    const pr = normalizePriority(habit.priority);
    const prText = pr === 'high' ? '高' : pr === 'low' ? '低' : '中';
    const advice = pr === 'high'
      ? '；此習慣優先級高，建議調整行程時間，盡量保留習慣'
      : pr === 'low'
        ? '；此習慣優先級低，可考慮犧牲或縮短習慣'
        : '；此習慣優先級中，請自行決定調整行程或習慣';
    return {
      fit: false,
      priority: pr,
      reason: `與習慣「${habit.name}」（${habit.startTime} 起 ${habit.durationMinutes} 分鐘，優先級${prText}）時間衝突${advice}`,
    };
  }
  return { fit: true, priority: normalizePriority(habit.priority), reason: `與習慣「${habit.name}」無衝突` };
}
