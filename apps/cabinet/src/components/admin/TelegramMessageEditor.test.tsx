// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelegramMessageEditor } from './TelegramMessageEditor';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
  }),
}));

function EditorHarness() {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  return (
    <TelegramMessageEditor
      value={value}
      variables={['FIRST_NAME', 'firstName', 'LAST_NAME']}
      onChange={setValue}
      textareaRef={textareaRef}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TelegramMessageEditor', () => {
  it('suggests and inserts matching variables after an opening brace', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(0), 0),
    );
    render(<EditorHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'HTML' }));
    const textarea = screen.getByRole('textbox', { name: 'Текст сообщения' });
    fireEvent.change(textarea, { target: { value: 'Hello {FIRST', selectionStart: 12 } });

    const suggestion = screen.getByRole('option', { name: '{FIRST_NAME}' });
    expect(screen.queryByRole('option', { name: '{firstName}' })).not.toBeNull();
    expect(screen.queryByRole('option', { name: '{LAST_NAME}' })).toBeNull();

    fireEvent.click(suggestion);
    await waitFor(() =>
      expect((textarea as HTMLTextAreaElement).value).toBe('Hello {FIRST_NAME}'),
    );
  });
});
