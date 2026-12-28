import test from "node:test";
import assert from "node:assert/strict";
import { type FileStore, attachmentPath, filesUnder, sweepAccount } from "./accountFiles.ts";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

/** Storage as it answers: one level at a time, folders without an id, in pages. */
function shelf(files: Record<string, string[]>, broken: string[] = []): FileStore & { files: Record<string, Set<string>> } {
  const all = Object.fromEntries(Object.entries(files).map(([b, l]) => [b, new Set(l)]));
  return {
    files: all,
    from: (bucket) => ({
      list: async (path, { limit, offset }) => {
        if (broken.includes(bucket)) throw new Error("down");
        const seen = new Map<string, string | null>();
        for (const f of all[bucket] ?? []) {
          if (!f.startsWith(`${path}/`)) continue;
          const [top, ...rest] = f.slice(path.length + 1).split("/");
          seen.set(top, rest.length ? null : f);
        }
        return { data: [...seen].map(([name, id]) => ({ name, id })).slice(offset, offset + limit), error: null };
      },
      remove: async (paths) => ({ data: paths.filter((p) => all[bucket]?.delete(p)), error: null }),
    }),
  };
}

test("everything of this account goes, at any depth and in any number, and nothing of anyone else", async () => {
  const many = Array.from({ length: 1234 }, (_, i) => `${ME}/clp_${i}`);
  const store = shelf({ "daw-audio": [...many, `${OTHER}/clp_1`], "shield-vault": [`${ME}/w/original.flac`, `${ME}/w/docs/a-b.pdf`, `${OTHER}/w/original.wav`], attachments: ["conv/mine.jpg", "conv/theirs.jpg"], "space-music": [] });
  const got = await sweepAccount(store, ME, { attachments: ["conv/mine.jpg"] });
  assert.equal(got.removed, 1234 + 2 + 1);
  assert.equal(got.left, 0);
  assert.deepEqual([...store.files["daw-audio"]], [`${OTHER}/clp_1`]);
  assert.deepEqual([...store.files["shield-vault"]], [`${OTHER}/w/original.wav`]);
  assert.deepEqual([...store.files.attachments], ["conv/theirs.jpg"]);
});

test("one bucket that doesn't answer doesn't keep the others", async () => {
  const store = shelf({ "user-vault": [`${ME}/a/x.wav`], gram: [`${ME}/p.jpg`] }, ["user-vault"]);
  const got = await sweepAccount(store, ME);
  assert.deepEqual(got.perBucket, { gram: 1 });
});

test("only a whole account id is ever used as a folder", async () => {
  const store = shelf({ gram: [`${ME}/p.jpg`, `${OTHER}/p.jpg`] });
  for (const bad of ["", "*", "..", ME.slice(0, 8)]) assert.equal((await sweepAccount(store, bad)).removed, 0);
  assert.equal(store.files.gram.size, 2);
  assert.deepEqual(await filesUnder(store, "gram", ME), [`${ME}/p.jpg`]);
});

test("where an attachment is", () => {
  assert.equal(attachmentPath("sb://attachments/35edc306/a photo.jpg"), "35edc306/a photo.jpg");
  assert.equal(attachmentPath("https://x.supabase.co/storage/v1/object/sign/attachments/35edc306/a%20photo.jpg?token=t"), "35edc306/a photo.jpg");
  assert.equal(attachmentPath("https://media.example.com/cat.gif"), null);
  assert.equal(attachmentPath("sb://attachments/../secret"), null);
  assert.equal(attachmentPath("sb://user-vault/x/y"), null);
  assert.equal(attachmentPath(null), null);
});
