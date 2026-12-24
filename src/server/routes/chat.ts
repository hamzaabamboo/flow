import { Elysia, t } from 'elysia';
import { chatAssistant } from '../../mastra/agents/chatAssistant';
import { withAuth } from '../auth/withAuth';
import {
  askFirst,
  buildChatPrompt,
  findFault,
  loadOpenTasks,
  loadPlans,
  nameLastDay,
  readChatAnswer,
  readQuestion,
  type ChatQuestion,
  type ChatTurn
} from '../services/chat-context';
import { loadCommandBoards } from '../services/command-context';
import { suggestAction, type SuggestedAction } from '../services/command-suggestion';
import { limitAiUse } from '../utils/ai-limit';
import { errorResponse } from '../utils/errors';

const ANSWER_TIMEOUT_MS = 20_000;
const HISTORY_LIMIT = 20;
const TEXT_LIMIT = 4000;

interface ChatReply {
  reply: string;
  suggestion: SuggestedAction | null;
}

const fromFirstQuestion = (history: ChatTurn[]) => {
  const start = history.findIndex(({ role }) => role === 'user');
  return start === -1 ? [] : history.slice(start);
};

async function askAssistant(
  messages: ChatTurn[],
  question: ChatQuestion,
  abortSignal = AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  attemptsLeft = 2
): Promise<ReturnType<typeof readChatAnswer> | null> {
  let answer: ReturnType<typeof readChatAnswer> | null = null;
  let fault = '';
  try {
    const { text } = await chatAssistant.generate(messages, {
      abortSignal,
      providerOptions: { google: { structuredOutputs: true } }
    });
    answer = readChatAnswer(text);
    fault = findFault(answer.reply, question);
    if (!fault) return answer;
  } catch (error) {
    console.error('Chat answer failed:', error);
  }
  if (attemptsLeft === 1 || abortSignal.aborted) return answer;

  const content = `${messages.at(-1)!.content} ${fault}`.trim();
  const again: ChatTurn[] = [...messages.slice(0, -1), { role: 'user', content }];
  return (await askAssistant(again, question, abortSignal, attemptsLeft - 1)) ?? answer;
}

export const chatRoutes = new Elysia({ prefix: '/chat' }).use(withAuth()).post(
  '/',
  async ({ body, db, user, set }) => {
    const { message, space, history = [] } = body;
    const userBoards = await loadCommandBoards(db, user.id, space);
    const [openTasks, plans] = await Promise.all([
      loadOpenTasks(db, user.id, userBoards),
      loadPlans(db, user.id, space)
    ]);

    const question = readQuestion(message, history, openTasks, plans);
    const prompt = buildChatPrompt(message, space, userBoards, openTasks, plans, question);
    const turns = [...fromFirstQuestion(history), { role: 'user' as const, content: prompt }];
    const answer = await askAssistant(turns, question);
    if (!answer) {
      set.status = 502;
      return errorResponse('The assistant did not answer. Please try again');
    }

    const { reply, action } = answer;
    const unasked = { reply: nameLastDay(answer, question), suggestion: null };
    if (!action) return unasked satisfies ChatReply;

    const suggested = await suggestAction(action, {
      db,
      userId: user.id,
      userBoards,
      text: message,
      space,
      knownTask: openTasks.find(({ task }) => task.id === action.taskId)
    });
    if (!suggested) return unasked satisfies ChatReply;
    if ('problem' in suggested) {
      return {
        reply: question.isJapanese
          ? '当てはまるタスクまたは列が見つかりません。どれのことですか？'
          : `${suggested.problem}. Which one do you mean?`,
        suggestion: null
      } satisfies ChatReply;
    }
    return { reply: askFirst(reply, question), suggestion: suggested } satisfies ChatReply;
  },
  {
    beforeHandle: limitAiUse,
    body: t.Object({
      message: t.String({ minLength: 1, maxLength: TEXT_LIMIT, pattern: '\\S' }),
      space: t.Union([t.Literal('work'), t.Literal('personal')]),
      history: t.Optional(
        t.Array(
          t.Object({
            role: t.Union([t.Literal('user'), t.Literal('assistant')]),
            content: t.String({ maxLength: TEXT_LIMIT })
          }),
          { maxItems: HISTORY_LIMIT }
        )
      )
    })
  }
);
