#!/usr/bin/env node
import { readFileSync } from "node:fs";
import * as path from "node:path";
import * as https from "node:https";

// ------------------------------------------------------------
// CLI Argument Parsing
// ------------------------------------------------------------
function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith("--")) {
      const [k, v] = arg.split("=");
      out[k.replace(/^--/, "")] = v ?? "true";
    }
  }
  return out;
}

const args = parseArgs();

const packageDir = args["dir"] || process.cwd();
const dryRun = args["dry-run"] === "true";
const jsonMode = args["json"] === "true";

const token = process.env.GITHUB_TOKEN;

if (!token && !dryRun) {
  console.error("ERROR: Missing GITHUB_TOKEN environment variable.");
  process.exit(1);
}

// Team sources
const teamFilePath = args["team-file"];
const legacyTeams = args["teams"]
  ? args["teams"].split(",").map(s => s.trim()).filter(Boolean)
  : [];

// ------------------------------------------------------------
// Slugify team names safely
// ------------------------------------------------------------
function slugifyTeamName(input: string): string {
  let slug = input.trim().toLowerCase();

  slug = slug.replace(/[._\s]+/g, "-");   // space, underscore, dot → dash
  slug = slug.replace(/[^a-z0-9-]/g, ""); // remove invalid chars
  slug = slug.replace(/-+/g, "-");        // collapse dashes
  slug = slug.replace(/^-+/, "").replace(/-+$/, ""); // trim

  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    throw new Error(
      `Team name "${input}" cannot be converted to a valid GitHub slug (got "${slug}").`
    );
  }

  return slug;
}

type TeamPermission = "read" | "write" | "admin";
interface TeamEntry {
  name: string;
  slug: string;
  permission: TeamPermission;
}

const teamEntries: TeamEntry[] = [];

