'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

export interface CopyChoice {
  label: string;
  text: string;
}

/**
 * 「複製接龍文字」: the chain in the group's own format, ready to paste back into LINE (PRD-009 R3.3).
 * With more than one choice (every date from this one on, or only this date) the first is the default.
 */
export function CopyChain({ choices, autoFocus }: { choices: CopyChoice[]; autoFocus: boolean }) {
  const [copied, setCopied] = useState(false);
  const [picked, setPicked] = useState(0);
  const text = choices[picked]?.text ?? '';
  const box = useRef<HTMLTextAreaElement>(null);
  const lines = Math.max(4, text.split('\n').length + 1);

  // As tall as the whole text, wrapped lines included, so no later date hides inside the box.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const fit = () => {
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight + 2}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [text]);

  return (
    <div className="flex flex-col gap-2">
      {choices.length > 1 ? (
        <div className="flex gap-1" aria-label="複製範圍">
          {choices.map((choice, index) => (
            <button
              key={choice.label}
              type="button"
              aria-pressed={index === picked}
              className={`tb-btn tb-btn-sm shrink-0 ${index === picked ? '' : 'tb-btn-quiet'}`}
              onClick={() => {
                setPicked(index);
                setCopied(false);
              }}
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        ref={box}
        readOnly
        value={text}
        rows={lines}
        autoFocus={autoFocus}
        onFocus={(event) => event.currentTarget.select()}
        className="tb-textarea w-full resize-none font-mono text-xs leading-relaxed"
        aria-label="接龍文字"
      />
      <button
        type="button"
        className="tb-btn self-start"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {copied ? '已複製，回 LINE 貼上' : '複製接龍文字'}
      </button>
    </div>
  );
}
