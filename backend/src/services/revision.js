import { addDays, startOfDay, dayKey } from '../utils/helpers.js';

export const buildRevisionSchedule = ({ subjects, examDate, dailyMinutes }) => {
  const groups = [];

  subjects.forEach((subject) => {
    const modules = Array.isArray(subject.modules) ? subject.modules : [];
    if (modules.length === 0) {
      groups.push({
        subject,
        moduleName: 'Full subject',
        topics: ['General revision of the subject']
      });
      return;
    }
    modules.forEach((module) => {
      const topicTitles = (module.topics || []).map((topic) => topic.title).filter(Boolean);
      groups.push({
        subject,
        moduleName: module.name,
        topics: topicTitles.length > 0 ? topicTitles : ['Revise this module']
      });
    });
  });

  if (groups.length === 0) return [];

  const start = startOfDay();
  const exam = startOfDay(new Date(examDate));
  const totalDays = Math.max(1, Math.min(90, Math.ceil((exam - start) / (24 * 60 * 60 * 1000)) || 1));

  const items = [];

  if (totalDays <= 1 || groups.length <= totalDays) {
    // One group per day (or everything on the final available day).
    const step = totalDays <= 1 ? 1 : Math.max(1, Math.floor(totalDays / groups.length));
    groups.forEach((group, index) => {
      const dayOffset = totalDays <= 1 ? 0 : Math.min(totalDays - 1, index * step);
      items.push({
        date: addDays(start, dayOffset),
        subjectId: group.subject._id,
        subjectName: group.subject.name,
        moduleName: group.moduleName,
        topics: group.topics,
        targetMinutes: dailyMinutes,
        status: 'pending'
      });
    });
    return items;
  }

  // Multiple groups per day: distribute chunks across available days.
  const perDay = Math.ceil(groups.length / totalDays);
  for (let dayIndex = 0; dayIndex < totalDays; dayIndex += 1) {
    const chunk = groups.slice(dayIndex * perDay, (dayIndex + 1) * perDay);
    if (chunk.length === 0) break;
    const minutesPerItem = Math.max(15, Math.round(dailyMinutes / chunk.length));
    chunk.forEach((group) => {
      items.push({
        date: addDays(start, dayIndex),
        subjectId: group.subject._id,
        subjectName: group.subject.name,
        moduleName: group.moduleName,
        topics: group.topics,
        targetMinutes: minutesPerItem,
        status: 'pending'
      });
    });
  }
  return items;
};

export const groupItemsByDay = (items = []) => {
  const map = new Map();
  items.forEach((item) => {
    const key = dayKey(item.date);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  });
  return Array.from(map.entries()).map(([date, dayItems]) => ({ date, items: dayItems }));
};
