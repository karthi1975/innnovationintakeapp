export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * Sample directory for local runs (ADR-9 mock). Implements the shared `DirectoryClient` port over a
 * fixed list of invented people, and can be switched to "down" to exercise the typed fallback (D-33).
 * Reached only through the `@platform` alias.
 */
import type { DirectoryClient, Person } from '@intake/shared/ports/platform';
import { useSyncExternalStore } from 'react';
import type { DirectorySimulation } from '../types.ts';

export const SAMPLE_PEOPLE: readonly Person[] = [
  { oid: 'mock-0001', displayName: 'Maria Gomez', mail: 'm.gomez@example.org', department: 'Nursing Informatics' },
  { oid: 'mock-0002', displayName: 'Marcus Lee', mail: 'marcus.lee@example.org', department: 'Pharmacy' },
  { oid: 'mock-0003', displayName: 'Mark Tanaka', mail: 'm.tanaka@example.org', department: 'Radiology' },
  { oid: 'mock-0004', displayName: 'Priya Raman', mail: 'p.raman@example.org', department: 'Data Science' },
  { oid: 'mock-0005', displayName: 'Daniel Okafor', mail: 'd.okafor@example.org', department: 'Surgery' },
  { oid: 'mock-0006', displayName: 'Hannah Berg', mail: 'h.berg@example.org', department: 'Compliance' },
  { oid: 'mock-0007', displayName: 'Samuel Ortiz', mail: 's.ortiz@example.org', department: 'Emergency Medicine' },
  { oid: 'mock-0008', displayName: 'Rachel Kim', mail: 'r.kim@example.org', department: 'Security' },
  { oid: 'mock-0009', displayName: 'Marta Svensson', mail: 'marta.svensson@example.org', department: 'Oncology' },
  { oid: 'mock-0010', displayName: 'Maya Patel', mail: 'maya.patel@example.org', department: 'Pediatrics' },
  { oid: 'mock-0011', displayName: 'Mason Clarke', mail: 'mason.clarke@example.org', department: 'Facilities' },
];

const MIN_CHARS = 2;
const PAGE = 10;

export class MockDirectoryClient implements DirectoryClient {
  private isDown = false;
  private readonly listeners = new Set<() => void>();

  down(): boolean {
    return this.isDown;
  }

  setDown(value: boolean): void {
    if (value === this.isDown) return;
    this.isDown = value;
    for (const l of this.listeners) l();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  async search(text: string): Promise<Person[]> {
    if (this.isDown) throw new Error('The sample directory is switched off (simulated outage).');
    const needle = text.trim().toLowerCase();
    if (needle.length < MIN_CHARS) return [];
    return SAMPLE_PEOPLE.filter((p) => p.displayName.toLowerCase().includes(needle) || p.mail.toLowerCase().includes(needle)).slice(0, PAGE);
  }

  async me(): Promise<Pick<Person, 'displayName' | 'mail' | 'department'>> {
    if (this.isDown) throw new Error('The sample directory is switched off (simulated outage).');
    return { displayName: 'Jordan Doe', mail: 'j.doe@example.org', department: 'Nursing Informatics' };
  }
}

export const mockDirectory = new MockDirectoryClient();

export function useDirectorySimulation(): DirectorySimulation {
  const down = useSyncExternalStore(mockDirectory.subscribe, () => mockDirectory.down());
  return { available: true, down, setDown: (value) => mockDirectory.setDown(value) };
}
