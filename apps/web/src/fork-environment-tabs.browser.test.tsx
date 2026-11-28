import { createMemoryHistory } from "@tanstack/react-router";
import { EnvironmentId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; its first transform would eat the test's timeout.
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../test/fakeEnvironment";
import { render } from "../test/render";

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

// The fork's default keybindings, so the test also covers Cmd-Shift-[ and ].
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

it("shows one sidebar tab per environment, filters threads by it, and switches with mod-shift-[ and ]", async () => {
  const thread = threadWithHistory("thread-a", 1);
  using _environment = installFakeEnvironment([thread]);
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  const storedTab = () => localStorage.getItem("t3code:fork:sidebar-environment-tab");
  using _storage = { [Symbol.dispose]: () => localStorage.clear() };
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  await page.viewport(1400, 900);
  const router = getRouter(createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}`] }));
  await router.load();
  await using _app = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });

  const tabs = page.getByRole("tablist", { name: "Environments" });
  const local = tabs.getByRole("tab", { name: "Local" });
  const remote = tabs.getByRole("tab", { name: "Remote box" });
  const threadRow = page.getByText(`Thread ${thread.id}`).first();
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
});
