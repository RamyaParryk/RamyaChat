import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { retain } from '../services/roomSocket';
import type { CallRequest } from '../services/callTypes';
import * as calls from '../native/callBridge';
import CallModal from '../components/calls/CallModal';
type Session = {
  key: number;
  request: CallRequest;
  release: () => void;
  stop?: () => void;
  answer?: () => void;
};
type Controls = {
  begin: (r: CallRequest) => boolean;
  endAll: () => void;
  occupied: () => boolean;
  active: boolean;
};
const Context = createContext<Controls | null>(null);
export function useCalls() {
  const value = useContext(Context);
  if (!value) throw Error('CallProvider missing');
  return value;
}
export function CallProvider({ children }: React.PropsWithChildren) {
  const current = useRef<Session | null>(null);
  const seq = useRef(0);
  const [session, setSession] = useState<Session | null>(null);
  const finish = useCallback((s: Session) => {
    if (current.current !== s) return;
    current.current = null;
    s.release();
    setSession(null);
  }, []);
  const begin = useCallback((r: CallRequest) => {
    const s = current.current;
    if (s) {
      const old = s.request;
      if (
        old.kind === 'incoming' &&
        r.kind === 'incoming' &&
        r.id &&
        r.id === old.id &&
        old.roomId === r.roomId
      ) {
        if (r.auto) {
          old.auto = true;
          s.answer?.();
        }
        return true;
      }
      return false;
    }
    if (!r.socket.connected || (r.kind === 'outgoing' && calls.busy())) return false;
    const next = { key: ++seq.current, request: r, release: retain(r.socket) };
    current.current = next;
    setSession(next);
    return true;
  }, []);
  const endAll = useCallback(() => {
    const s = current.current;
    if (!s) return;
    if (s.stop) s.stop();
    else finish(s);
  }, [finish]);
  const occupied = useCallback(() => !!current.current, []);
  const active = !!session;
  const controls = useMemo(() => ({ begin, endAll, occupied, active }), [begin, endAll, occupied, active]);
  return (
    <Context.Provider value={controls}>
      {children}
      {session && (
        <CallModal
          key={session.key}
          request={session.request}
          finish={() => finish(session)}
          register={(stop, answer) => {
            session.stop = stop;
            session.answer = answer;
          }}
        />
      )}
    </Context.Provider>
  );
}
