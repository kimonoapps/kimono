import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { Crossing } from "@/components/crossing";
import { LineIcon } from "@/components/line-icon";
import { badAppleSize } from "@/lib/bad-apple-media";
import { getPlatformSettings } from "@/lib/settings";
import { BadAppleUpload } from "./upload";

export const metadata = { title: "Bad Apple · Admin" };

export default async function AdminBadApplePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "owner" && session.user.role !== "admin") redirect("/");
  const [settings, audio, video] = await Promise.all([getPlatformSettings(), badAppleSize("audio.m4a"), badAppleSize("video.mp4")]);

  return <AppShell user={session.user} brandColors={settings.brand.colors} active="admin">
    <div className="page admin-page">
      <div className="topbar">
        <Crossing kind="kakejiku" className="back" href="/admin" aria-label="Back to Admin"><LineIcon name="back" /></Crossing>
        <span><h1>Bad Apple</h1><p className="sub">The music, and the video to play beside it.</p></span>
      </div>
      <div className="seg">
        <BadAppleUpload file="audio.m4a" title="Music" accept=".m4a,audio/mp4" bytes={audio} />
        <BadAppleUpload file="video.mp4" title="Video" accept=".mp4,video/mp4" bytes={video} />
      </div>
    </div>
  </AppShell>;
}
