'use client';

import { Pencil } from 'lucide-react';
import { editChainGuestAction } from '@/app/(public)/chain/actions';
import { ActionForm, DialogButton, SubmitButton } from '@/components/tbx/client';

export interface EditableGuest {
  id: string;
  eventKey: string;
  guestName: string;
  englishName: string | null;
  industry: string | null;
  referrer: string | null;
  relationIndex: number | null;
  joinIntent: number | null;
  purpose: string | null;
  host: string | null;
  notes: string[];
  applied: boolean;
}

function Field({ label, name, value, placeholder, inputMode }: { label: string; name: string; value: string | number | null; placeholder?: string; inputMode?: 'numeric' }) {
  return (
    <label className="tb-label">
      {label}
      <input className="tb-input" name={name} defaultValue={value ?? ''} placeholder={placeholder} inputMode={inputMode} autoComplete="off" />
    </label>
  );
}

/**
 * 「編輯」 on a chain guest card (owner, 2026-12-04): fill in or fix any column right here, and the copy
 * text follows. A cleared box is saved as blank. Members and leaders only, like the page itself.
 */
export function GuestEditor({ guest, alignRight }: { guest: EditableGuest; alignRight: boolean }) {
  return (
    <DialogButton
      label={
        <>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          編輯
        </>
      }
      title={`編輯 ${guest.guestName}`}
      className={`tb-btn-quiet tb-btn-sm ${alignRight ? 'ml-auto' : ''}`}
    >
      {(close) => (
        <ActionForm action={editChainGuestAction} onSuccess={close} className="flex flex-col gap-3">
          <input type="hidden" name="noteId" value={guest.id} />
          <input type="hidden" name="eventKey" value={guest.eventKey} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="姓名" name="guestName" value={guest.guestName} />
            <Field label="英文名" name="englishName" value={guest.englishName} />
          </div>
          <Field label="專業別" name="industry" value={guest.industry} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="引薦人" name="referrer" value={guest.referrer} />
            <Field label="執事" name="host" value={guest.host} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="關係指數（1–5）" name="relationIndex" value={guest.relationIndex} inputMode="numeric" />
            <Field label="加入意願（1–5）" name="joinIntent" value={guest.joinIntent} inputMode="numeric" />
          </div>
          <Field label="尋求合作／目的" name="purpose" value={guest.purpose} />
          <Field label="備註（用「；」分開）" name="notes" value={guest.notes.join('；')} />
          <p className="text-xs text-tb-muted">
            存檔後，接龍文字會一起更新。清空的格子會存成空白。
            {guest.applied ? '這位已經匯入例會的來賓名單，那邊的資料要在例會頁另外改。' : ''}
          </p>
          <div className="flex gap-2">
            <SubmitButton pendingText="儲存中…">儲存</SubmitButton>
            <button type="button" className="tb-btn tb-btn-quiet" onClick={close}>
              取消
            </button>
          </div>
        </ActionForm>
      )}
    </DialogButton>
  );
}
