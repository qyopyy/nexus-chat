"use client";

import { supabase, errorText } from "../supabase";
import { cleanAccount, type Account } from "./rules";

type Row = {
  money: number;
  elixir: number;
  xp: number;
  level: number;
  skin: string;
  character_id: string;
  banner: string;
  weapon: string;
  unlocked_skins: string[];
  unlocked_characters: string[];
  unlocked_banners: string[];
  unlocked_weapons: string[];
  supporting: string | null;
};

function fromRow(row: Row): Account {
  return cleanAccount({
    money: row.money,
    elixir: row.elixir,
    xp: row.xp,
    level: row.level,
    skin: row.skin,
    character: row.character_id,
    banner: row.banner,
    weapon: row.weapon,
    unlockedSkins: row.unlocked_skins,
    unlockedCharacters: row.unlocked_characters,
    unlockedBanners: row.unlocked_banners,
    unlockedWeapons: row.unlocked_weapons,
    supporting: row.supporting,
  });
}

export async function loadAccount(): Promise<{ account: Account | null; error: string | null }> {
  const { data, error } = await supabase.rpc("riftforge_touch");
  if (error) return { account: null, error: errorText(error) };
  return { account: fromRow(data as Row), error: null };
}

export async function saveAccount(account: Account): Promise<string | null> {
  const { error } = await supabase.rpc("riftforge_save", {
    p_money: account.money,
    p_elixir: account.elixir,
    p_xp: account.xp,
    p_level: account.level,
    p_skin: account.skin,
    p_character: account.character,
    p_banner: account.banner,
    p_weapon: account.weapon,
    p_skins: account.unlockedSkins,
    p_characters: account.unlockedCharacters,
    p_banners: account.unlockedBanners,
    p_weapons: account.unlockedWeapons,
  });
  return error ? errorText(error) : null;
}

export async function grantAccount(username: string, patch: { money?: number; elixir?: number; level?: number | null; xp?: number | null; unlockAll?: boolean }) {
  const { data, error } = await supabase.rpc("riftforge_grant", {
    p_username: username,
    p_money: patch.money ?? 0,
    p_elixir: patch.elixir ?? 0,
    p_level: patch.level ?? null,
    p_xp: patch.xp ?? null,
    p_unlock_all: !!patch.unlockAll,
  });
  if (error) return { account: null, error: errorText(error) };
  return { account: fromRow(data as Row), error: null };
}

export async function setCreatorCode(code: string) {
  const { data, error } = await supabase.rpc("riftforge_set_code", { p_code: code });
  return { code: typeof data === "string" ? data : null, error: error ? errorText(error) : null };
}

export async function supportCreator(code: string) {
  const { data, error } = await supabase.rpc("riftforge_support", { p_code: code });
  return { uses: typeof data === "number" ? data : null, error: error ? errorText(error) : null };
}
