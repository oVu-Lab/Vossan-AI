import React, { useContext } from 'react';
import { motion } from 'motion/react';
import { StaticHud } from './sections/MarketingLayout';

// Only imported by the two lazy previews. Static mode never creates a projection node.
export function LockRail({ id }: { id: string }) {
  const fixed = useContext(StaticHud);
  const props = { className: 'wx-lock-rail', 'aria-hidden': true } as const;
  return fixed ? <i {...props} /> : (
    <motion.i {...props} layout="position" layoutId={id}
      transition={{ type: 'spring', stiffness: 640, damping: 38, mass: 0.76 }} />
  );
}
