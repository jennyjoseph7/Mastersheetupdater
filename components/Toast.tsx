'use client';
import { createContext, useContext, useState, ReactNode, useCallback, useRef } from 'react';

interface ToastCtx { showToast: (msg: string, duration?: number) => void; }
const ToastCtx = createContext<ToastCtx>({ showToast: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('');
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(2000);
  const startTimeRef = useRef(0);

  const startTimer = useCallback((ms: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    startTimeRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setVisible(false);
    }, ms);
  }, []);

  const showToast = useCallback((message: string, duration = 2000) => {
    setMsg(message);
    setVisible(true);
    remainingRef.current = duration;
    startTimer(duration);
  }, [startTimer]);

  const handleMouseEnter = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startTimeRef.current));
    }
  };

  const handleMouseLeave = () => {
    if (visible) startTimer(remainingRef.current);
  };

  return (
    <ToastCtx.Provider value={{ showToast }}>
      {children}
      {visible && (
        <div
          className="toast show"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
