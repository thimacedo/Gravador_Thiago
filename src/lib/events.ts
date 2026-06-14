import type { ApplicationMessage } from "../types";

type Listener = (message: ApplicationMessage) => void;

const listeners = new Set<Listener>();

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publish(message: ApplicationMessage): void {
  for (const listener of listeners) {
    try {
      listener(message);
    } catch (error) {
      console.warn("events listener failed", error);
    }
  }
}
