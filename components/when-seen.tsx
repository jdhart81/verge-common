'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

// Holds an animation that is drawn in style alone until its box scrolls into view, by setting
// `data-waiting` on the box (the stylesheet pauses the animation while it is set). Without
// script, or before it loads, nothing is held and the animation plays as the page opens.
export function WhenSeen({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const node = box.current;
    if (!node || !('IntersectionObserver' in window)) return;
    if (node.getBoundingClientRect().top < window.innerHeight * 0.75) return; // already in view
    setWaiting(true);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setWaiting(false);
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={className}
      ref={box}
      data-waiting={waiting ? '' : undefined}
    >
      {children}
    </div>
  );
}
