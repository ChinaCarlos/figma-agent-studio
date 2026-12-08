import {
  mergePreferences,
  preferencesPatchSchema,
  preferencesSchema,
  type PreferencesPatch,
  type SettingsSnapshot,
} from "../../../shared/src/settings";

/** Optimistic edits overlay server state until their own write is acknowledged. */
export class SettingsClient {
  private snapshot?: SettingsSnapshot;
  private pending: { patch: PreferencesPatch }[] = [];
  private queue = Promise.resolve();
  private listeners = new Set<() => void>();
  private view = {
    ready: false,
    saving: false,
    preferences: preferencesSchema.parse({}),
  };
  constructor(
    private send: (patch: PreferencesPatch) => Promise<SettingsSnapshot>,
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.view;
  receive(snapshot: SettingsSnapshot) {
    if (this.snapshot && snapshot.revision <= this.snapshot.revision) return;
    this.snapshot = snapshot;
    this.publish();
  }
  private publish() {
    let preferences = this.snapshot?.preferences ?? preferencesSchema.parse({});
    for (const item of this.pending)
      preferences = mergePreferences(preferences, item.patch);
    this.view = {
      ready: !!this.snapshot,
      saving: this.pending.length > 0,
      preferences,
    };
    for (const listener of this.listeners) listener();
  }
  update(input: PreferencesPatch) {
    if (!this.snapshot)
      return Promise.reject(
        Error("Connect to the local service before changing settings."),
      );
    const item = { patch: preferencesPatchSchema.parse(input) };
    this.pending.push(item);
    this.publish();
    const request = this.queue.then(async () => {
      try {
        this.receive(await this.send(item.patch));
      } finally {
        this.pending = this.pending.filter((entry) => entry !== item);
        this.publish();
      }
    });
    this.queue = request.catch(() => {});
    return request;
  }
}
