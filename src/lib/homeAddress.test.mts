import test from "node:test";
import assert from "node:assert/strict";
import { isHome } from "./homeAddress.ts";

const at = (url: string, extra?: string) => isHome(new URL(url), extra);

test("our own addresses, previews, the apps and a computer at home", () => {
  for (const ok of ["https://nexusproject.cc/daw/app", "https://www.nexusproject.cc/", "https://nexus-chato.vercel.app/daw/app", "https://nexus-chato-git-muse-x-qyopyy.vercel.app/", "http://localhost:3000/", "http://127.0.0.1:3113/", "http://192.168.1.20:3000/", "http://172.20.0.4/", "capacitor://localhost/", "tauri://localhost/", "http://tauri.localhost/"]) assert.equal(at(ok), true, ok);
});

test("anyone else's", () => {
  for (const no of ["https://nexusproject.cc.example.com/", "https://nexusproject.co/", "https://mynexusproject.cc/", "https://999studio.vercel.app/", "https://notnexus-chato.vercel.app.evil.io/", "https://11.example.com/", "http://172.40.0.4/"]) assert.equal(at(no), false, no);
});

test("more can be added without a release", () => {
  assert.equal(at("https://studio.example.com/", "studio.example.com, other.example"), true);
  assert.equal(at("https://studio.example.com/", " , "), false);
});
