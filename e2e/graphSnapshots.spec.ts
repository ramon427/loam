import { DESKTOP, expect, test, type LoamApp } from "./app";
import { callStore, createNote, noteBody, openNote, storedNote } from "./notes";
import type { Locator, Page } from "@playwright/test";

async function selectSnapshotArea(window: Page, reverse = false) {
  await window.getByRole("button", { name: "Capture graph snapshot" }).click();
  const capture = window.locator("[data-graph-snapshot-capture]");
  await expect(capture).toBeVisible();
  const box = (await capture.boundingBox())!;
  const start = { x: box.x + 12, y: box.y + 12 };
  const end = { x: box.x + box.width - 12, y: box.y + box.height - 65 };
  await window.mouse.move(reverse ? end.x : start.x, reverse ? end.y : start.y);
  await window.mouse.down();
  await window.mouse.move(reverse ? start.x : end.x, reverse ? start.y : end.y, { steps: 12 });
  await window.mouse.up();
  await expect(
    window.getByText("Live snapshot ready. Insert it here or copy it to another note."),
  ).toBeVisible();
}

test("capture, insert, update, and reopen a live graph snapshot", async ({ loam }, testInfo) => {
  await createNote(loam.window, { title: "Snapshot course", body: "Overview." });
  const main = loam.window.getByRole("main");
  await main.getByRole("button", { name: "Add tab" }).click();
  await loam.window.getByRole("menuitem", { name: "Graph tab" }).click();
  await expect(main.locator(".react-flow__node")).toHaveCount(1);
  await main.getByRole("button", { name: "Capture graph snapshot" }).click();
  await loam.window.keyboard.press("Escape");
  await expect(main.locator("[data-graph-snapshot-capture]")).toHaveCount(0);
  await expect(main.locator(".react-flow__node")).toHaveCount(1);
  await selectSnapshotArea(loam.window);
  await loam.window.getByRole("button", { name: "Insert into note", exact: true }).click();
  const snapshot = main.locator("[data-graph-snapshot]");
  await expect(snapshot).toBeVisible();
  await expect(snapshot.locator("svg[role=img]")).toHaveAttribute("viewBox", /.+/);
  await expect(snapshot).toHaveAttribute("contenteditable", "false");
  await expect(snapshot.locator(".react-flow")).toHaveCount(0);
  const bounds = await snapshot.locator("svg[role=img]").getAttribute("viewBox");
  await expect(noteBody(loam.window)).toBeFocused();
  await loam.window.keyboard.type("Writing continues below the snapshot.");
  await expect(noteBody(loam.window)).toContainText("Writing continues below the snapshot.");
  await expect(snapshot).not.toContainText("Writing continues below the snapshot.");

  await snapshot.getByRole("button", { name: "Open source graph" }).click();
  await main.locator(".react-flow__node").first().click();
  await loam.window.keyboard.press("Enter");
  const title = main.getByRole("textbox", { name: "Node title", exact: true });
  await title.fill("Updated in the graph");
  await title.press("Enter");
  const current = await storedNote(loam.window, "Snapshot course");
  const pageTab = current!.tabs.find((tab) => tab.kind === "page")!;
  await main.getByRole("button", { name: pageTab.title, exact: true }).click();
  await expect(snapshot).toContainText("Updated in the graph");
  await expect(snapshot.locator("svg[role=img]")).toHaveAttribute("viewBox", bounds!);
  await loam.window.screenshot({ path: testInfo.outputPath("live-graph-snapshot.png") });
  await expect
    .poll(async () =>
      JSON.stringify((await storedNote(loam.window, "Snapshot course"))?.blocksByTab),
    )
    .toContain("graphSnapshot");
  await loam.restart();
  await openNote(loam.window, "Snapshot course");
  await expect(loam.window.locator("[data-graph-snapshot]")).toContainText("Updated in the graph");
});

test(
  "copy a snapshot into another note and keep it live after source edits",
  DESKTOP,
  async ({ loam }) => {
    await createNote(loam.window, { title: "Destination", body: "Paper." });
    await createNote(loam.window, { title: "Source graph", body: "Source." });
    const main = loam.window.getByRole("main");
    await main.getByRole("button", { name: "Add tab" }).click();
    await loam.window.getByRole("menuitem", { name: "Graph tab" }).click();
    await selectSnapshotArea(loam.window, true);
    await loam.window.getByRole("button", { name: "Copy snapshot", exact: true }).click();
    await expect(loam.window.locator("[data-graph-snapshot-capture]")).toHaveCount(0);
    await openNote(loam.window, "Destination");
    await noteBody(loam.window).click();
    await loam.window.keyboard.press("ControlOrMeta+End");
    await loam.window.keyboard.press("Enter");
    await loam.window.keyboard.press("ControlOrMeta+V");
    const snapshot = main.locator("[data-graph-snapshot]");
    await expect(snapshot).toBeVisible();
    await expect(noteBody(loam.window)).not.toContainText("loam-graph-snapshot:");

    await openNote(loam.window, "Source graph");
    const source = await storedNote(loam.window, "Source graph");
    const sourcePageTab = source!.tabs.find((tab) => tab.kind === "page")!;
    await main.getByRole("button", { name: sourcePageTab.title, exact: true }).click();
    await openNote(loam.window, "Destination");
    await snapshot.getByRole("button", { name: "Open source graph" }).click();
    await expect(main.getByRole("region", { name: "Note graph canvas" })).toBeVisible();
    await main.locator(".react-flow__node").first().click();
    await loam.window.keyboard.press("Enter");
    const title = main.getByRole("textbox", { name: "Node title", exact: true });
    await title.fill("Changed source idea");
    await title.press("Enter");
    await openNote(loam.window, "Destination");
    await expect(snapshot).toContainText("Changed source idea");
    await loam.restart();
    await openNote(loam.window, "Destination");
    await expect(loam.window.locator("[data-graph-snapshot]")).toContainText("Changed source idea");
  },
);

test("an empty-area snapshot shows ideas added later", async ({ loam }) => {
  await createNote(loam.window, { title: "Empty area", body: "Notes." });
  const main = loam.window.getByRole("main");
  await main.getByRole("button", { name: "Add tab" }).click();
  await loam.window.getByRole("menuitem", { name: "Graph tab" }).click();
  await main.locator(".react-flow__node").first().click();
  await loam.window.keyboard.press("Delete");
  await expect(main.locator(".react-flow__node")).toHaveCount(0);
  await selectSnapshotArea(loam.window);
  await loam.window.getByRole("button", { name: "Insert into note", exact: true }).click();
  const snapshot = main.locator("[data-graph-snapshot]");
  await expect(snapshot).toBeVisible();
  await expect(snapshot.locator("[data-snapshot-node]")).toHaveCount(0);
  await snapshot.getByRole("button", { name: "Open source graph" }).click();
  await main.getByRole("button", { name: "Process", exact: true }).click();
  await main.locator(".react-flow__node").first().click();
  await loam.window.keyboard.press("Enter");
  const title = main.getByRole("textbox", { name: "Node title", exact: true });
  await title.fill("New idea in the empty area");
  await title.press("Enter");
  const stored = await storedNote(loam.window, "Empty area");
  const pageTab = stored!.tabs.find((tab) => tab.kind === "page")!;
  await main.getByRole("button", { name: pageTab.title, exact: true }).click();
  await expect(snapshot).toContainText("New idea in the empty area");
});

/**
 * A note whose page holds a snapshot of its graph tab between enough text to scroll. One node
 * links a web page and the other the "Sync design" note.
 */
async function createNoteWithSnapshot(loam: LoamApp) {
  const noteId = "5d9c2b84-4f27-4c1f-9f55-2b2f1f0e6a11";
  const linkedNoteId = "5d9c2b84-4f27-4c1f-9f55-2b2f1f0e6a12";
  const paragraph = (id: string, text: string) => ({
    id,
    type: "paragraph",
    props: {},
    content: [{ type: "text", text, styles: {} }],
    children: [],
  });
  const node = (id: string, title: string, x: number, y: number, extra: object) => ({
    id,
    title,
    position: { x, y },
    size: { width: 200, height: 96 },
    ...extra,
  });
  await callStore(loam.window, "notes.create", {
    note: {
      id: linkedNoteId,
      title: "Sync design",
      activeTabId: "page",
      tabs: [{ id: "page", title: "Page", kind: "page" }],
      blocksByTab: { page: [paragraph("design", "How sync works.")] },
    },
  });
  await callStore(loam.window, "notes.create", {
    note: {
      id: noteId,
      title: "Explored map",
      activeTabId: "page",
      tabs: [
        { id: "page", title: "Overview", kind: "page" },
        { id: "diagram", title: "Architecture", kind: "graph" },
      ],
      blocksByTab: {
        page: [
          paragraph("intro", "Above the diagram."),
          {
            id: "snap",
            type: "graphSnapshot",
            props: { noteId, tabId: "diagram", x: -40, y: -40, width: 700, height: 400 },
            children: [],
          },
          ...Array.from({ length: 30 }, (_, index) =>
            paragraph(`after-${index}`, `Below the diagram, line ${index + 1}.`),
          ),
        ],
        diagram: [],
      },
      graphsByTab: {
        diagram: {
          enabled: true,
          nodes: [
            node("app", "Desktop app", 0, 120, {
              notes: "Electron shell",
              link: { kind: "web", url: "https://example.com/desktop" },
            }),
            node("sync", "Sync", 300, 0, { link: { kind: "note", noteId: linkedNoteId } }),
          ],
          edges: [{ id: "e1", source: "app", target: "sync" }],
        },
      },
    },
  });
  // The library lists what the window saved itself; a restart reads the new note.
  await loam.restart();
  await openNote(loam.window, "Explored map");
}

/** How far the page around the snapshot is scrolled. */
const pageScrollTop = (snapshot: Locator) =>
  snapshot.evaluate((element) => {
    let parent = element.parentElement;
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) {
      parent = parent.parentElement;
    }
    return parent?.scrollTop ?? 0;
  });

const flowTransform = (snapshot: Locator) =>
  snapshot.locator(".react-flow__viewport").getAttribute("style");

/** The diagram's pan and zoom, rounded so a fit computed two ways compares equal. */
const roundedViewport = async (snapshot: Locator) => {
  const numbers = ((await flowTransform(snapshot)) ?? "").match(/-?\d+(\.\d+)?/g) ?? [];
  const [x, y, zoom] = numbers.map(Number);
  return [Math.round(x! / 4), Math.round(y! / 4), Math.round(zoom! * 100)];
};

test("explore a snapshot in place without trapping the page's scroll", async ({ loam }) => {
  await createNoteWithSnapshot(loam);
  const { window } = loam;
  const snapshot = window.getByRole("main").locator("[data-graph-snapshot]");
  const picture = snapshot.getByRole("img", { name: "Live snapshot of Architecture" });
  await expect(picture).toBeVisible();

  // The wheel over the picture scrolls the page. The picture takes no pointer events itself,
  // so pointer actions on it are forced through to the snapshot under it, as a user's are.
  await picture.hover({ force: true });
  const before = await pageScrollTop(snapshot);
  await window.mouse.wheel(0, 200);
  await expect.poll(() => pageScrollTop(snapshot)).toBeGreaterThan(before);
  await snapshot.scrollIntoViewIfNeeded();

  // A click explores it; then the wheel zooms the diagram and leaves the page where it is.
  await picture.click({ force: true });
  const explorer = snapshot.getByRole("region", { name: "Explore Architecture" });
  await expect(explorer).toBeFocused();
  await expect(explorer.locator(".react-flow__node")).toHaveCount(2);
  const scrolled = await pageScrollTop(snapshot);
  const fitted = await flowTransform(snapshot);
  const fittedViewport = await roundedViewport(snapshot);
  const box = (await explorer.boundingBox())!;
  await window.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await window.mouse.wheel(0, -300);
  await expect.poll(() => flowTransform(snapshot)).not.toBe(fitted);
  expect(await pageScrollTop(snapshot)).toBe(scrolled);

  // A drag on empty canvas pans.
  const zoomed = await flowTransform(snapshot);
  await window.mouse.move(box.x + 20, box.y + box.height - 20);
  await window.mouse.down();
  await window.mouse.move(box.x + 160, box.y + box.height - 80, { steps: 8 });
  await window.mouse.up();
  await expect.poll(() => flowTransform(snapshot)).not.toBe(zoomed);

  // Keys pressed while exploring never edit the page around it.
  await window.keyboard.press("Backspace");
  await window.keyboard.press("Enter");
  await window.keyboard.type("x");
  await snapshot.getByRole("button", { name: "Fit to snapshot" }).click();
  await expect.poll(() => roundedViewport(snapshot)).toEqual(fittedViewport);

  await explorer.press("Escape");
  await expect(explorer).toHaveCount(0);
  await expect(picture).toBeVisible();
  await expect(snapshot.getByRole("button", { name: "Explore Architecture" })).toBeFocused();
  const stored = await storedNote(window, "Explored map");
  expect(stored!.blocksByTab.page!.map((block) => (block as { id: string }).id)).toEqual([
    "intro",
    "snap",
    ...Array.from({ length: 30 }, (_, index) => `after-${index}`),
  ]);

  // Full screen shows the same diagram over the window; Escape comes back to the page.
  await snapshot.getByRole("button", { name: "Explore Architecture" }).click();
  await snapshot.getByRole("button", { name: "Full screen" }).click();
  const dialog = window.getByRole("dialog", { name: "Architecture" });
  await expect(dialog.locator(".react-flow__node")).toHaveCount(2);
  await window.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(explorer).toBeVisible();

  // A click on the page's text returns the snapshot to its picture.
  await noteBody(window).getByText("Below the diagram, line 1.", { exact: true }).click();
  await expect(explorer).toHaveCount(0);
  await expect(picture).toBeVisible();

  // From the keyboard: arrow up from the line below onto the snapshot block; Enter explores it.
  await noteBody(window).getByText("Below the diagram, line 1.", { exact: true }).click();
  await window.keyboard.press("ArrowUp");
  await window.keyboard.press("Enter");
  await expect(explorer).toBeFocused();
  await explorer.press("Escape");
  await expect(picture).toBeVisible();
  const afterKeys = await storedNote(window, "Explored map");
  expect(afterKeys!.blocksByTab.page!.length).toBe(32);
});

test("an explored snapshot's node shows its details and follows its link", async ({ loam }) => {
  await createNoteWithSnapshot(loam);
  await loam.recordBrowserLinks();
  const { window } = loam;
  const snapshot = window.getByRole("main").locator("[data-graph-snapshot]");
  await snapshot.getByRole("button", { name: "Explore Architecture" }).click();
  const explorer = snapshot.getByRole("region", { name: "Explore Architecture" });
  const nodeCard = (id: string) => explorer.locator(`.react-flow__node[data-id="${id}"]`);
  await expect(nodeCard("app").getByRole("img", { name: "Links to a web page" })).toBeVisible();

  // A web page opens in the browser, through the main process.
  await nodeCard("app").click();
  const appDetails = explorer.getByRole("region", { name: "Details of Desktop app" });
  await expect(appDetails).toContainText("Electron shell");
  await appDetails.getByRole("button", { name: "Open page example.com/desktop" }).click();
  await expect.poll(() => loam.browserLinks()).toEqual(["https://example.com/desktop"]);

  // Escape closes the details first; the snapshot stays explored.
  await window.keyboard.press("Escape");
  await expect(appDetails).toHaveCount(0);
  await expect(explorer).toBeVisible();

  // A linked note opens in the app, from the keyboard too.
  await nodeCard("sync").focus();
  await window.keyboard.press("Enter");
  const syncDetails = explorer.getByRole("region", { name: "Details of Sync" });
  const openNote = syncDetails.getByRole("button", { name: "Open note Sync design" });
  await expect(openNote).toBeFocused();
  await window.keyboard.press("Enter");
  await expect(
    window.getByRole("main").getByRole("heading", { name: "Sync design" }),
  ).toBeVisible();
});
