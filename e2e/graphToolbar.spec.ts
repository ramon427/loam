import { expect, test } from "./app";
import { createNote } from "./notes";

test("drag shapes, edit the selection, and find nodes with the compact toolbar", async ({
  loam,
}) => {
  const window = loam.window;
  await loam.setWindowSize(1600, 900);
  await createNote(window, { title: "Project flow", body: "Capture ideas and connect them." });
  const main = window.getByRole("main");
  await main.getByRole("button", { name: "Add tab" }).click();
  await window.getByRole("menuitem", { name: "Graph tab" }).click();
  const graph = main.getByRole("region", { name: "Note graph canvas" });
  const toolbar = graph.getByTestId("note-graph-toolbar");
  const nodes = graph.locator(".react-flow__node");
  const pane = graph.locator(".react-flow__pane");

  await expect(nodes).toHaveCount(1);
  await nodes.first().click();
  await window.keyboard.press("Delete");
  await expect(nodes).toHaveCount(0);
  await expect(toolbar.getByRole("textbox")).toHaveCount(0);
  await expect(toolbar.getByRole("button", { name: "Filter nodes" })).toHaveCount(0);
  await expect(toolbar.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
  await expect(toolbar.getByRole("button", { name: "Duplicate selection" })).toHaveCount(0);

  await toolbar.getByRole("button", { name: "Process", exact: true }).dragTo(pane, {
    targetPosition: { x: 240, y: 180 },
  });
  await expect(nodes).toHaveCount(1);
  await nodes.first().click();
  await loam.window.keyboard.press("Enter");
  const title = graph.getByRole("textbox", { name: "Node title", exact: true });
  await title.fill("Capture idea");
  await title.press("Enter");
  const selection = graph.getByRole("toolbar", { name: "Selection actions" });
  await selection.getByRole("button", { name: "Duplicate selection" }).click();
  await expect(nodes).toHaveCount(2);
  await graph.getByRole("button", { name: "Fit view" }).click();
  await nodes.last().click();
  await selection.getByRole("button", { name: "Delete selection" }).click();
  await expect(nodes).toHaveCount(1);

  await graph.focus();
  await window.keyboard.press("ControlOrMeta+f");
  const find = graph.getByRole("search", { name: "Find in graph" });
  const query = find.getByRole("textbox", { name: "Search nodes (Ctrl+F, Enter jumps)" });
  await expect(query).toBeFocused();
  await query.fill("Capture");
  await query.press("Enter");
  await expect(find).toContainText("1/1");
  await find.getByRole("button", { name: "Filter nodes" }).click();
  await window.getByRole("menuitemcheckbox", { name: "Decision", exact: true }).click();
  await expect(nodes.first()).toHaveClass(/note-graph-node-dimmed/);
  await query.focus();
  await query.press("Escape");
  await expect(find).toHaveCount(0);
  await expect(nodes.first()).not.toHaveClass(/note-graph-node-dimmed|note-graph-node-highlighted/);
  await expect(graph).toBeFocused();

  await toolbar.getByRole("button", { name: "Graph options" }).click();
  await window.getByRole("button", { name: "Find in graph", exact: true }).click();
  await expect(query).toBeFocused();
  await find.getByRole("button", { name: "Close find in graph" }).click();
  await toolbar.getByRole("button", { name: "Graph options" }).click();
  await window.getByRole("button", { name: "Canvas", exact: true }).click();
  await window.getByRole("menuitemcheckbox", { name: "Lines", exact: true }).click();
  await window.getByRole("button", { name: "Canvas", exact: true }).click();
  await window.getByRole("menuitemcheckbox", { name: "Graph paper", exact: true }).click();
  await window.keyboard.press("Escape");
  await pane.click({ position: { x: 800, y: 480 } });
  await expect(selection).toHaveCount(0);
  await graph.getByRole("button", { name: "Fit view" }).click();
  await expect(graph.getByRole("toolbar", { name: "Note graph zoom controls" })).toBeVisible();
  await expect(graph.getByRole("status")).toHaveText("");
});

test("a locked graph keeps its cards in place until it is unlocked", async ({ loam }) => {
  const window = loam.window;
  await loam.setWindowSize(1600, 900);
  await createNote(window, { title: "Locked flow", body: "A diagram that should stay put." });
  const main = window.getByRole("main");
  await main.getByRole("button", { name: "Add tab" }).click();
  await window.getByRole("menuitem", { name: "Graph tab" }).click();
  const graph = main.getByRole("region", { name: "Note graph canvas" });
  const card = graph.locator(".react-flow__node").first();
  const viewport = graph.locator(".react-flow__viewport");
  /** Where the card sits in the diagram, apart from any panning of the view. */
  const cardPlace = () => card.evaluate((element) => (element as HTMLElement).style.transform);
  const dragCardBy = async (dx: number) => {
    const box = await card.boundingBox();
    if (!box) throw new Error("The graph card has no bounding box to drag.");
    await window.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await window.mouse.down();
    await window.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 8 });
    await window.mouse.up();
  };
  await expect(card).toBeVisible();
  const startPlace = await cardPlace();
  const startView = await viewport.getAttribute("style");

  await graph.getByRole("button", { name: "Lock diagram" }).click();
  const unlock = graph.getByRole("button", { name: "Unlock diagram" });
  await expect(unlock).toHaveAttribute("aria-pressed", "true");
  await expect(graph.getByTestId("note-graph-toolbar-shell")).toHaveAttribute(
    "data-visible",
    "false",
  );
  // A drag on a locked card pans the view instead of moving the card.
  await dragCardBy(200);
  await expect(viewport).not.toHaveAttribute("style", startView ?? "");
  expect(await cardPlace()).toBe(startPlace);

  await unlock.click();
  await dragCardBy(200);
  await expect.poll(cardPlace).not.toBe(startPlace);
});

test("a graph with its video column open keeps the column beside it", async ({ loam }) => {
  const window = loam.window;
  await loam.setWindowSize(1600, 900);
  await createNote(window, { title: "Talk notes", body: "Notes on the talk." });
  const main = window.getByRole("main");
  await main.getByRole("button", { name: "Add tab" }).click();
  await window.getByRole("menuitem", { name: "Graph tab" }).click();
  const graph = main.getByRole("region", { name: "Note graph canvas" });
  await expect(graph.locator(".react-flow__node")).toHaveCount(1);

  // The link form opens the same column a video plays in, without loading YouTube.
  await main.getByRole("button", { name: "Add video" }).click();
  const column = main.getByRole("complementary", { name: "Video" });
  await expect(column.getByRole("textbox", { name: "YouTube link" })).toBeVisible();

  const graphBox = await graph.boundingBox();
  const columnBox = await column.boundingBox();
  if (!graphBox || !columnBox) throw new Error("The graph or its video column has no box");
  // Once the column stacked under the graph and left it a sliver of height.
  expect(columnBox.x).toBeGreaterThanOrEqual(graphBox.x + graphBox.width - 1);
  expect(graphBox.height).toBeGreaterThan(columnBox.height * 0.8);
});
