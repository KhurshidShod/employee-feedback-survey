import { sections } from '../src/questions.js';

const positiveToNegative = ['#1b7f4c', '#77aa40', '#e8b545', '#e27840', '#bf3e46'];
const optOutOptions = new Set(['Prefer not to answer', "I don't have enough information"]);
const unscored = '#a6b7c3';

function questionOptions(question) {
  if (!question.options) {
    return [
      { label: 'Skipped', color: unscored },
      { label: 'Written response', color: '#1b7f4c' },
    ];
  }

  const rated = question.options.filter(option => !optOutOptions.has(option));
  const colors = rated.length === 4
    ? [positiveToNegative[0], positiveToNegative[1], positiveToNegative[2], positiveToNegative[4]]
    : positiveToNegative;
  return [
    ...rated.map((label, index) => ({ label, color: colors[index] })).reverse(),
    ...question.options.filter(option => optOutOptions.has(option)).map(label => ({ label, color: unscored })),
  ];
}

export function summarizeQuestions(workbook) {
  const sheet = workbook.getWorksheet('Responses');
  const columnsById = new Map();
  sheet.getRow(1).eachCell((cell, column) => {
    const match = /^\s*(\d+)\./.exec(cell.text);
    if (match) columnsById.set(Number(match[1]), column);
  });

  const groups = sections.map(section => ({
    title: section.title,
    questions: section.questions.map(question => {
      const options = questionOptions(question).map(option => ({ ...option, count: 0 }));
      return {
        id: question.id,
        text: question.text,
        written: !question.options,
        column: columnsById.get(question.id),
        options,
        countsByLabel: new Map(options.map(option => [option.label.toLowerCase(), option])),
        total: 0,
      };
    }),
  }));
  const questions = groups.flatMap(group => group.questions);

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    for (const question of questions) {
      if (!question.column) continue;
      const answer = row.getCell(question.column).text.trim();
      const label = question.written ? (answer ? 'Written response' : 'Skipped') : answer || 'No answer';
      const key = label.toLowerCase();
      let option = question.countsByLabel.get(key);
      if (!option) {
        option = { label, color: unscored, count: 0 };
        question.options.push(option);
        question.countsByLabel.set(key, option);
      }
      option.count += 1;
      question.total += 1;
    }
  });

  return groups.map(group => ({
    title: group.title,
    questions: group.questions.map(({ id, text, written, total, options }) => ({ id, text, written, total, options })),
  }));
}
