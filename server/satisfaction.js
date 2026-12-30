import { sections } from '../src/questions.js';

export const satisfactionScopes = [
  { id: 'all', label: 'All 12 questions' },
  { id: 'manager', label: 'Manager' },
  { id: 'assistant', label: 'Manager’s assistant' },
  { id: 'job', label: 'Salary & job' },
  { id: 'policies', label: 'Rules & policies' },
];
const levels = [
  { label: 'Favorable', color: '#368ABE' },
  { label: 'Mixed or neutral', color: '#a4b5c1' },
  { label: 'Unfavorable', color: '#a64150' },
];
const standardScale = [0, 0, 1, 2, 2];
const optOutScale = [0, 0, 1, 2, null];

export function summarizeSatisfaction(workbook, requestedScope) {
  const scopeIndex = Math.max(0, satisfactionScopes.findIndex(scope => scope.id === requestedScope));
  const groups = scopeIndex === 0 ? sections.slice(0, 4) : [sections[scopeIndex - 1]];
  const questions = groups.flatMap(group => group.questions).filter(question => question.options);
  const sheet = workbook.getWorksheet('Responses');
  const columnsByQuestion = new Map();
  sheet.getRow(1).eachCell((cell, column) => {
    const question = /^\s*(\d+)\./.exec(cell.text);
    if (question) columnsByQuestion.set(Number(question[1]), column);
  });

  const columns = questions.flatMap(question => {
    const column = columnsByQuestion.get(question.id);
    if (!column) return [];
    const scale = question.id === 7 || question.id === 11 ? optOutScale : standardScale;
    return [{
      column,
      options: new Map(question.options.map((answer, index) => [answer.toLowerCase(), scale[index]])),
    }];
  });
  const counts = levels.map(() => 0);
  let respondents = 0;
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    let scored = false;
    for (const {column, options} of columns) {
      const level = options.get(row.getCell(column).text.trim().toLowerCase());
      if (level == null) continue;
      counts[level] += 1;
      scored = true;
    }
    if (scored) respondents += 1;
  });

  return {
    scope: satisfactionScopes[scopeIndex],
    questionCount: questions.length,
    respondents,
    total: counts.reduce((sum, count) => sum + count, 0),
    levels: levels.map((level, index) => ({ ...level, count: counts[index] })),
  };
}
