import { cookies } from "next/headers";
import { config, identify, pilotEnabled } from "@/lib/reader";
import { NewsAccount } from "@/components/NewsAccount";
import FeedPage from "@/components/FeedPage";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!pilotEnabled()) return <FeedPage />;
  const { issuer, cookie } = config();
  const reader = await identify((await cookies()).get(cookie)?.value);
  if (reader) return <FeedPage pilot />;
  return <main className="min-h-screen bg-[#F7F5EF] px-6 py-24 text-[#182B33]">
    <section className="mx-auto max-w-md border-t-2 border-[#21665D] pt-8">
      <h1 className="text-4xl font-serif font-bold">NotZeke News</h1>
      <p className="my-6">Sign in to read your personal briefing. Your preferences and feedback stay with your account.</p>
      <NewsAccount issuer={issuer} />
      <p className="mt-4 text-sm">New to the pilot? Request access on the next screen.</p>
    </section>
  </main>;
}
