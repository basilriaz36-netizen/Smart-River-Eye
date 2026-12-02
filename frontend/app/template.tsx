"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

/** Route transition: every page fades and rises in. MotionConfig (providers) respects reduced motion. */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
