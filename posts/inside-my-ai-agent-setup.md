---
title: "Inside My AI Agent Setup: One .agents Directory for Every Coding Agent"
description: "How I run Claude Code, Codex, Pi, Command Code, Gemini, and Orca from a single shared .agents directory — global rules, 125 rule files, 78 skills, CodeGraph discipline, and a SQLite memory bank."
cover: images/ai-agent-setup-cover.png
date: 2026-12-27
tags: ["ai", "agents", "claude-code", "codex", "mcp", "workflow"]
---

I use several coding agents every week: Claude Code, Codex, Pi, Command Code, Gemini/Antigravity, and Orca-managed workers. Each one has its own config format, its own idea of a "memory" file, and its own directory for reusable instructions.

Keeping six copies of my preferences in sync was a losing battle. So I moved everything tool-specific out of the picture and put the shared material in one folder on my machine:

```text
D:\Documents\Projects\.agents
├─ AGENTS.md          # tool-neutral global operating rules
├─ AGENT_RULE.md      # code discovery and token discipline (CodeGraph first)
├─ config\
│  ├─ rules\          # 125 rule files + README index
│  ├─ skills\         # 78 skills, every one a folder with SKILL.md
│  ├─ plugins\        # shared plugin state
│  └─ sidecars\       # small helper processes
└─ mnemosyne\
   └─ data\           # local SQLite memory bank
```

Every agent's global memory path is a symlink (or directory link) to this folder. Update `AGENTS.md` once, and the next session of every tool gets it.

## One source of truth, linked into every tool

| Tool | Global memory path |
|---|---|
| Claude Code | `~/.claude/CLAUDE.md` → `.agents/AGENTS.md` |
| Codex | `~/.codex/AGENTS.md` → `.agents/AGENTS.md` |
| Gemini / Antigravity | `~/.gemini/AGENTS.md` and `GEMINI.md` |
| Command Code | `~/.commandcode/AGENTS.md` |
| Pi | `~/.pi/agent/AGENTS.md` |
| Orca | Inherits from the installed agents it launches |

The same idea applies to skills: `~/.claude/skills` and `~/.commandcode/skills` point at `config/skills`, so an agent discovers the same procedures regardless of which harness I am using. On Windows, Developer Mode is enough to create these links without running as administrator.

The rule I keep at the top of `AGENTS.md` is simple: tool-specific JSON (auth, model choice, MCP servers, sessions) stays in each tool's own folder. Shared memory, rules, and skills live in `.agents`, and each tool links to them.

## What the global AGENTS.md actually says

The file is deliberately short, because every agent loads it on every request. It covers a handful of areas that consistently improve output quality:

- **Core principles**: KISS, DRY, YAGNI, immutable state, explicit error handling at boundaries, and small focused files (200–400 lines typical, 800 ceiling, functions under 50 lines).
- **Autonomous loop**: Research & Reuse → Plan & Architect → TDD / Implementation → Verify & Review. Before writing new utilities, check the repo and the package registry. Before editing, check callers, tests, config, and exports.
- **Safety conventions**: never log or commit tokens, keep scratch files under `D:\tmp\opencode` instead of `C:\Users\...\Temp`, get explicit confirmation before destructive commands, and format file references as clickable links.
- **Working with AI**: separate deciding from doing, and verify decisions against the real artifact with fresh eyes.

That last part matters more than any prompt trick. A rule that says "validate at the trust boundary" or "show how it was verified" turns a chatty assistant into something closer to a reliable collaborator.

## AGENT_RULE.md: token discipline and CodeGraph first

The second top-level file is short and strictly about code discovery. Instead of letting an agent dump whole repositories into its context window, every session starts with an AST/codebase index:

```bash
codegraph init -y .
codegraph sync .
codegraph query "symbol-name" -j
codegraph callers "symbol-name"
codegraph impact "symbol-name"
codegraph node --file path/to/file --offset 40 --limit 80
```

The sequence is: locate definitions and callers with the index, read only the relevant line ranges, and use `ripgrep` only as a last resort for exact literal strings, config keys, or final rename verification. Broad `rg` and full-file reads during exploration are explicitly banned.

The effect shows up directly in cost and quality. Smaller context means fewer hallucinated symbols, fewer accidental edits to unrelated code, and less of the context window spent on code the agent never needed.

## A rules library loaded by stack

`config/rules` holds 125 Markdown rule files plus an index. They are split into two groups:

- **Common foundations** — always relevant. Coding style, development workflow, git workflow, security, testing, performance, code review, and agent orchestration.
- **Stack-specific rules** — loaded only when the task touches that stack: React, Vue, Angular, Nuxt, React Native, TypeScript, Python/FastAPI, Go, Rust, C#, C++, Dart/Flutter, Swift, Kotlin, ArkTS, Java, PHP, Ruby, and F#, each with patterns, security, testing, and style files.

Separating "always apply" from "load when needed" is the whole point. A React accessibility checklist should not consume attention during a Go refactor, and a secrets-handling rule should still apply everywhere.

## The skills library: 78 reusable procedures

A skill is a folder containing `SKILL.md` with a name and description, plus any scripts, references, templates, or hooks that support it. Agents load a skill when its description matches the task, so the capability arrives as a procedure instead of a vague instruction.

The current library covers:

| Area | Examples |
|---|---|
| Planning & decisions | `plan-canvas`, `intent-driven-development`, `product-lens`, `architecture-decision-records`, `council`, `council-multi-model`, `loop-design-check` |
| Build & verify | `tdd-workflow`, `verification-loop`, `eval-harness`, `ai-regression-testing`, `e2e-testing`, `windows-desktop-e2e`, `browser-qa`, `delivery-gate`, `santa-method`, `skill-comply`, `agent-self-evaluation` |
| Debug & audit | `agent-introspection-debugging`, `click-path-audit`, `production-audit`, `codehealth-mcp`, `plankton-code-quality`, `error-handling` |
| Context & memory | `ck`, `unified-memory`, `continuous-learning-v2`, `growth-log`, `code-tour`, `codebase-onboarding`, `iterative-retrieval`, `strategic-compact`, `context-budget`, `rules-distill` |
| Web, scraping, media | `obscura`, `scrapling`, `concat-video-editing`, `logo-design` |
| Reverse engineering & offensive security | `reverse-engineer-anything`, `offensive-osint`, `offensive-sqli`, `offensive-ssrf`, `offensive-graphql`, `offensive-jwt`, `offensive-oauth`, plus the rest of the 24-part offensive testing set |
| Meta & housekeeping | `configure-ecc`, `ecc-guide`, `ecc-recipes`, `config-gc`, `skill-scout`, `skill-stocktake`, `agent-sort`, `repo-scan`, `hookify-rules`, `living-docs-governance` |

I do not use every skill every day. The point is that when a task calls for structured adversarial review, a desktop E2E run, a release readiness audit, or reverse engineering a shipped binary, the workflow is already written down and versioned.

### Download the skills

I packaged all 78 skills as a single ZIP:

**[Download all 78 skills (skills.zip, ~4.7 MB)](/downloads/ai-agents-skills.zip)**

Unzipping gives a `skills/` directory with one folder per skill. Drop the folders into your agent's skills directory (for Claude Code, `~/.claude/skills/`; for Command Code, `~/.commandcode/skills/`), then link or copy the folder into your shared config. In my local setup, 25 of the skills are symlinks to my other projects (`logo-design` and an offensive security skill set); the archive resolves those links into normal files so it is self-contained. Licenses that ship with a skill, such as `scrapling/LICENSE.txt`, are preserved inside the archive.

Note that the offensive security skills are methodology checklists for authorized testing, not permission to point them at systems you do not own. Read a skill's `SKILL.md` before running its scripts.

## Memory that survives sessions

Rules and skills are static; memory is not. I use Mnemosyne, a local SQLite-backed memory layer whose data lives at `.agents/mnemosyne/data/mnemosyne.db`. It is not a vector database cookbook; the workflow around it is what makes it useful:

- **Recall before work.** The system prompt tells me not to answer questions about prior decisions, setup, or preferences from thin air. I query memory first.
- **Store durable facts, one per memory.** Preferences, constraints, machine setup, paths, gotchas.
- **Treat memories as leads, not sources.** Similarity-ranked text can be stale. Verify against the canonical file, repo, or command output before acting.
- **Correct, don't accumulate.** When reality changes, update or forget the stale memory in the same turn.
- **Consolidate at the end of long sessions.** Compression turns working notes into long-term summaries.

The important property is that the bank is a file on my disk, not a vendor's cloud. I can inspect it, back it up, and move it between machines.

## Tools and MCP servers

Rules and skills describe *how* to work; the tools do the work. A few pieces of the setup that earn their keep:

- **CodeGraph** for indexed code discovery — mandatory first step before exploring an unfamiliar repo.
- **Browser automation**: Obscura is the preferred headless browser for agent work; Firefox DevTools MCP is second when it needs my signed-in session; Playwright (patched Firefox) is a last-resort stealth escalation; Scrapling handles bulk scraping and crawling.
- **Reverse engineering and mobile**: REA for shipped artifacts, `apk-reverse` for Android APKs, Artemis for driving real Android devices and emulators.
- **Windows and media**: `windows-desktop-e2e` with UI Automation, and Concat's headless MCP server for video timelines and exports.
- **Orca**: manages worktrees, terminals, workers, and MCP servers from one place. Its MCP list currently includes the agent context bridge, Obscura, Playwright, Firefox DevTools, REA, Dart, and a small blog server I added so agents can draft, update, and publish posts on this site through the GitHub API.

MCP servers are configured per host in Orca rather than being guessed from each agent's private config. That keeps the tool surface consistent when an Orca worker switches agents mid-task.

## What I would tell someone building the same setup

1. **Start with one canonical file and symlink everything to it.** Even a ten-line `AGENTS.md` beats six copies drifting apart.
2. **Separate principles from procedures.** `AGENTS.md` holds invariants; skills hold multi-step workflows; rules hold stack-specific standards. Mixing all three into one prompt makes all three weaker.
3. **Make code discovery cheap.** An AST index plus line-range reads is the highest-leverage change for token cost and edit accuracy.
4. **Give memory a lifecycle.** Recall, store, verify, correct, consolidate. Memory without correction becomes confident nonsense.
5. **Treat skills as code.** Version them, audit them, prune them, and keep their scripts and license files together.

The best agent setup is not the one with the longest prompt. It is the one where every tool opens with the same concise rules, reads the right context, applies the right procedure, and checks its work before calling it done.

If you want to try the skills, the ZIP is above — and if you adapt them, tell me what stuck.
