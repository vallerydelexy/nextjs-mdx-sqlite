import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import { getAllSlugs, getPost } from "@/lib/posts";
import { siteConfig } from "@/config/site";
import Grain from "@/components/Grain";
import { mdxOptions } from "@/config/mdxOptions";
import TableOfContents from "@/components/TableOfContent";
import { mdxComponents } from "@/components/MdxComponents";
import CatLottie from "@/components/CatLottie";
import CoinLottie from "@/components/CoinLottie";

export const dynamicParams = false;

const panelClass =
  "rounded-2xl border border-white/50 bg-white/80 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.25)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/10 dark:bg-[#0b1020]/80 dark:shadow-[0_24px_70px_-24px_rgba(0,0,0,0.8)]";

const proseClass =
  "article-prose prose prose-stone mx-auto max-w-3xl dark:prose-invert prose-headings:scroll-mt-24 prose-headings:tracking-tight prose-headings:text-stone-900 dark:prose-headings:text-stone-50 prose-p:leading-relaxed prose-p:text-stone-700 dark:prose-p:text-stone-200 prose-a:text-amber-700 dark:prose-a:text-amber-400 prose-strong:text-stone-900 dark:prose-strong:text-stone-100 prose-code:rounded-md prose-code:bg-stone-900/[0.06] prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal prose-code:text-stone-800 prose-code:before:content-none prose-code:after:content-none dark:prose-code:bg-white/10 dark:prose-code:text-stone-100 prose-pre:my-6 prose-pre:overflow-x-auto prose-pre:rounded-xl prose-pre:border prose-pre:border-white/10 prose-pre:bg-[#282c34] prose-pre:p-4 prose-pre:text-sm prose-pre:shadow-lg prose-blockquote:border-l-amber-500/70 prose-blockquote:text-stone-700 dark:prose-blockquote:text-stone-300 prose-li:text-stone-700 dark:prose-li:text-stone-200 prose-th:text-stone-900 dark:prose-th:text-stone-100 prose-td:text-stone-700 dark:prose-td:text-stone-200 prose-hr:border-stone-900/10 dark:prose-hr:border-white/10";

export async function generateStaticParams() {
  return getAllSlugs();
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return {};

  return {
    title: post.title,
    description: post.description,
    openGraph: {
      title: post.title,
      description: post.description,
      images: post.cover ? [new URL(post.cover, siteConfig.url).toString()] : [],
    },
  };
}

export default async function Blog({ params }) {
  const slug = (await params).slug;
  const post = getPost(slug);
  if (!post) {
    notFound();
  }

  const date =
    post.updated && post.updated !== post.date
      ? `updated ${new Date(post.updated).toDateString()}`
      : new Date(post.date).toDateString();

  const isContactPage = slug === "contact";

  if (isContactPage) {
    return (
      <main className="relative mx-auto max-w-4xl px-4 pb-24 pt-24 sm:px-6">
        <Grain />
        <div className={`${panelClass} px-5 py-10 sm:px-10`}>
          <div className="flex justify-center items-center gap-4">
            <CoinLottie />
            <h1 className="text-balance text-center text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
              {post.title}
            </h1>
            <CatLottie />
          </div>
          {post.description && (
            <p className="mt-4 text-center text-base text-stone-700 dark:text-stone-200">
              {post.description}
            </p>
          )}
          <div className={`${proseClass} mt-6 max-w-2xl px-1`}>
            <MDXRemote
              source={post.content}
              options={mdxOptions}
              components={mdxComponents}
            />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="relative mx-auto max-w-6xl px-4 pb-24 pt-24 sm:px-6">
      <Grain />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <TableOfContents content={post.content} />
        </aside>
        <div className={`${panelClass} min-w-0 px-5 py-8 sm:px-10 sm:py-12`}>
          <header className="mx-auto max-w-3xl text-center">
            <h1 className="text-balance text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50 sm:text-4xl">
              {post.title}
            </h1>
            <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">
              {date}
            </p>
            {post.description && (
              <p className="mt-4 text-pretty text-base leading-relaxed text-stone-700 dark:text-stone-200">
                {post.description}
              </p>
            )}
          </header>

          {post.cover && (
            <div className="mx-auto my-8 max-w-3xl overflow-hidden rounded-xl border border-stone-900/10 shadow-lg dark:border-white/10">
              <img
                className="w-full object-cover"
                src={post.cover}
                alt={post.title}
              />
            </div>
          )}

          <div className={proseClass}>
            <MDXRemote
              source={post.content}
              options={mdxOptions}
              components={mdxComponents}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
