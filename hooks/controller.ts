import { doctorLines, HELP, paneFix, type HostFacts } from "./doctor.ts";
import { CompanionError, LIMITS, consoleCommand, bindStatus, parse, projectReading, type Binding, type Reading } from "./status.ts";
export type ReadCall = { executable: string; argv: readonly ["--project", string, "status", "--json"]; cwd: string; timeoutMs: number; maxOutputBytes: number };
export type Response = { stdout: string; stderr?: string; exitCode: number | null; durationMs?: number };
export interface Ports {
  /** Canonical session root, supplied by the host, never process.cwd or a fallback. */
  realRoot(): Promise<string>;
  executable?(): string;
  run(call: ReadCall): Promise<Response>;
  now(): number;
  publish(reading: Reading): void | Promise<void>;
  /** Opens or closes the pane; a returned string says why an open pane is not shown. */
  toggle(): void | string | Promise<void | string>;
  /** Host facts for /hub doctor; never a process, file or hub read. */
  hostFacts?(): HostFacts | Promise<HostFacts>;
}
export const COMMAND_TEXT = { hub: "Hub pane command received.", refresh: "Hub refresh requested.", doctor: "Hub doctor runs only from your own /hub doctor; it reads the hub once.", invalid: "Use /hub, /hub refresh, /hub console, /hub doctor or /hub help." } as const;
export const commandText = (argument: string, root: string): string => argument === "console" ? consoleCommand(root) : argument === "refresh" ? COMMAND_TEXT.refresh : argument === "" ? COMMAND_TEXT.hub
  : argument === "help" ? HELP.join("\n") : argument === "doctor" ? COMMAND_TEXT.doctor : COMMAND_TEXT.invalid;
/** Session-local coordinator. Retains no raw CLI output; no timers and no persistent host APIs. */
export class CompanionController {
  private generation = 0;
  private enabled = true;
  private binding?: Binding;
  private flight?: Promise<void>;
  /** The read alone, without the queued refresh the flight's cleanup may start: what doctor joins. */
  private flightRead?: Promise<void>;
  private pending = false;
  private lastStart = -Infinity;
  private last: Reading = { state: "unknown" };
  /** The generation each was made under: doctor never reuses a reading or joins a read that clear or reset retired. */
  private lastGeneration = -1;
  /** When the last reading, success or failure, arrived; a failure projection carries no fetchedAt. */
  private lastArrived = -Infinity;
  private flightGeneration = -1;
  constructor(private readonly ports: Ports) {}
  disable(): void { this.enabled = false; this.generation++; this.pending = false; this.binding = undefined; }
  /** Retire the old conversation without forgetting its established project owner or reviving an exit. */
  clearSession(): void { this.generation++; this.pending = false; this.lastStart = -Infinity; }
  /** Host selection change invalidates success, failure and cleanup from an older read. */
  reset(): void { this.generation++; this.pending = false; this.binding = undefined; this.lastStart = -Infinity; }
  async command(argument: string, origin: string, root: string): Promise<string> {
    const answer = commandText(argument, root);
    if (origin !== "composer" || !this.enabled) return answer;
    const note = argument === "" ? await this.ports.toggle() : undefined;
    // Doctor joins a current read in flight, or reuses a current reading under a second old (by when it arrived), or reads once.
    // A retired flight is not joined bare: refresh() marks it pending, so its finally runs the current read and doctor waits for that.
    const recent = this.lastGeneration === this.generation && this.ports.now() - this.lastArrived < 1000;
    if (argument === "doctor" && !recent) {
      // Start a read unless a current one is in flight (a retired one is marked pending, and its cleanup starts the current read).
      // A failed publication rejects the read; doctor reports what it has instead of an unhandled rejection.
      if (!(this.flight && this.flightGeneration === this.generation)) this.refresh().catch(() => {});
      // Wait for the read itself, never for a refresh an event queues behind it: at most the retired read, then the current one.
      for (let hop = 0; hop < 2 && this.flightRead; hop++) {
        const read = this.flightRead, generation = this.flightGeneration;
        await read.catch(() => {});
        if (generation === this.generation) break;
      }
    }
    else if (argument === "" || argument === "refresh") await this.refresh();
    if (argument === "doctor") {
      // Host facts first: a clear or exit while they are pending must not leave the retired reading selected.
      const facts = await this.ports.hostFacts?.() ?? {};
      return doctorLines(this.lastGeneration === this.generation ? this.last : { state: "unknown" }, facts).join("\n");
    }
    return note ? `${answer} The pane is not shown yet: ${note}. Fix: ${paneFix(note)}` : answer;
  }
  event(kind: "session.start" | "turn.end" | "tool.done", toolName?: string): Promise<void> {
    if (kind === "tool.done" && !/^mcp__(?:agent-hub|plugin_agent-hub_agent-hub)__hub_[a-z_]+$/.test(toolName ?? "")) return Promise.resolve();
    return this.refresh();
  }
  refresh(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    if (this.flight) { this.pending = true; return this.flight; }
    if (this.ports.now() - this.lastStart < 1000) return Promise.resolve();
    const generation = this.generation;
    const current = () => this.enabled && this.generation === generation;
    this.lastStart = this.ports.now();
    const read = async () => {
      try {
        const root = await this.ports.realRoot();
        if (!current()) return;
        if (this.binding && this.binding.root !== root) throw new CompanionError("binding");
        if (await this.ports.realRoot() !== root) throw new CompanionError("binding");
        if (!current()) return;
        const executable = this.ports.executable?.() ?? "ahub";
        const result = await this.ports.run({ executable: executable, argv: ["--project", root, "status", "--json"], cwd: root, ...LIMITS });
        if (!current()) return;
        if (await this.ports.realRoot() !== root) throw new CompanionError("binding");
        if (!current()) return;
        if ((result.durationMs ?? 0) > LIMITS.timeoutMs) throw new CompanionError("timeout");
        if (new TextEncoder().encode(result.stdout + (result.stderr ?? "")).length > LIMITS.maxOutputBytes) throw new CompanionError("oversized");
        if (result.exitCode !== 0) throw new CompanionError(result.exitCode === 1 && (result.stderr ?? "").startsWith("ahub: no hub running for ") ? "offline" : "nonzero");
        const status = parse(result.stdout);
        const binding = bindStatus(status, root, this.binding?.projectId);
        const projection = projectReading(status, binding, this.ports.now());
        if (await this.ports.realRoot() !== root) throw new CompanionError("binding");
        if (!current()) return;
        this.binding = binding;
        if (current()) { this.last = projection; this.lastGeneration = generation; this.lastArrived = this.ports.now(); await this.ports.publish(projection); }
      } catch (error) {
        if (current()) { this.last = { state: error instanceof CompanionError ? error.state : "unknown" }; this.lastGeneration = generation; this.lastArrived = this.ports.now(); await this.ports.publish(this.last); }
      }
    };
    const reading = read();
    const flight = reading.finally(async () => {
      // A stale finally must not clear a newer binding or start a disabled read.
      if (this.flight !== flight) return;
      this.flight = undefined;
      const again = this.enabled && this.pending;
      this.pending = false;
      if (again) await this.refresh();
    });
    this.flight = flight;
    this.flightRead = reading;
    this.flightGeneration = generation;
    return flight;
  }
}
