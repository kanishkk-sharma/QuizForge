// Grades a quiz on the server. `selections` is a Map(questionId -> selected option index).
exports.grade = (quiz, selections) => {
  let score = 0;
  let totalPoints = 0;
  let correctCount = 0;

  const answers = quiz.questions.map((q) => {
    const raw = selections.get(String(q._id));
    const selected = Number.isInteger(raw) && raw >= 0 && raw < q.options.length ? raw : null;
    const isCorrect = selected === q.correctIndex;
    totalPoints += q.points;
    if (isCorrect) {
      score += q.points;
      correctCount++;
    }
    return {
      questionId: q._id,
      text: q.text,
      options: [...q.options],
      selected,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation || '',
      points: q.points,
    };
  });

  const percentage = totalPoints ? Math.round((score / totalPoints) * 1000) / 10 : 0;
  return { answers, score, totalPoints, correctCount, percentage, totalQuestions: answers.length };
};
