
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent
} from 'react';

import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import { getStoredUser } from '../lib/session';

import '../styles/student-dashboard.css';
import '../styles/DirectMessagesDesign.css';
type Message = {
  id: number;
  senderId: number;
  recipientId: number;
  body: string;
  createdAt: string;
};

type Student = {
  id: number;
  name: string;
};

export default function DirectMessages() {
  const { studentId } = useParams<{ studentId: string }>();

  const [student, setStudent] = useState<Student | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

/* DIRECT MESSAGE HISTORY */

const MESSAGE_BATCH_SIZE = 20;

const [visibleMessageCount, setVisibleMessageCount] =
  useState(MESSAGE_BATCH_SIZE);

const conversationRef = useRef<HTMLDivElement | null>(null);
const followLatestRef = useRef(true);

const previousScrollRef = useRef<{
  height: number;
  top: number;
} | null>(null);

const previousMessageCountRef = useRef(0);

const visibleMessages = messages.slice(-visibleMessageCount);

const hasOlderMessages =
  messages.length > visibleMessageCount;

const loadEarlierMessages = () => {
  const container = conversationRef.current;

  if (container) {
    previousScrollRef.current = {
      height: container.scrollHeight,
      top: container.scrollTop
    };
  }

  followLatestRef.current = false;

  setVisibleMessageCount((previous) =>
    Math.min(previous + MESSAGE_BATCH_SIZE, messages.length)
  );
};


  const me = getStoredUser();

  useEffect(() => {
    if (!studentId) return;

    let active = true;

    const reload = async () => {
      try {
        const response = await apiFetch(
          `/api/student/direct-messages/${studentId}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || 'Cannot load conversation.'
          );
        }

        if (active) {
          setStudent(data.student);
          setMessages(data.messages || []);
          setError('');
        }

      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Network error.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    setLoading(true);
    setMessages([]);
    setStudent(null);

    void reload();

    const timer = window.setInterval(
      () => void reload(),
      10000
    );

    return () => {
      active = false;
      window.clearInterval(timer);
    };

  }, [studentId]);


/* KEEP CHAT SCROLLING NATURAL */

useLayoutEffect(() => {
  const container = conversationRef.current;

  if (!container) return;

  const oldPosition = previousScrollRef.current;

  if (oldPosition) {
    container.scrollTop =
      oldPosition.top +
      container.scrollHeight -
      oldPosition.height;

    previousScrollRef.current = null;
    previousMessageCountRef.current = messages.length;
    return;
  }

  if (followLatestRef.current) {
    container.scrollTop = container.scrollHeight;
  }

  previousMessageCountRef.current = messages.length;
}, [messages, visibleMessageCount]);

/* RESET HISTORY WHEN OPENING ANOTHER CONVERSATION */

useEffect(() => {
  setVisibleMessageCount(MESSAGE_BATCH_SIZE);
  followLatestRef.current = true;
  previousScrollRef.current = null;
  previousMessageCountRef.current = 0;
}, [studentId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    if (!studentId || !body.trim() || sending) return;

    setSending(true);
    setError('');

    try {
      const response = await apiFetch(
        `/api/student/direct-messages/${studentId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: body.trim()
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || 'Could not send message.'
        );
      }

      setMessages(previous =>
        previous.some(m => m.id === data.message.id)
          ? previous
          : [...previous, data.message]
      );

      followLatestRef.current = true;
      setBody('');

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not send message.'
      );

    } finally {
      setSending(false);
    }
  };

  return (
    <section className="workspace-page student-dashboard dm-page">
      <div className="container student-dashboard-stack">

        <header className="sd-hero">
          <div>
            <p className="sd-eyebrow">
              Student Network
            </p>

            <h1>
              {student
                ? `Conversation with ${student.name}`
                : 'Private Messages'}
            </h1>

            <p>
              Messages are private between you and this
              classmate. New messages are checked every
              10 seconds.
            </p>
          </div>

          <Link
            className="button button-secondary"
            to="/discover-classmates"
          >
            Back to Classmates
          </Link>
        </header>

        {error && (
          <p className="sd-error" role="alert">
            {error}
          </p>
        )}
   
        
{!loading && messages.length > 0 && (
  <div className="dm-history-toolbar">
    {hasOlderMessages ? (
      <button
        type="button"
        className="button button-secondary"
        onClick={loadEarlierMessages}
      >
        Load Earlier Messages
      </button>
    ) : (
      <span>Beginning of loaded conversation</span>
    )}

    <span>
      Showing {visibleMessages.length} of {messages.length} messages
    </span>
  </div>
)}

        <div
          className="sd-panel dm-conversation"

ref={conversationRef}
onScroll={(event) => {
  const container = event.currentTarget;
  const distanceFromBottom =
    container.scrollHeight -
    container.scrollTop -
    container.clientHeight;

  followLatestRef.current = distanceFromBottom < 80;
}}

          aria-live="polite"
        >
          {loading ? (
            <p>Loading conversation...</p>
          ) : messages.length === 0 ? (
            <p>No messages yet. Start the conversation.</p>
          ) : (
           
visibleMessages.map((message, index) => {
  const mine =
    Number(message.senderId) === Number(me?.id);

  const messageDate = new Date(message.createdAt);

  const previousMessage =
    index > 0 ? visibleMessages[index - 1] : null;

  const previousDate = previousMessage
    ? new Date(previousMessage.createdAt)
    : null;

  const showDateSeparator =
    !previousDate ||
    messageDate.toDateString() !== previousDate.toDateString();

  return (
    <div key={message.id} className="dm-message-entry">
      {showDateSeparator && (
        <div className="dm-date-separator">
          <span>
            {messageDate.toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric'
            })}
          </span>
        </div>
      )}

      <article
        className={`sd-list-item dm-message-row ${
          mine ? 'dm-sent' : 'dm-received'
        }`}
      >
        <div
          className={`dm-bubble ${
            mine ? 'dm-bubble-sent' : 'dm-bubble-received'
          }`}
        >
          <strong>
            {mine ? 'You' : student?.name || 'Classmate'}
          </strong>

          <p
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere'
            }}
          >
            {message.body}
          </p>

          <small>
            {messageDate.toLocaleTimeString(undefined, {
              hour: '2-digit',
              minute: '2-digit'
            })}
          </small>
        </div>
      </article>
    </div>
  );
})

          )}
        </div>

        <form
          onSubmit={submit}
          className="sd-panel dm-compose"
        >
          <label
            htmlFor="direct-message-body"
            style={{ width: '100%' }}
          >
            Your message
          </label>

          <textarea
            id="direct-message-body"
            rows={3}
            maxLength={2000}
            required
            disabled={!student || sending || !!error}
            value={body}
            onChange={event =>
              setBody(event.target.value)
            }

            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();

                if (body.trim() && !sending && student && !error) {
                  event.currentTarget.form?.requestSubmit();
                }
              }
            }}

            placeholder="Write a private message..."
            
          />

          <button
            type="submit"
            className="button button-primary"
            disabled={
              sending ||
              !student ||
              !!error ||
              !body.trim()
            }
          >
            {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </div>
    </section>
  );
}
