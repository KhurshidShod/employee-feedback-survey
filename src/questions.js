const performance = ['Excellent', 'Good', 'Average', 'Poor', 'Very poor'];
const frequency = ['Always', 'Most of the time', 'Sometimes', 'Rarely', 'Never'];
const satisfaction = ['Very satisfied', 'Satisfied', 'Neutral', 'Dissatisfied', 'Very dissatisfied'];

export const sections = [
  {
    title: "Manager's Performance",
    questions: [
      { id: 1, text: "How would you rate your Manager's overall performance?", options: performance },
      { id: 2, text: "Does your Manager communicate clearly, listen to your concerns, and treat employees fairly and respectfully?", options: frequency },
      { id: 3, text: "How satisfied are you with your Manager's ability to solve problems, make decisions, and support employees?", options: satisfaction },
    ],
  },
  {
    title: "Manager's Assistant's Performance",
    questions: [
      { id: 4, text: "How would you rate your Manager's Assistant's overall performance?", options: performance },
      { id: 5, text: "Does your Manager's Assistant respond promptly, communicate professionally, and complete assigned responsibilities on time?", options: frequency },
      { id: 6, text: "Are you satisfied with the support and assistance you receive from your Manager's Assistant?", options: satisfaction },
    ],
  },
  {
    title: 'Salary & Job Satisfaction',
    questions: [
      { id: 7, text: 'Do you believe your salary is fair considering your responsibilities, workload, and performance?', options: ['Yes, completely', 'Mostly', 'Partially', 'No', 'Prefer not to answer'] },
      { id: 8, text: 'How satisfied are you with your current position, workload, and working conditions?', options: satisfaction },
      { id: 9, text: 'Do you feel your work, responsibilities, and contributions are recognized and appreciated by management?', options: frequency },
    ],
  },
  {
    title: 'Company Rules, Policies & Charges',
    questions: [
      { id: 10, text: 'What is your opinion about the new company rules and policies?', options: ['Very positive', 'Mostly positive', 'Neutral', 'Mostly negative', 'Very negative'] },
      { id: 11, text: "Do you believe the company's new rules and charges are reasonable, fair, and properly explained to employees?", options: ['Yes', 'Mostly', 'Some of them are reasonable', 'No', "I don't have enough information"] },
      { id: 12, text: 'Do you feel employees are given enough opportunity to understand, discuss, and provide feedback about new rules before they are implemented?', options: ['Yes, always', 'Usually', 'Sometimes', 'Rarely', 'Never'] },
    ],
  },
  {
    title: 'Overall Feedback & Suggestions',
    questions: [
      { id: 13, text: 'What is the biggest thing you would like management to improve?' },
      { id: 14, text: 'What do you appreciate most about the company, and what do you think we should continue doing?' },
      { id: 15, text: 'If you could change one thing about the company, management, or working environment, what would it be?' },
    ],
  },
];

export const questions = sections.flatMap(section => section.questions);
export const LONG_ANSWER_LIMIT = 3000;
