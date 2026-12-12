import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  ProjectId,
  ScopedProjectRef,
  ScopedThreadRef,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent } from "react";

import { isCommandPaletteOpen } from "~/commandPaletteBus";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { resolveShortcutCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { isModelPickerOpen } from "~/modelPickerVisibility";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { threadShortcutContext } from "../Sidebar.logic";

// Fork: one sidebar tab per environment. Its state and shortcuts live here, not in upstream's
// sidebar store and keydown handler, so upstream's edits there never conflict with the fork.

interface EnvironmentTab {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

const TAB_STORAGE_KEY = "t3code:fork:sidebar-environment-tab";
const StoredTab = Schema.NullOr(Schema.String);

/** The environment list arrives in no fixed order, so Local leads and the rest sort by name. */
function sortEnvironmentTabs<T extends EnvironmentTab>(
  environments: ReadonlyArray<T>,
  primaryEnvironmentId: EnvironmentId | null,
): T[] {
  return environments.toSorted(
    (a, b) =>
      Number(b.environmentId === primaryEnvironmentId) -
        Number(a.environmentId === primaryEnvironmentId) ||
      a.label.localeCompare(b.label) ||
      a.environmentId.localeCompare(b.environmentId),
  );
}

/**
 * The chosen tab, kept across reloads. Once a second environment exists exactly one is chosen,
 * falling back to the primary environment; with one environment there are no tabs.
 */
export function useSidebarEnvironmentTab(
  environments: ReadonlyArray<EnvironmentTab>,
  primaryEnvironmentId: EnvironmentId | null,
) {
  const [stored, setStored] = useLocalStorage(TAB_STORAGE_KEY, null, StoredTab);
  const chosen =
    environments.length < 2
      ? null
      : (environments.find((environment) => environment.environmentId === stored)?.environmentId ??
        primaryEnvironmentId);
  return [chosen, setStored] as const;
}

/**
 * Narrows the project scope's `environmentId:projectId` keys to the chosen tab. A tab alone covers
 * all its projects, including the scratch project behind threads without one.
 */
export function scopeProjectKeysToEnvironment(
  environmentId: EnvironmentId | null,
  projectScopedKeys: Set<string> | null,
  scopedProjectGroups: ReadonlyArray<{ readonly memberProjectRefs: readonly ScopedProjectRef[] }>,
  projects: ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly id: ProjectId }>,
): Set<string> | null {
  if (environmentId === null) return projectScopedKeys;
  const refs =
    scopedProjectGroups.length > 0
      ? scopedProjectGroups.flatMap((group) => group.memberProjectRefs)
      : projects.map((project) => ({
          environmentId: project.environmentId,
          projectId: project.id,
        }));
  return new Set(
    refs
      .filter((ref) => ref.environmentId === environmentId)
      .map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );
}

/** Opening a thread from another environment, which widens the scope to reveal it, switches to its tab. */
export function useRevealedEnvironmentTab(
  revealWidensScope: boolean,
  routeEnvironmentId: EnvironmentId | undefined,
  setTab: (environmentId: string | null) => void,
) {
  const onReveal = useEffectEvent((environmentId: EnvironmentId | undefined) =>
    setTab(environmentId ?? null),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes a route reveal's environment back to the persisted tab, as the sidebar does for its project scope
  useEffect(() => {
    // A reveal can stay widened while the route moves to another environment's thread.
    if (revealWidensScope) onReveal(routeEnvironmentId);
  }, [revealWidensScope, routeEnvironmentId]);
}

/** One tab per environment, so local and remote threads never share a list. */
export function SidebarEnvironmentTabs(props: {
  readonly environments: ReadonlyArray<EnvironmentTab>;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly selectedEnvironmentId: EnvironmentId | null;
  readonly routeThreadRef: ScopedThreadRef | null;
  readonly onChange: (environmentId: EnvironmentId) => void;
}) {
  const environments = sortEnvironmentTabs(props.environments, props.primaryEnvironmentId);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const gt = useGT();

  // `sidebar.previousEnvironment`/`nextEnvironment` (Cmd-Shift-[ and ]) step through the tabs.
  const onWindowKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
      return;
    }
    const command = resolveShortcutCommand(event, keybindings, {
      platform: navigator.platform,
      context: threadShortcutContext(props.routeThreadRef),
    });
    const step =
      command === "sidebar.previousEnvironment"
        ? -1
        : command === "sidebar.nextEnvironment"
          ? 1
          : 0;
    if (step === 0 || environments.length < 2) return;
    event.preventDefault();
    event.stopPropagation();
    const current = environments.findIndex(
      (tab) => tab.environmentId === props.selectedEnvironmentId,
    );
    props.onChange(
      environments[(current + step + environments.length) % environments.length]!.environmentId,
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keydown for the environment tab shortcuts
  useEffect(() => {
    // Capture, so a focused editor cannot claim the keys first.
    window.addEventListener("keydown", onWindowKeyDown, true);
    return () => window.removeEventListener("keydown", onWindowKeyDown, true);
  }, []);

  return (
    <div role="tablist" aria-label={gt`Environments`} className="mb-1 flex gap-1">
      {environments.map(({ environmentId, label }) => {
        const selected = environmentId === props.selectedEnvironmentId;
        return (
          <button
            key={environmentId}
            type="button"
            role="tab"
            aria-selected={selected}
            className={cn(
              "h-7 min-w-0 flex-1 truncate rounded-md px-2 text-xs font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
              selected && "bg-sidebar-row-hover text-sidebar-foreground",
            )}
            onClick={() => props.onChange(environmentId)}
          >
            {environmentId === props.primaryEnvironmentId
              ? gt({ context: "machine location" })`Local`
              : label}
          </button>
        );
      })}
    </div>
  );
}
