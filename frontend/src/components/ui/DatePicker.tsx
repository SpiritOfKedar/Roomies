'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import clsx from 'clsx';
import { Icon } from '@/components/Icon';

export interface DatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  required?: boolean;
  minDate?: Date;
  placeholder?: string;
  className?: string;
}

function toIso(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

const POPOVER_W = 280;
const GAP = 8;
const EDGE = 12;

/** Phones get a bottom sheet; the popover is for pointer-sized screens. */
function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return phone;
}

type Placement = { top: number; left: number; origin: 'top' | 'bottom' };

export default function DatePicker({
  value,
  onChange,
  label,
  required,
  minDate: minDateProp,
  placeholder = 'Pick a date',
  className,
}: DatePickerProps) {
  // Compare whole days: callers often pass `new Date()`, whose time of day would
  // otherwise make today's midnight "before" the minimum and disable today.
  const minDate = startOfDay(minDateProp ?? new Date());
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const phone = useIsPhone();
  const selected = value ? parseISO(value) : null;
  const [viewMonth, setViewMonth] = useState(() => selected ?? new Date());

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (selected) setViewMonth(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  // Outside click closes (the calendar lives in a portal, so check both nodes).
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open]);

  // Escape closes the calendar only, not a modal it sits in (capture runs first).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, close]);

  // Desktop popover: anchor to the trigger, flip above when there's no room below.
  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    const pop = popRef.current;
    if (!trigger || !pop) return;
    const r = trigger.getBoundingClientRect();
    const h = pop.offsetHeight;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const flip = below < h && above > below;
    const top = flip ? Math.max(EDGE, r.top - GAP - h) : Math.min(r.bottom + GAP, vh - EDGE - h);
    const left = Math.min(Math.max(EDGE, r.left), vw - EDGE - POPOVER_W);
    setPlace({ top, left, origin: flip ? 'bottom' : 'top' });
  }, []);

  useLayoutEffect(() => {
    if (!open || phone) return;
    reposition();
    // capture: also catches scrolling inside a modal body
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open, phone, reposition, viewMonth]);

  useEffect(() => {
    if (!open) setPlace(null);
  }, [open]);

  const monthStart = startOfMonth(viewMonth);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const gridEnd = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const pick = (d: Date) => {
    if (isBefore(d, minDate)) return;
    onChange(toIso(d));
    close();
  };

  const calendar = (
    <>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setViewMonth((m) => subMonths(m, 1))}
          className={clsx(
            'flex items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900',
            phone ? 'size-10' : 'size-8',
          )}
          aria-label="Previous month"
        >
          <Icon name="chevron_left" size={18} />
        </button>
        <span className={clsx('font-bold text-neutral-900', phone ? 'text-base' : 'text-sm')}>
          {format(viewMonth, 'MMMM yyyy')}
        </span>
        <button
          type="button"
          onClick={() => setViewMonth((m) => addMonths(m, 1))}
          className={clsx(
            'flex items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900',
            phone ? 'size-10' : 'size-8',
          )}
          aria-label="Next month"
        >
          <Icon name="chevron_right" size={18} />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold uppercase tracking-wider text-neutral-400">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className={clsx('grid grid-cols-7', phone ? 'gap-1' : 'gap-0.5')}>
        {days.map((day) => {
          const disabled = isBefore(day, minDate);
          const selectedDay = selected && isSameDay(day, selected);
          const inMonth = isSameMonth(day, viewMonth);
          return (
            <button
              key={day.toISOString()}
              type="button"
              disabled={disabled}
              onClick={() => pick(day)}
              aria-pressed={!!selectedDay}
              aria-label={format(day, 'EEEE, MMMM d, yyyy')}
              className={clsx(
                'flex items-center justify-center rounded-lg font-medium transition-all',
                phone ? 'h-11 w-full text-[15px]' : 'size-9 text-sm',
                !inMonth && 'text-neutral-300',
                inMonth && !disabled && 'text-neutral-700 hover:bg-neutral-100',
                disabled && 'cursor-not-allowed text-neutral-200',
                isToday(day) && !selectedDay && inMonth && 'font-bold text-neutral-900 ring-1 ring-neutral-400',
                selectedDay && 'bg-neutral-900 text-white hover:bg-neutral-800',
              )}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex gap-2 border-t border-neutral-100 pt-3">
        <button
          type="button"
          onClick={() => pick(startOfDay(new Date()))}
          className={clsx(
            'flex-1 rounded-lg bg-neutral-100 font-semibold text-neutral-700 hover:bg-neutral-200',
            phone ? 'py-2.5 text-sm' : 'py-1.5 text-xs',
          )}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            const next = new Date();
            next.setDate(next.getDate() + 7);
            pick(startOfDay(next));
          }}
          className={clsx(
            'flex-1 rounded-lg bg-neutral-100 font-semibold text-neutral-700 hover:bg-neutral-200',
            phone ? 'py-2.5 text-sm' : 'py-1.5 text-xs',
          )}
        >
          +1 week
        </button>
      </div>
    </>
  );

  return (
    <div ref={rootRef} className={clsx('relative', className)}>
      {label && (
        <label className="mb-1.5 block text-sm font-semibold text-neutral-800">{label}</label>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={clsx(
          'flex h-11 w-full items-center justify-between rounded-lg border px-3 text-left text-sm transition-all',
          open
            ? 'border-neutral-900 bg-white ring-1 ring-neutral-900'
            : 'border-transparent bg-[rgb(118_118_128/0.08)] hover:bg-[rgb(118_118_128/0.12)]',
        )}
      >
        <span className={value ? 'font-medium text-neutral-900' : 'text-neutral-400'}>
          {value ? format(parseISO(value), 'EEE, MMM d, yyyy') : placeholder}
        </span>
        <Icon name="event" size={18} className="text-neutral-400" />
      </button>
      {required && !value && (
        <input tabIndex={-1} className="pointer-events-none absolute opacity-0" required readOnly value="" />
      )}

      {/* Portalled so a modal's scroll area or footer can't clip it. */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open &&
              (phone ? (
                <motion.div
                  key="sheet"
                  className="app-glass fixed inset-0 z-[70] flex flex-col justify-end"
                  initial={{ opacity: 1 }}
                  // hold the wrapper until the sheet has slid out
                  exit={{ opacity: 1, transition: { duration: 0.3 } }}
                >
                  <motion.button
                    type="button"
                    aria-label="Close calendar"
                    onClick={close}
                    className="absolute inset-0 bg-black/30"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  />
                  <motion.div
                    ref={popRef}
                    role="dialog"
                    aria-label={label ?? 'Choose a date'}
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ type: 'spring', stiffness: 380, damping: 36 }}
                    className="glass-sheet relative rounded-t-3xl px-4 pt-2"
                    style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
                  >
                    <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-neutral-300" />
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-sm font-semibold text-neutral-500">{label ?? 'Choose a date'}</span>
                      <button
                        type="button"
                        onClick={close}
                        aria-label="Close"
                        className="flex size-8 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                      >
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                    {calendar}
                  </motion.div>
                </motion.div>
              ) : (
                <motion.div
                  key="popover"
                  ref={popRef}
                  role="dialog"
                  aria-label={label ?? 'Choose a date'}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: place ? 1 : 0, scale: place ? 1 : 0.96 }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="app-glass glass-sheet fixed z-[70] rounded-2xl p-4"
                  style={{
                    width: POPOVER_W,
                    top: place?.top ?? -9999,
                    left: place?.left ?? -9999,
                    transformOrigin: place?.origin === 'bottom' ? 'bottom left' : 'top left',
                  }}
                >
                  {calendar}
                </motion.div>
              ))}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
