import { createContext, useContext } from "react";
import type { Session } from "./api";

export type SessionState = {
  data?: Session | null;
  error?: Error;
  isPending: boolean;
};

export const SessionContext = createContext<SessionState>({ data: undefined, isPending: true });

export function useSession() {
  return useContext(SessionContext);
}
