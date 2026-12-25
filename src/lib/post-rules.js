export const RESERVED_SLUGS = new Set([
  "admin",
  "login",
  "api",
  "blog",
  "images",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

export function validatePost({ title, content, date, slug, tags = [] }) {
  if (!title) return "Title is required.";
  if (!String(content ?? "").trim()) return "Content is required.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ""))) {
    return "Date must be YYYY-MM-DD.";
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug ?? ""))) {
    return "Invalid slug.";
  }
  if (RESERVED_SLUGS.has(slug)) {
    return "That slug is reserved by an app route.";
  }
  if (String(content).length > 500_000) {
    return "Post is too large.";
  }
  if (tags.length > 10) {
    return "Use at most 10 tags.";
  }
  return null;
}
