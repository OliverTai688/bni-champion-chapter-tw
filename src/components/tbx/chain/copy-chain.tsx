'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** 「複製接龍文字」: the chain in the group's own format, ready to paste back into LINE (PRD-009 R3.3). */
export function CopyChain({ text, autoFocus }: { text: string; autoFocus: boolean }) {
  const [copied, setCopied] = useState(false);
  const lines = Math.min(14, Math.max(4, text.split('\n').length + 1));

  return (
    <div className="flex flex-col gap-2">
      <textarea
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
