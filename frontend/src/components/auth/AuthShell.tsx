'use client';

import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import useMeasure from 'react-use-measure';
import type { ReactNode } from 'react';
import { EASE } from './fields';

type Props = {
  /** changes when the heading changes (the form's mode), so it swaps with a print of the tape */
  id: string;
  /** a short heading saying where you are, on one strip of the landing's tape */
  tape: string;
  children: ReactNode;
};

/**
 * One auth page on the landing's hero ground, in one centred column: a short heading on a strip of the landing's
 * label tape, then the form card. Nothing else to read: the page is the form.
 * When `id` changes the heading fades out and the new tape prints in; its height glides so nothing jumps.
 */
export default function AuthShell({ id, tape, children }: Props) {
  const [ref, { height }] = useMeasure();
  return (
    <MotionConfig reducedMotion="user">
      <div className="ra-stage">
        <div className="ra-words">
          <motion.div animate={{ height: height || 'auto' }} transition={{ duration: 0.4, ease: EASE }} style={{ overflow: 'hidden' }}>
            <div ref={ref}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={id}
                  className="ra-title"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { duration: 0.2 } }}
                  exit={{ opacity: 0, transition: { duration: 0.14 } }}
                >
                  <span className="rm-tape"><span>{tape}</span></span>
                </motion.h1>
              </AnimatePresence>
            </div>
          </motion.div>
        </div>

        <div className="ra-card" id="auth">{children}</div>
      </div>
    </MotionConfig>
  );
}
