import "server-only";

import type { CodeConfig } from "./config";
import type { Workspace } from "./model";
import { sandbox } from "./node";

/*
 * A chat's name, from its first exchange: a few words, like a person would
 * file it under. Haiku writes it through Claude Code in the node's one shared
 * naming container (the node's /name), not the chat's own sandbox, so it can
 * start as the first message is sent. Anything going wrong leaves the name the
 * chat started with.
 */
export async function suggestTitle(config: CodeConfig, workspace: Workspace, asked: string, answered: string): Promise<string | null> {
  if (!asked.trim()) return null;
  const conversation = `Person: ${asked.slice(0, 2000)}${answered.trim() ? `\n\nAssistant: ${answered.slice(0, 1500)}` : ""}`;
  try {
    return cleanTitle((await sandbox.name(config, workspace, conversation)).title);
  } catch (error) {
    console.warn("Kimono AI couldn't name a chat:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** One line, no wrapping quotes or "Title:", no full stop, at most 60 characters. */
export function cleanTitle(raw: string): string | null {
  let line = raw.trim().split("\n")[0]?.trim() ?? "";
  line = line.replace(/^(title|name)\s*:\s*/i, "").replace(/^["'“‘`*_#\s]+|["'”’`*_\s]+$/g, "").replace(/\.$/, "").replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/**
 * A line for a stretch of its thought process, as Claude titles its reasoning: what it was doing, in a few
 * words ("Counting primes that end in 3"), from what it thought and the steps it took. Haiku writes it on
 * the node, like a chat's name. Nothing comes back when it can't: the line keeps the words it had.
 */
export async function titleProcess(config: CodeConfig, workspace: Workspace, thoughts: string[], steps: string[]): Promise<string | null> {
  const told = [thoughts.length ? `Thoughts:\n${thoughts.join("\n\n").slice(0, 3000)}` : "", steps.length ? `Steps:\n${steps.map((s) => `- ${s}`).join("\n").slice(0, 900)}` : ""].filter(Boolean).join("\n\n");
  if (!told) return null;
  try {
    return cleanTitle((await sandbox.name(config, workspace, told, "process")).title);
  } catch (error) {
    console.warn("Kimono AI couldn't title its thought process:", error instanceof Error ? error.message : error);
    return null;
  }
}
