const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { schoolFilter } = require('../middleware/auth');
const { requireAi, clean } = require('../utils/llm');
const { buildSnapshot } = require('../utils/snapshot');
const { writeBrief, answerQuestion } = require('../utils/insights');

// Weekly safety brief: the numbers come from the database, the AI only turns them into readable sentences.
exports.brief = asyncHandler(async (req, res) => {
  requireAi();
  const snapshot = await buildSnapshot({ schoolId: schoolFilter(req.user, req.query.school) });
  const { text, model } = await writeBrief(snapshot);
  res.json({ data: { text, model, generatedAt: snapshot.generatedAt, snapshot } });
});

// "Ask your data": answers only from the same snapshot, so it cannot quote a figure that is not in the database.
exports.ask = asyncHandler(async (req, res) => {
  requireAi();
  const question = clean(req.body && req.body.question, 300);
  if (question.length < 3) throw new ApiError(400, 'Please type a question (at least 3 characters)');
  const snapshot = await buildSnapshot({ schoolId: schoolFilter(req.user, req.body.school || req.query.school) });
  const { text, model } = await answerQuestion(snapshot, question);
  res.json({ data: { question, answer: text, model, generatedAt: snapshot.generatedAt } });
});
