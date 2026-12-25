#!/usr/bin/env node
// Stdio MCP server for authoring posts in this repo via the GitHub API.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePost, serializePost } from "../src/lib/frontmatter.js";
import { slugify } from "../src/lib/slug.js";
import { validatePost } from "../src/lib/post-rules.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadEnv() {
  let raw;
  try {
    raw = readFileSync(join(repoRoot, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

// Env must be loaded before github-api reads GITHUB_TOKEN/GITHUB_REPO at import time.
loadEnv();
const { commitFiles, getFile, listFiles, listPosts: listPublishedPosts } =
  await import("../src/lib/github-api.js");

class ToolError extends Error {}

const today = () => new Date().toISOString().slice(0, 10);
const publishedPath = (slug) => `posts/${slug}.md`;
const draftPath = (slug) => `posts/drafts/${slug}.md`;

function cleanSlug(value) {
  const slug = slugify(String(value ?? ""));
  if (!slug) throw new ToolError("Invalid slug.");
  return slug;
}

function cleanTags(tags) {
  if (tags === undefined) return undefined;
  if (!Array.isArray(tags)) throw new ToolError("tags must be an array.");
  return tags.map((tag) => String(tag).trim()).filter(Boolean);
}

function tagList(tags) {
  if (Array.isArray(tags)) return tags.map(String);
  return tags ? [String(tags)] : [];
}

function withLeadingSlash(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return path.startsWith("/") ? path : `/${path}`;
}

async function readPost(slug, draft) {
  const file = await getFile(draft ? draftPath(slug) : publishedPath(slug));
  if (!file) return null;
  const { data, content } = parsePost(file.content);
  return { ...data, slug, status: draft ? "draft" : "published", content };
}

async function findPost(slug) {
  return (await readPost(slug, false)) ?? (await readPost(slug, true));
}

function commitResult(commit, extra) {
  return {
    ok: true,
    ...extra,
    commitUrl: commit.html_url ?? null,
    dryRun: Boolean(commit.dryRun),
  };
}

async function listPosts() {
  const [published, draftFiles] = await Promise.all([
    listPublishedPosts(),
    listFiles("posts/drafts"),
  ]);

  const drafts = (
    await Promise.all(
      draftFiles
        .filter((file) => /\.mdx?$/.test(file.name))
        .map(async (file) => {
          const result = await getFile(file.path);
          if (!result) return null;
          const { data } = parsePost(result.content);
          return {
            ...data,
            slug: file.name.replace(/\.mdx?$/, ""),
            status: "draft",
            cover: withLeadingSlash(data.cover),
          };
        })
    )
  )
    .filter(Boolean)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  return { published, drafts };
}

async function getPost({ slug: rawSlug }) {
  const slug = cleanSlug(rawSlug);
  const post = await findPost(slug);
  if (!post) throw new ToolError(`Post not found: ${slug}`);
  return { ...post, cover: post.cover ? withLeadingSlash(post.cover) : "" };
}

async function createPost({
  title = "",
  description = "",
  content = "",
  date,
  cover = "",
  tags = [],
  slug,
  draft = true,
}) {
  const cleanTitle = String(title).trim();
  const finalSlug = cleanSlug(slug || cleanTitle);
  const finalDate = date ? String(date).trim() : today();
  const cleanDescription = String(description ?? "").trim();
  const cleanCover = String(cover ?? "").trim();
  const cleanTagList = cleanTags(tags) ?? [];
  const body = String(content ?? "");

  const error = validatePost({
    title: cleanTitle,
    content: body,
    date: finalDate,
    slug: finalSlug,
    tags: cleanTagList,
  });
  if (error) throw new ToolError(error);

  const existing =
    (await getFile(publishedPath(finalSlug))) ??
    (await getFile(draftPath(finalSlug)));
  if (existing) throw new ToolError("A post with that slug already exists.");

  const path = draft ? draftPath(finalSlug) : publishedPath(finalSlug);
  const raw = serializePost(
    {
      title: cleanTitle,
      description: cleanDescription,
      date: finalDate,
      updated: today(),
      cover: cleanCover,
      tags: cleanTagList,
    },
    body
  );

  const commit = await commitFiles({
    message: `content: create ${finalSlug}`,
    upserts: [{ path, content: Buffer.from(raw, "utf8") }],
  });

  return commitResult(commit, {
    slug: finalSlug,
    status: draft ? "draft" : "published",
    path,
  });
}

async function updatePost({
  slug: rawSlug,
  newSlug,
  title,
  description,
  content,
  date,
  cover,
  tags,
}) {
  const slug = cleanSlug(rawSlug);
  const existing = await findPost(slug);
  if (!existing) throw new ToolError(`Post not found: ${slug}`);

  const targetSlug = newSlug === undefined ? slug : cleanSlug(newSlug);
  const isDraft = existing.status === "draft";
  const next = {
    title: title === undefined ? existing.title : String(title).trim(),
    description:
      description === undefined
        ? (existing.description ?? "")
        : String(description).trim(),
    content: content === undefined ? existing.content : String(content),
    date: date === undefined ? existing.date : String(date).trim(),
    cover: cover === undefined ? (existing.cover ?? "") : String(cover).trim(),
    tags: tags === undefined ? tagList(existing.tags) : cleanTags(tags),
  };

  const error = validatePost({ ...next, slug: targetSlug });
  if (error) throw new ToolError(error);

  if (targetSlug !== slug) {
    const conflict =
      (await getFile(publishedPath(targetSlug))) ??
      (await getFile(draftPath(targetSlug)));
    if (conflict) throw new ToolError("A post with that slug already exists.");
  }

  const targetPath = isDraft ? draftPath(targetSlug) : publishedPath(targetSlug);
  const raw = serializePost(
    {
      title: next.title,
      description: next.description,
      date: next.date,
      updated: today(),
      cover: next.cover,
      tags: next.tags,
    },
    next.content
  );

  const commit = await commitFiles({
    message: `content: update ${targetSlug}`,
    upserts: [{ path: targetPath, content: Buffer.from(raw, "utf8") }],
    deletes:
      targetSlug !== slug
        ? [isDraft ? draftPath(slug) : publishedPath(slug)]
        : [],
  });

  return commitResult(commit, {
    slug: targetSlug,
    status: isDraft ? "draft" : "published",
    path: targetPath,
  });
}

async function deletePost({ slug: rawSlug }) {
  const slug = cleanSlug(rawSlug);
  const existing = await findPost(slug);
  if (!existing) throw new ToolError(`Post not found: ${slug}`);

  const isDraft = existing.status === "draft";
  const path = isDraft ? draftPath(slug) : publishedPath(slug);
  const commit = await commitFiles({
    message: `content: delete ${slug}`,
    deletes: [path],
  });

  return commitResult(commit, {
    slug,
    status: isDraft ? "draft" : "published",
    deleted: path,
  });
}

async function publishPost({ slug: rawSlug }) {
  const slug = cleanSlug(rawSlug);
  const draft = await readPost(slug, true);
  if (!draft) throw new ToolError(`Draft not found: ${slug}`);

  const existing = await getFile(publishedPath(slug));
  if (existing) {
    throw new ToolError(`A published post with that slug already exists: ${slug}`);
  }

  const tags = tagList(draft.tags);
  const title = String(draft.title ?? "").trim();
  const body = String(draft.content ?? "");
  const date = String(draft.date ?? "").trim();
  const error = validatePost({ title, content: body, date, slug, tags });
  if (error) throw new ToolError(error);

  const raw = serializePost(
    {
      title,
      description: draft.description ?? "",
      date,
      updated: today(),
      cover: draft.cover ?? "",
      tags,
    },
    body
  );

  const commit = await commitFiles({
    message: `content: publish ${slug}`,
    upserts: [{ path: publishedPath(slug), content: Buffer.from(raw, "utf8") }],
    deletes: [draftPath(slug)],
  });

  return commitResult(commit, { slug, status: "published", path: publishedPath(slug) });
}

const TOOLS = [
  {
    name: "list_posts",
    description:
      "List published blog posts and drafts in the aprita.web.id repository (frontmatter metadata only, no content).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: () => listPosts(),
  },
  {
    name: "get_post",
    description:
      "Read a blog post or draft by slug, including its full Markdown content and frontmatter.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Post slug, e.g. my-post-title" },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    handler: getPost,
  },
  {
    name: "create_post",
    description:
      "Create a blog post as a draft (default) or published. Commits posts/<slug>.md (or posts/drafts/<slug>.md) to GitHub. Content is Markdown/MDX body without frontmatter; frontmatter is generated. Default date is today.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        content: { type: "string", description: "Markdown body without frontmatter" },
        date: { type: "string", description: "YYYY-MM-DD; defaults to today" },
        cover: { type: "string", description: "Cover path, e.g. images/foo.jpg" },
        tags: { type: "array", items: { type: "string" }, maxItems: 10 },
        slug: { type: "string", description: "Optional slug; defaults to slugified title" },
        draft: { type: "boolean", description: "true (default) creates a draft; false publishes immediately" },
      },
      required: ["title", "content"],
      additionalProperties: false,
    },
    handler: createPost,
  },
  {
    name: "update_post",
    description:
      "Update an existing post or draft by slug. Only provided fields change. Set newSlug to rename the file; newSlug must not collide with another post.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Existing post slug" },
        newSlug: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        content: { type: "string", description: "Full Markdown body without frontmatter" },
        date: { type: "string", description: "YYYY-MM-DD" },
        cover: { type: "string" },
        tags: { type: "array", items: { type: "string" }, maxItems: 10 },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    handler: updatePost,
  },
  {
    name: "delete_post",
    description: "Delete a published post or draft by slug (commits the deletion to GitHub).",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    handler: deletePost,
  },
  {
    name: "publish_post",
    description:
      "Publish a draft: moves posts/drafts/<slug>.md to posts/<slug>.md in one GitHub commit. Fails if a published post with that slug exists.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    handler: publishPost,
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

const PROTOCOL_VERSION = "2025-06-18";
const INSTRUCTIONS =
  "Tools write Markdown posts to posts/<slug>.md (published) or posts/drafts/<slug>.md (draft) in the aprita.web.id repo via the GitHub API; each call creates a commit. Typical flow: create_post (draft) -> update_post -> publish_post. Frontmatter fields: title, description, date (YYYY-MM-DD), cover (e.g. images/foo.jpg), tags.";

async function handleRequest(message) {
  const { id, method, params } = message;
  const hasId = id !== undefined && id !== null;

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion:
          typeof params?.protocolVersion === "string"
            ? params.protocolVersion
            : PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "blog", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: TOOLS.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      },
    };
  }

  if (method === "tools/call") {
    const tool = TOOLS_BY_NAME.get(params?.name);
    if (!tool) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool: ${params?.name}` },
      };
    }
    const args = params?.arguments ?? {};
    try {
      const result = await tool.handler(args ?? {});
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        },
      };
    } catch (error) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: error instanceof ToolError ? error.message : String(error?.message ?? error),
            },
          ],
        },
      };
    }
  }

  if (!hasId) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function respond(response) {
  if (response) process.stdout.write(JSON.stringify(response) + "\n");
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      process.stderr.write("blog-mcp: invalid JSON line\n");
      continue;
    }
    handleRequest(message)
      .then(respond)
      .catch((error) => {
        process.stderr.write(`blog-mcp: request failed: ${error?.message ?? error}\n`);
      });
  }
});
process.stdin.on("end", () => process.exit(0));
