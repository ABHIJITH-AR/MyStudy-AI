export const subjectProgress = (subject) => {
  const topics = [];
  const modules = Array.isArray(subject.modules) ? subject.modules : [];
  modules.forEach((module) => {
    if (Array.isArray(module.topics)) {
      module.topics.forEach((topic) => {
        topics.push(Boolean(topic.completed));
      });
    }
  });
  if (topics.length === 0) {
    return { progress: 0, completedTopics: 0, totalTopics: 0, moduleCount: modules.length };
  }
  const completedTopics = topics.filter(Boolean).length;
  return {
    progress: Math.round((completedTopics / topics.length) * 100),
    completedTopics,
    totalTopics: topics.length,
    moduleCount: modules.length
  };
};
