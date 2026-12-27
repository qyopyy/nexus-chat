# The 999 Studio project file (`.999studio`)

One file that holds a whole song: the arrangement, the mix, the lyrics, and every recording and imported
sound it plays. Added in Nexus 1.109.0. The code is in `src/lib/dawProjectFile.ts`; its tests are in
`src/lib/dawProjectFile.test.mts`.

| | |
|---|---|
| Extension | `.999studio` |
| Type | `application/vnd.nexus.999studio+zip` |
| Format name | `999-studio-project` |
| Version written | 1 |

## Why it is built this way

- **It is a zip.** A project can always be taken apart with any archive tool, even with no studio at hand.
- **It has a signature of its own.** The first entry is named `mimetype`, is stored uncompressed, has no
  extra field, and contains the type above. So the bytes at offsets 30 to 37 are always `mimetype` and the
  type string always starts at byte 38. E-books and office documents identify themselves the same way.
- **Recordings are stored as they are, not compressed.** Audio barely shrinks, and stored entries let the
  studio write the file by pointing at the blobs the device already holds and read it by slicing the picked
  file. Nothing is ever loaded into one big buffer, so a song with an hour of takes costs the same memory as
  an empty one.
- **Every entry carries a checksum** (CRC-32), and the manifest repeats each recording's size and checksum.
  A file that was cut short or changed is noticed when it is opened.

## What is inside

```
mimetype                 application/vnd.nexus.999studio+zip   (first, stored)
manifest.json            what the file is and what it holds
project.json             the song, exactly as the studio keeps it
audio/<id>.<ext>         one entry per recording, byte for byte
```

Anything else in the archive is ignored.

### `manifest.json`

```json
{
  "format": "999-studio-project",
  "formatVersion": 1,
  "minReaderVersion": 1,
  "app": { "name": "999 Studio", "version": "1.109.0" },
  "savedAt": 1798400408000,
  "song": { "id": "prj_…", "name": "Night drive", "bpm": 142, "key": "A min", "beatsPerBar": 4, "bars": 16, "tracks": 3, "seconds": 12.5 },
  "audio": [
    { "id": "clip_…", "path": "audio/clip_….wav", "mime": "audio/wav", "bytes": 70000, "crc32": 305419896, "name": "Verse take 3", "seconds": 12.5 }
  ],
  "missing": []
}
```

- `formatVersion` is the version the file was written as. `minReaderVersion` is the oldest reader that can
  open it: a reader older than that refuses the file and asks for an update; otherwise it opens the file and
  ignores what it does not know. A change that old readers can live with raises only `formatVersion`.
- `song` is a summary for people and for file listings. The song itself is `project.json`.
- `audio` lists every recording the song uses that is in the file: the clip id the song's regions refer to,
  where it is, its type, size and CRC-32. `name` and `seconds` come from the first region that plays it.
- `missing` lists clip ids the song uses that were not on the device when the file was saved.
- `savedAt` is milliseconds since 1970.

No account detail is written: no user id, no e-mail address, nothing about who the song is shared with.

### `project.json`

The `DawProject` of `src/lib/daw.ts` as JSON. On opening it goes through `sanitizeProject`, the same cleaning
every stored song goes through, so a song from an older studio is brought up to date and anything out of
range is put right.

### `audio/…`

The original bytes of each recording or imported file. The extension follows the type: `wav`, `mp3`, `m4a`,
`aac`, `ogg`, `webm`, `flac`, `aif`, `caf`, or `bin` when the type is not known. Paths use only letters,
digits, `_` and `-` whatever the clip id was.

## Opening a file

A reader must:

1. Find the end record and the table of contents, and check both against the file's real size. Refuse split
   archives, the 64-bit zip extension, encrypted entries and more than 4,096 entries.
2. Refuse a file whose entries claim, together, more bytes than the file holds (entries laid over each other).
3. Read `manifest.json` (at most 1 MB) and `project.json` (at most 48 MB), verifying each one's size and
   checksum. A compressed entry is unpacked only up to the size it claimed.
4. Count a recording as present only when the manifest lists it and the archive holds an entry at that path
   with that size. Never let a manifest path point at `mimetype`, `manifest.json` or `project.json`.
5. Check each recording's checksum against both the table of contents and the manifest.

A reader should accept entries compressed with deflate, and a file whose `mimetype` entry is not first (a
project that was unpacked and zipped again by hand).

When a file is opened onto a device (`importProjectFile`):

- the song gets a fresh id, so opening a file never overwrites a song that is already there;
- a recording the device already has, byte for byte, is not stored again;
- a recording whose id is taken by a different sound, or whose id is not of the studio's own shape, is stored
  under a new id and the song is pointed at it; nothing on the device is replaced;
- a recording that fails its checksum is kept and reported, because most of a take is worth more than none.

## Limits

| | |
|---|---|
| File | under 4 GB (no 64-bit zip extension) |
| One recording | under 2 GB; 512 MB when stored compressed |
| Entries | 4,096 |

## Older files

Bundles saved before 1.109.0 (`.999studio.zip`: `project.json` plus `clips/<id>`) and songs exported as
`.json` still open through "Open a project file". The studio no longer writes bundles.

## Backups: every song in one file (`.999backup`)

"Back up all" on the songs screen writes one file that holds every song, each with its recordings.

- It is a plain zip written the same way as a project file: nothing compressed, no zip64, no encryption.
- Its first entry is `mimetype`, holding `application/vnd.nexus.999backup+zip`.
- `backup.json` lists the songs: `format` (`999-studio-backup`), `formatVersion` 1, `minReaderVersion` 1,
  the studio's name and version, `savedAt`, and for each song its `path`, `name`, `bytes`, `tracks`,
  `recordings` and `missing`.
- Each song is a whole `.999studio` project file under `songs/`, numbered so two songs with one name
  never share a path: `songs/001 Night drive.999studio`.

So any zip tool can take one song out of a backup, and that file opens in the studio by itself.

Opening a backup opens each song as if its own project file had been picked: a fresh id for the song,
a recording the device already has under the same id and with the same bytes is not stored twice, and
nothing on the device is replaced. A song that cannot be opened is named and does not hold up the others.
The archive's own table of contents decides which songs are in a backup; `backup.json` only lends them
their names. A backup that another program has repacked with compression is refused, with the advice to
unzip it and open the `.999studio` files one by one.

The songs screen also remembers, on the device, when each song was last saved to a file (its own project
file or a backup). A song's menu says so, says whether the song has changed since, and says how big its
project file will be before you save or share it.
