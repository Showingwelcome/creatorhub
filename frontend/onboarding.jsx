import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";

const KEY = "creatorhub:onboarding:v1";
const platforms = {
  douyin: { name: "Douyin", task: "Download the first post", target: "share-download", hint: "Copy the full share caption of your own work, paste it into Link Download and submit. Once done, open the actual file." },
  xhs: { name: "Xiaohongshu", task: "Download the first note", target: "share-download", hint: "First complete the QR-code login on the main site and copy a valid full note link. Publishing also requires a separate creator login." },
  rednote: { name: "Overseas Xiaohongshu", task: "Download the first overseas Xiaohongshu note", target: "share-download", hint: "Set up a proxy outside mainland China and log in to the main site www.rednote.com, then copy the full note link and submit it for download. Publishing also requires a separate creator login." },
  kuaishou: { name: "Kuaishou", task: "Download the first post", target: "share-download", hint: "Select a Kuaishou account, paste the full share text, and check the save path after the download completes." },
  shipinhao: { name: "WeChat Channels", task: "Sync posts or parse share links", target: "hub", hint: "You can sync this account's posts in My Content; you can also paste a weixin.qq.com/sph/... share link to parse a preview, or connect to the local WeChat Finder protocol to collect search results, profiles, and comments and decrypt videos offline." },
  tiktok: { name: "TikTok", task: "Complete first keyword video collection", target: "collections", hint: "After logging in to your TikTok account, enter 1 keyword for small-scale video and comment collection, then enable media download as needed." },
  bilibili: { name: "Bilibili", task: "Download the first video or monitor danmaku", target: "share-download", hint: "Paste a full Bilibili share text or BV ID into Link Download; you can also pull video timeline danmaku in the Danmaku Monitor." },
  instagram: { name: "Instagram", task: "Download the first post or collect topics", target: "share-download", hint: "After logging in to your Instagram account, paste /p/ or /reel/ links into Link Download to save original images, carousels, or videos; you can also search #hashtags in Keyword Collection." },
  twitter: { name: "Twitter", task: "Download original tweet videos or collect via real-time search", target: "share-download", hint: "After binding an overseas proxy and logging in to an X (Twitter) account, paste an x.com/.../status/... link or a t.co short link to download the highest-quality video and original images, or run keyword collection and profile post monitoring." },
  facebook: { name: "Facebook", task: "Download post videos or track profile/group activity", target: "share-download", hint: "After binding an overseas proxy and logging in to a Facebook account, paste a post/Reel/Watch link or an fb.watch short link to download the original video. You can also run keyword collection, monitor Pages/groups, or use i_user to switch Pages for publishing." },
  youtube: { name: "YouTube", task: "Download HD videos or collect by keyword", target: "share-download", hint: "After binding an overseas proxy and logging in to a YouTube (Google) account, paste a watch/shorts/youtu.be link for a lossless merged download. You can also run keyword collection, monitor channel posts, upload and publish via YouTube Studio, and switch between channels to interact." },
};
function savedState() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "{}");
    return data && typeof data === "object" ? data : {};
  } catch { return {}; }
}

export function Onboarding({ platform }) {
  const [saved, setSaved] = useState(savedState);
  const [open, setOpen] = useState(() => !savedState().seen);
  const [selected, setSelected] = useState(platforms[platform] ? platform : "douyin");
  const [step, setStep] = useState(0);
  const current = platforms[selected];
  const guideBase = document.documentElement.dataset.guideBase || "https://3441293738.github.io/creatorhub/guide/";
  const demo = document.documentElement.dataset.preview === "true";
  function persist(next) {
    setSaved(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode remains usable */ }
  }
  function changeOpen(value) {
    setOpen(value);
    if (!value) persist({ ...saved, seen: true });
  }
  function navigate(target) {
    const bridge = window.CreatorHubBridge;
    bridge.selectPlatform(selected);
    changeOpen(false);
    bridge.navigate(target, true);
  }
  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    <Dialog.Trigger asChild><button type="button" className="ghost" onClick={() => { setSelected(platforms[platform] ? platform : "douyin"); setStep(0); }}>Getting Started Wizard</button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="wb-sheet-overlay" />
      <Dialog.Content className="wb-onboarding">
        <div className="wb-onboarding-head"><span>CREATORHUB / GET STARTED</span><Dialog.Close asChild><button className="ghost sm" aria-label="Close Onboarding Guide">Close</button></Dialog.Close></div>
        <Dialog.Title>Follow three steps to complete your first-time setup</Dialog.Title>
        <Dialog.Description>{demo ? "This is a demo: actions will not log into real accounts or create real tasks." : "First pick a platform, then log in, and finally complete a small task. Nothing is published or sent automatically."}</Dialog.Description>
        <ol className="wb-onboarding-steps" aria-label="Getting started steps">{["Select platform", "Log in to account", "First task"].map((label, i) => <li key={label}><button className="ghost" aria-current={step === i ? "step" : undefined} onClick={() => setStep(i)}>{i + 1}. {label}</button></li>)}</ol>
        {step === 0 && <div><h3>Which platform do you want to use first?</h3><div className="wb-onboarding-platforms">{Object.entries(platforms).map(([key, value]) => <button key={key} className="ghost" aria-pressed={selected === key} onClick={() => setSelected(key)}><b>{value.name}</b><span>{value.task}</span></button>)}</div><p>Capabilities are independent per platform. WeChat Channels supports dual channels via Creator Assistant and the native WeChat protocol; Xiaohongshu's main site and creator login are kept separate.</p></div>}
        {step === 1 && <div><h3>Log in to your{current.name}Account</h3><ol><li>Click the button below to access platform accounts.</li><li>Click the QR scan / web login or Cookie import button at the top of the page to complete login.</li><li>Return to the account list to check status, then from“Getting Started Wizard”Continue.</li></ol><p>{selected === "xhs" || selected === "rednote" ? "First scan the QR code to get main-site read access. Publishing notes also requires a separate creator login." : "Login requires a browser window that pops up on this machine. If the account list is empty, complete the login first."}</p><button type="button" onClick={() => navigate("accounts")}>Go to{current.name}Accounts Page</button></div>}
        {step === 2 && <div><h3>{current.task}</h3><p>{current.hint}</p><button type="button" onClick={() => navigate(current.target)}>Go to operation page</button><p><label className="wb-onboarding-check"><input type="checkbox" checked={saved.completed?.[selected] === true} onChange={e => persist({ ...saved, completed: { ...saved.completed, [selected]: e.target.checked } })} />I've reviewed the results; mark this route as complete</label></p><small>This is your manual learning record and does not mean the system has verified the account or task status. Records are saved in the current browser; you will need to re-mark them after switching ports or devices.</small></div>}
        <a href={`${guideBase}${selected}/`} target="_blank" rel="noopener noreferrer">Open{current.name}Image & text tutorial ↗</a>
        <div className="wb-onboarding-footer"><button className="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Previous step</button>{step < 2 ? <button onClick={() => setStep(step + 1)}>Next step</button> : <button onClick={() => changeOpen(false)}>Back to workspace</button>}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
