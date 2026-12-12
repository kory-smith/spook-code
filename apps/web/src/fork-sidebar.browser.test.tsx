/* oxlint-disable t3code/no-mock-soup-in-tests -- mirrors upstream's allowlisted Sidebar.shortcuts.browser.test.tsx, which fakes the socket the same way. */
import { createMemoryHistory } from "@tanstack/react-router";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; its first transform would eat the test's timeout.
import "~/components/ChatView";
import { THREAD_SIDEBAR_WIDTH_STORAGE_KEY } from "~/components/threadSidebarWidth";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { useSidebarKeyState } from "~/lib/sidebarKeyState";
import { getRouter } from "~/router";
import { useUiStateStore } from "~/uiStateStore";
import { startVimMode } from "~/vim-mode";
import {
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../test/fakeEnvironment";
import { act, render } from "../test/render";

// The fork's sidebar behaviour against the real app: environment tabs, thread shortcuts, and
// vim's tree keys. Kept out of upstream's sidebar tests so their edits never conflict.

const REMOTE_ENVIRONMENT_ID = EnvironmentId.make("environment-remote");

// The socket is the only fake layer; see test/appScenarios.renders.tsx.
vi.mock("../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

// The fake socket serves one environment; a second identity is enough to get a second tab.
vi.mock(import("~/state/environments"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    useEnvironmentIdentities: () => [
      ...actual.useEnvironmentIdentities(),
      { environmentId: REMOTE_ENVIRONMENT_ID, label: "Remote box" },
    ],
  };
});

// The fork's default keybindings, so the tests also cover the fork's shortcuts.
vi.mock(import("~/state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } =
    await import("@t3tools/shared/keybindings");
  return {
    ...actual,
    primaryServerKeybindingsAtom: Atom.make(compileResolvedKeybindingsConfig(DEFAULT_KEYBINDINGS)),
  };
});

async function mountApp(path: string, settings: Partial<typeof DEFAULT_CLIENT_SETTINGS> = {}) {
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    ...settings,
  });
  await page.viewport(1400, 900);
  const router = getRouter(createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  // AppRoot brings its own router.
  const app = await render(<AppRoot router={router} />, { router: false });
  return Object.assign(app, { router });
}

const sidebarRow = (threadId: ThreadId) =>
  document.querySelector<HTMLElement>(
    `[data-sidebar-row="${scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, threadId))}"]`,
  )!;

// Linux, so `mod` is Control; resets the module-level stores the tests change.
// Every test serves the same threads: the app's atom registry outlives a test, so a thread a
// later test adds would never reach the sidebar.
const THREADS = [threadWithHistory("thread-a", 1), threadWithHistory("thread-b", 1)] as const;

function isolate() {
  const platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  return {
    [Symbol.dispose]: () => {
      platform.mockRestore();
      localStorage.clear();
      useSidebarKeyState.setState({ zoomed: false, helpOpen: false });
      useUiStateStore.getState().setSidebarProjectScopeKeys([]);
    },
  };
}

it("shows one sidebar tab per environment, filters threads by it, and follows a revealed thread", async () => {
  const [thread] = THREADS;
  using _environment = installFakeEnvironment(THREADS);
  using _isolated = isolate();
  await using app = await mountApp(`/${ENVIRONMENT_ID}`);

  const tabs = page.getByRole("tablist", { name: "Environments" });
  const local = tabs.getByRole("tab", { name: "Local" });
  const remote = tabs.getByRole("tab", { name: "Remote box" });
  const threadRow = page.getByText(`Thread ${thread.id}`).first();
  const storedTab = () => localStorage.getItem("t3code:fork:sidebar-environment-tab");
  const expectTab = async (selected: typeof local, other: typeof local) => {
    await expect.element(selected).toHaveAttribute("aria-selected", "true");
    await expect.element(other).toHaveAttribute("aria-selected", "false");
  };

  await expectTab(local, remote);
  await expect.element(threadRow).toBeVisible();

  await userEvent.click(remote);
  await expectTab(remote, local);
  await expect.element(threadRow).not.toBeInTheDocument();
  // Kept across reloads.
  expect(storedTab()).toContain(REMOTE_ENVIRONMENT_ID);

  await userEvent.keyboard("{Control>}{Shift>}]{/Shift}{/Control}");
  await expectTab(local, remote);
  await expect.element(threadRow).toBeVisible();

  await userEvent.keyboard("{Control>}{Shift>}[[{/Shift}{/Control}");
  await expectTab(remote, local);
  await expect.element(threadRow).not.toBeInTheDocument();

  // Opening a thread the tab hides switches to the thread's environment.
  await act(() => app.router.history.push(`/${ENVIRONMENT_ID}/${thread.id}`));
  await expectTab(local, remote);
  await expect.element(threadRow).toBeVisible();
  expect(storedTab()).toContain(ENVIRONMENT_ID);
});

it("moves between threads with Cmd-Up and Cmd-Down, even from the composer", async () => {
  const threads = THREADS;
  using _environment = installFakeEnvironment(THREADS);
  using _isolated = isolate();
  // macOS, where the composer takes Cmd-Up/Down for its document boundaries.
  using _mac = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  await using app = await mountApp(`/${ENVIRONMENT_ID}/${threads[0].id}`);
  await expect.element(page.getByText(`Thread ${threads[1].id}`).first()).toBeVisible();
  // The sidebar decides the order, so read it rather than assume it.
  const [top, next] = threads
    .map((thread) => ({ thread, row: sidebarRow(thread.id) }))
    .toSorted((a, b) =>
      a.row.compareDocumentPosition(b.row) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map(({ thread }) => `/${ENVIRONMENT_ID}/${thread.id}`);
  const path = () => app.router.history.location.pathname;
  await act(() => app.router.history.push(next!));

  // With the caret at the end of two lines, the composer's own Cmd-Up would move it to the start.
  await userEvent.click(page.getByRole("textbox").first());
  await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two");
  await userEvent.keyboard("{Meta>}{ArrowUp}{/Meta}");
  await vi.waitFor(() => expect(path()).toBe(top));

  await userEvent.click(page.getByRole("textbox").first());
  await userEvent.keyboard("{Meta>}{ArrowDown}{/Meta}");
  await vi.waitFor(() => expect(path()).toBe(next));
});

it("scopes the list to the focused row's project with vim's C, and clears it with U", async () => {
  const [thread] = THREADS;
  using _environment = installFakeEnvironment(THREADS);
  using _isolated = isolate();
  await using _app = await mountApp(`/${ENVIRONMENT_ID}`, { vimModeEnabled: true });
  await expect.element(page.getByText(`Thread ${thread.id}`).first()).toBeVisible();
  // main.tsx starts vim mode with the app's services, which AppRoot leaves out.
  using _vim = { [Symbol.dispose]: startVimMode() };
  sidebarRow(thread.id).focus();
  const scope = () => useUiStateStore.getState().sidebarProjectScopeKeys;

  await userEvent.keyboard("C");
  await vi.waitFor(() => expect(scope()).toHaveLength(1));
  await userEvent.keyboard("U");
  await vi.waitFor(() => expect(scope()).toEqual([]));
});

it("keeps the saved sidebar width when the rail is clicked while vim's A has widened it", async () => {
  const [thread] = THREADS;
  using _environment = installFakeEnvironment(THREADS);
  using _isolated = isolate();
  await using _app = await mountApp(`/${ENVIRONMENT_ID}`, { vimModeEnabled: true });
  await expect.element(page.getByText(`Thread ${thread.id}`).first()).toBeVisible();
  using _vim = { [Symbol.dispose]: startVimMode() };
  sidebarRow(thread.id).focus();

  await userEvent.keyboard("A");
  await vi.waitFor(() => expect(useSidebarKeyState.getState().zoomed).toBe(true));
  await userEvent.click(page.getByRole("button", { name: "Resize Sidebar" }));

  expect(localStorage.getItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY)).toBeNull();
});
