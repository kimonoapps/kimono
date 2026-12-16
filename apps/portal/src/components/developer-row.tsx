"use client";

import { useState } from "react";
import { InkBlot } from "@kimono/ui";
import { JointSwitch } from "./joint-switch";
import { LineIcon } from "./line-icon";
import { setDeveloper } from "./developer";

/** Settings' Developer mode row: one switch for the technical side of every app. */
export function DeveloperRow({ on: initial }: { on: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  /* A new key puts the switch back where the server has it when saving fails. */
  const [key, setKey] = useState(0);
  const [on, setOn] = useState(initial);
  return <label className="k-list-row you-developer">
    <InkBlot tint="#5b6b7a" seed="developer"><LineIcon name="code" /></InkBlot>{/* kata: identity */}
    <span className="k-list-text"><b>Developer mode</b><small>{problem ?? (on ? "On: tool calls in full, Kimono Tools, publishing skills, debug info" : "Tool calls in full, Kimono Tools, publishing skills, debug info")}</small></span>
    <JointSwitch key={key} name="developer" label="Developer mode" defaultChecked={on}
      onChange={(next) => { setProblem(null); setOn(next); void setDeveloper(next).catch((error: Error) => { setProblem(error.message); setOn(!next); setKey((k) => k + 1); }); }} />
  </label>;
}
