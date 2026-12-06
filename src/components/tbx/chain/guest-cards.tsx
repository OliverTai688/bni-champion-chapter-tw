import { CircleAlert } from 'lucide-react';
import { GuestEditor } from '@/components/tbx/chain/guest-editor';
import type { ChainEntry } from '@/lib/a-qi/talent-chain';
import type { ChainGuestView } from '@/server/a-qi/talent-chain';

/** One date's guests on the chain pages (PRD-009 R3). Each card has 「編輯」 (members and leaders open these pages). */

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-16 shrink-0 text-tb-muted">{label}</dt>
      <dd className="min-w-0 flex-1">{value}</dd>
    </div>
  );
}

export function asChainEntry(guest: ChainGuestView): ChainEntry {
  return {
    line: 0,
    raw: '',
    number: guest.number,
    guestName: guest.guestName,
    englishName: guest.englishName,
    industry: guest.industry,
    referrer: guest.referrer,
    relationIndex: guest.relationIndex,
    joinIntent: guest.joinIntent,
    purpose: guest.purpose,
    host: guest.host,
    notes: guest.notes,
  };
}

export function GuestCards({ eventKey, guests, focus }: { eventKey: string; guests: ChainGuestView[]; focus: string | null }) {
  return (
    <ol className="flex flex-col gap-3">
      {guests.map((guest) => (
        <li key={guest.id} id={`guest-${guest.id}`} className={`tb-card flex flex-col gap-2 p-4 ${focus === guest.id ? 'ring-2 ring-tb-gold' : ''}`}>
          <div className="flex items-baseline gap-2">
            <span className="tb-chip tb-chip-gold tb-num">{guest.number}</span>
            <h3 className="text-base font-bold">
              {guest.guestName}
              {guest.englishName ? <span className="ml-1 text-sm font-normal text-tb-muted">{guest.englishName}</span> : null}
            </h3>
            {guest.pending ? (
              <span className="tb-chip tb-chip-late ml-auto flex items-center gap-1">
                <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                待確認
              </span>
            ) : null}
            <GuestEditor
              alignRight={!guest.pending}
              guest={{
                id: guest.id,
                eventKey,
                guestName: guest.guestName,
                englishName: guest.englishName,
                industry: guest.industry,
                referrer: guest.referrer,
                relationIndex: guest.relationIndex,
                joinIntent: guest.joinIntent,
                purpose: guest.purpose,
                host: guest.host,
                notes: guest.notes,
                applied: guest.applied,
              }}
            />
          </div>
          <dl className="flex flex-col gap-1">
            <Fact label="專業別" value={guest.industry} />
            <Fact label="引薦人" value={guest.referrerMemberName ?? guest.referrer} />
            <Fact label="執事" value={guest.hostMemberName ?? guest.host} />
            <Fact label="關係指數" value={guest.relationIndex ? String(guest.relationIndex) : null} />
            <Fact label="加入意願" value={guest.joinIntent ? String(guest.joinIntent) : null} />
            <Fact label="目的" value={guest.purpose} />
            <Fact label="備註" value={guest.notes.length > 0 ? guest.notes.join('；') : null} />
          </dl>
          {guest.missing.length > 0 ? (
            <p className="text-xs text-tb-muted">
              待補：{guest.missing.join('、')}。有確定的資料按「編輯」直接補，或在群組貼更新後的接龍、@阿麒 說都可以。
            </p>
          ) : null}
          {guest.conflicts.length > 0 ? <p className="text-xs text-tb-muted">{guest.conflicts.join('；')}，請幹部確認。</p> : null}
        </li>
      ))}
    </ol>
  );
}
