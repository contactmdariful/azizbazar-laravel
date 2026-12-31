import { useSyncExternalStore } from 'react';
import { currentSession, onSession } from './api';

export const useSession = () => useSyncExternalStore((cb) => onSession(cb), currentSession, currentSession);
