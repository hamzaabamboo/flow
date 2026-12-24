import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { Space } from '../../contexts/SpaceContext';
import { describeAiError } from '../../utils/ai-error';
import { CHAT_KEY } from '../../utils/offline-cache';
import type { CommandSuggestion } from '../CommandBar/commandActions';

export type SuggestionStatus = 'open' | 'confirmed' | 'dismissed';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestion?: CommandSuggestion;
  status?: SuggestionStatus;
}

type Conversations = Record<Space, ChatMessage[]>;

const SAVED_LIMIT = 100;
const HISTORY_LIMIT = 20;
const TEXT_LIMIT = 4000;
const NO_ANSWER = 'No answer arrived.';
const NO_CONVERSATIONS: Conversations = { work: [], personal: [] };

const OUTCOMES: Record<SuggestionStatus, string> = {
  open: 'not confirmed yet',
  confirmed: 'confirmed and done',
  dismissed: 'declined'
};

function readSaved(): Conversations {
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_KEY) ?? '{}') as Partial<Conversations>;
    return {
      work: Array.isArray(saved.work) ? saved.work : [],
      personal: Array.isArray(saved.personal) ? saved.personal : []
    };
  } catch {
    localStorage.removeItem(CHAT_KEY);
    return NO_CONVERSATIONS;
  }
}

const toTurn = ({ role, content, suggestion, status = 'open' }: ChatMessage) => {
  const note = suggestion ? `\n[${suggestion.description}: ${OUTCOMES[status]}]` : '';
  return { role, content: `${content}${note}`.slice(0, TEXT_LIMIT) };
};

export function useChat(space: Space) {
  const [conversations, setConversations] = useState(NO_CONVERSATIONS);
  const [waiting, setWaiting] = useState<Record<Space, boolean>>({ work: false, personal: false });
  const [problem, setProblem] = useState(NO_ANSWER);
  const requests = useRef<Record<Space, number>>({ work: 0, personal: 0 });
  const messages = conversations[space];

  useEffect(() => setConversations(readSaved()), []);

  useEffect(() => {
    if (conversations === NO_CONVERSATIONS) return;
    localStorage.setItem(CHAT_KEY, JSON.stringify(conversations));
  }, [conversations]);

  const update = (change: (current: ChatMessage[]) => ChatMessage[]) =>
    setConversations((current) => ({
      ...current,
      [space]: change(current[space]).slice(-SAVED_LIMIT)
    }));

  const ask = async (question: ChatMessage, earlier: ChatMessage[]) => {
    requests.current[space] += 1;
    const request = requests.current[space];
    const isCurrent = () => requests.current[space] === request;
    setWaiting((current) => ({ ...current, [space]: true }));
    setProblem(NO_ANSWER);

    try {
      const { data, error } = await api.api.chat.post({
        message: question.content,
        space,
        history: earlier.slice(-HISTORY_LIMIT).map(toTurn)
      });
      if (!isCurrent()) return;
      if (error || !data || !('reply' in data)) {
        setProblem(describeAiError(error, NO_ANSWER));
        throw new Error('Chat answer failed');
      }

      const { reply, suggestion } = data;
      update((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: reply,
          ...(suggestion && { suggestion, status: 'open' as const })
        }
      ]);
    } catch (error) {
      console.error('Chat failed:', error);
    } finally {
      if (isCurrent()) setWaiting((current) => ({ ...current, [space]: false }));
    }
  };

  const send = (text: string) => {
    const content = text.trim();
    if (!content || waiting[space]) return;
    const question: ChatMessage = { id: crypto.randomUUID(), role: 'user', content };
    update((current) => [...current, question]);
    void ask(question, messages);
  };

  const retry = () => {
    const question = messages.at(-1);
    if (question?.role === 'user') void ask(question, messages.slice(0, -1));
  };

  const settle = (id: string, status: SuggestionStatus) =>
    update((current) =>
      current.map((message) => (message.id === id ? { ...message, status } : message))
    );

  const clear = () => {
    requests.current[space] += 1;
    setWaiting((current) => ({ ...current, [space]: false }));
    update(() => []);
  };

  const isWaiting = waiting[space];
  const isUnanswered = !isWaiting && messages.at(-1)?.role === 'user';

  return { messages, isWaiting, isUnanswered, problem, send, retry, settle, clear };
}
