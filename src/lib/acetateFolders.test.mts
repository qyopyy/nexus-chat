import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanAcetateFolder, folderTree, mergeFolderRegistry, planFolderRename, renamedFolder } from "./acetateFolders.ts";

test("folder names are cleaned like Drive paths", () => {
  assert.equal(cleanAcetateFolder("  Vocals//Live / "), "Vocals/Live");
  assert.equal(cleanAcetateFolder("../secret"), "secret");
  assert.equal(cleanAcetateFolder(""), "");
  assert.equal(cleanAcetateFolder(null), "");
});

test("folder tree nests with direct and total counts", () => {
  const tree = folderTree([{ folder: "Vocals" }, { folder: "Vocals/Live" }, { folder: "Vocals/Live" }, { folder: "Refs" }], ["Empty/Child"]);
  const byPath = new Map(tree.map((n) => [n.path, n]));
  assert.equal(byPath.get("Vocals")!.direct, 1);
  assert.equal(byPath.get("Vocals")!.total, 3);
  assert.equal(byPath.get("Vocals/Live")!.direct, 2);
  assert.equal(byPath.get("Vocals/Live")!.depth, 1);
  assert.equal(byPath.get("Empty")!.total, 0);
  assert.equal(byPath.get("Empty/Child")!.depth, 1);
});

test("renaming a folder rewrites children, leaves others alone", () => {
  assert.equal(renamedFolder("Vocals/Live", "Vocals", "Vox"), "Vox/Live");
  assert.equal(renamedFolder("Vocals", "Vocals", "Vox"), "Vox");
  assert.equal(renamedFolder("Refs", "Vocals", "Vox"), null);
  assert.equal(renamedFolder(null, "Vocals", "Vox"), null);
  const plan = planFolderRename(
    [{ id: "1", folder: "Vocals" }, { id: "2", folder: "Vocals/Live" }, { id: "3", folder: "Refs" }],
    "Vocals",
    "Vox",
  );
  assert.deepEqual(plan, [{ id: "1", folder: "Vox" }, { id: "2", folder: "Vox/Live" }]);
});

test("registry merge cleans and de-duplicates", () => {
  assert.deepEqual(mergeFolderRegistry([" Vocals ", "Refs", "Vocals"], [{ folder: "Live" }, { folder: null }]), ["Live", "Refs", "Vocals"]);
});
