import { Mark, mergeAttributes, Node } from '@tiptap/core';
import LinkExtension from '@tiptap/extension-link';
import UnderlineExtension from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import { BoldIcon, ItalicIcon, StrikeIcon, UnderlineIcon } from '@/components/icons';

export interface TelegramMessageEditorHandle {
  insertHtml: (html: string) => void;
}

interface TelegramMessageEditorProps {
  value: string;
  variables: string[];
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}

interface VariableSuggestion {
  from: number;
  to: number;
  query: string;
}

const TelegramEmoji = Node.create({
  name: 'telegramEmoji',
  inline: true,
  group: 'inline',
  content: 'text*',
  addAttributes() {
    return {
      emojiId: {
        default: null,
        parseHTML: (element) => element.getAttribute('emoji-id'),
        renderHTML: (attributes) => ({ 'emoji-id': attributes.emojiId }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'tg-emoji[emoji-id]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['tg-emoji', mergeAttributes(HTMLAttributes), 0];
  },
});

const TelegramSpoiler = Mark.create({
  name: 'telegramSpoiler',
  parseHTML() {
    return [{ tag: 'span.tg-spoiler' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'tg-spoiler' }), 0];
  },
});

const TELEGRAM_EXTENSIONS = [
  StarterKit.configure({
    heading: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    horizontalRule: false,
    link: false,
    underline: false,
  }),
  UnderlineExtension,
  LinkExtension.configure({
    openOnClick: false,
    autolink: false,
    linkOnPaste: false,
    HTMLAttributes: { target: null, rel: null },
  }),
  TelegramEmoji,
  TelegramSpoiler,
];

function toEditorHtml(value: string): string {
  const normalized = value.replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
  return `<p>${normalized}</p>`;
}

function toTelegramHtml(value: string): string {
  return value
    .replace(/<p>([\s\S]*?)<\/p>/gi, '$1<br>')
    .replace(/<\/?p>/gi, '')
    .replace(/(?:<br>)+$/gi, '')
    .replace(/<br\s*\/?>/gi, '<br>');
}

function isSafeTelegramUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'tg:';
  } catch {
    return false;
  }
}

export const TelegramMessageEditor = forwardRef<
  TelegramMessageEditorHandle,
  TelegramMessageEditorProps
>(function TelegramMessageEditor({ value, variables, onChange, textareaRef }, ref) {
  const { t } = useTranslation();
  const onChangeRef = useRef(onChange);
  const [mode, setMode] = useState<'visual' | 'html'>('visual');
  const [linkUrl, setLinkUrl] = useState('');
  const [suggestion, setSuggestion] = useState<VariableSuggestion | null>(null);
  const matchingVariables = suggestion
    ? variables
        .filter((name) => name.toLowerCase().startsWith(suggestion.query.toLowerCase()))
        .slice(0, 8)
    : [];

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: TELEGRAM_EXTENSIONS,
    content: toEditorHtml(value),
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id: 'telegram-message-visual-editor',
        role: 'textbox',
        'aria-label': t('admin.systemNotifications.visualEditor', 'Визуальный редактор сообщения'),
        'aria-multiline': 'true',
        class: 'min-h-56 whitespace-pre-wrap break-words outline-none',
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      const selection = activeEditor.state.selection;
      const textBeforeCaret = selection.$from.parent.textBetween(
        0,
        selection.$from.parentOffset,
      );
      const match = /\{([A-Za-z_][A-Za-z0-9_]*)?$/.exec(textBeforeCaret);
      setSuggestion(
        match
          ? {
              from: selection.from - match[0].length,
              to: selection.from,
              query: match[1] ?? '',
            }
          : null,
      );
      onChangeRef.current(toTelegramHtml(activeEditor.getHTML()));
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = toTelegramHtml(editor.getHTML());
    if (current !== value) {
      editor.commands.setContent(toEditorHtml(value), { emitUpdate: false });
    }
  }, [editor, value]);

  useImperativeHandle(
    ref,
    () => ({
      insertHtml: (html) => {
        if (editor && !editor.isDestroyed) editor.chain().focus().insertContent(html).run();
      },
    }),
    [editor],
  );

  const setLink = () => {
    if (!editor || !isSafeTelegramUrl(linkUrl.trim())) return;
    editor.chain().focus().setLink({ href: linkUrl.trim() }).run();
    setLinkUrl('');
  };

  const insertVariable = (name: string) => {
    if (!suggestion) return;
    const token = `{${name}}`;
    if (mode === 'html') {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const next = value.slice(0, suggestion.from) + token + value.slice(suggestion.to);
      onChangeRef.current(next);
      setSuggestion(null);
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(suggestion.from + token.length, suggestion.from + token.length);
      });
      return;
    }
    if (!editor || editor.isDestroyed) return;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: suggestion.from, to: suggestion.to }, token)
      .run();
    setSuggestion(null);
  };

  const handleHtmlChange = (next: string, caret: number) => {
    onChangeRef.current(next);
    const match = /\{([A-Za-z_][A-Za-z0-9_]*)?$/.exec(next.slice(0, caret));
    setSuggestion(
      match
        ? { from: caret - match[0].length, to: caret, query: match[1] ?? '' }
        : null,
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={mode === 'visual' ? 'telegram-message-visual-editor' : 'system-notification-text'}
        className="text-xs font-medium text-dark-300"
      >
        {t('admin.systemNotifications.messageEditor', 'Текст сообщения')}
      </label>
      <div
        className="flex w-fit gap-1 rounded-md bg-dark-900 p-1"
        role="group"
        aria-label={t('admin.systemNotifications.editorMode', 'Режим редактора')}
      >
        <button
          type="button"
          aria-pressed={mode === 'visual'}
          onClick={() => {
            setMode('visual');
            setSuggestion(null);
          }}
          className={`rounded px-2.5 py-1.5 text-xs ${mode === 'visual' ? 'bg-dark-700 text-dark-100' : 'text-dark-400 hover:text-dark-200'}`}
        >
          {t('admin.systemNotifications.visualMode', 'Визуальный')}
        </button>
        <button
          type="button"
          aria-pressed={mode === 'html'}
          onClick={() => {
            setMode('html');
            setSuggestion(null);
          }}
          className={`rounded px-2.5 py-1.5 text-xs ${mode === 'html' ? 'bg-dark-700 text-dark-100' : 'text-dark-400 hover:text-dark-200'}`}
        >
          {t('admin.systemNotifications.htmlMode', 'HTML')}
        </button>
      </div>

      {mode === 'visual' ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-dark-700 bg-dark-900 p-1">
            <button
              type="button"
              aria-label={t('admin.systemNotifications.bold', 'Жирный')}
              aria-pressed={Boolean(editor?.isActive('bold'))}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className="rounded p-2 text-dark-200 hover:bg-dark-700"
            >
              <BoldIcon />
            </button>
            <button
              type="button"
              aria-label={t('admin.systemNotifications.italic', 'Курсив')}
              aria-pressed={Boolean(editor?.isActive('italic'))}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className="rounded p-2 text-dark-200 hover:bg-dark-700"
            >
              <ItalicIcon />
            </button>
            <button
              type="button"
              aria-label={t('admin.systemNotifications.underline', 'Подчёркнутый')}
              aria-pressed={Boolean(editor?.isActive('underline'))}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              className="rounded p-2 text-dark-200 hover:bg-dark-700"
            >
              <UnderlineIcon />
            </button>
            <button
              type="button"
              aria-label={t('admin.systemNotifications.strikethrough', 'Зачёркнутый')}
              aria-pressed={Boolean(editor?.isActive('strike'))}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              className="rounded p-2 text-dark-200 hover:bg-dark-700"
            >
              <StrikeIcon />
            </button>
            <button
              type="button"
              aria-label={t('admin.systemNotifications.spoiler', 'Спойлер')}
              aria-pressed={Boolean(editor?.isActive('telegramSpoiler'))}
              onClick={() => editor?.chain().focus().toggleMark('telegramSpoiler').run()}
              className="rounded px-2 py-1.5 text-xs text-dark-200 hover:bg-dark-700"
            >
              {t('admin.systemNotifications.spoiler', 'Спойлер')}
            </button>
            <input
              aria-label={t('admin.systemNotifications.linkUrl', 'URL ссылки')}
              type="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              className="input min-w-40 flex-1 py-1.5 text-xs"
              placeholder="https://…"
            />
            <button
              type="button"
              disabled={!isSafeTelegramUrl(linkUrl.trim())}
              onClick={setLink}
              className="rounded border border-dark-600 px-2.5 py-1.5 text-xs text-dark-200 disabled:opacity-40"
            >
              {t('admin.systemNotifications.applyLink', 'Добавить ссылку')}
            </button>
          </div>
          <div className="input min-h-56 resize-y overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-relaxed">
            <EditorContent editor={editor} />
          </div>
        </>
      ) : (
        <textarea
          id="system-notification-text"
          ref={textareaRef}
          value={value}
          onChange={(event) => handleHtmlChange(event.target.value, event.target.selectionStart)}
          rows={12}
          className="input min-h-56 resize-y font-mono text-xs leading-relaxed"
          placeholder={t(
            'admin.systemNotifications.textPlaceholder',
            'Введите текст override. Поддерживаются HTML-теги Telegram.',
          )}
          spellCheck={false}
        />
      )}
      {matchingVariables.length > 0 && suggestion && (
        <div
          role="listbox"
          aria-label={t('admin.systemNotifications.variables', 'Переменные')}
          className="flex flex-wrap gap-1.5 rounded-md border border-dark-700 bg-dark-900 p-2"
        >
          {matchingVariables.map((name) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected="false"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertVariable(name)}
              className="rounded border border-dark-700 px-2 py-1 text-xs text-accent-300 hover:border-accent-500/50"
            >
              {`{${name}}`}
            </button>
          ))}
        </div>
      )}
      <p className="text-2xs text-dark-500">
        {t(
          'admin.systemNotifications.visualEditorHint',
          'Визуальный режим сохраняет Telegram HTML. Для проверки и тонкой настройки переключитесь на исходный HTML.',
        )}
      </p>
    </div>
  );
});
