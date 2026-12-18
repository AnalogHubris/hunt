export interface ShareTarget {
  id: "copy" | "sms" | "email" | "x" | "facebook";
  label: string;
  href: string;
}

export function shareTargets(url: string, title: string, blurb: string): ShareTarget[] {
  const e = encodeURIComponent;
  const text = title + " — " + blurb;
  return [
    { id: "copy", label: "Copy link", href: url },
    { id: "sms", label: "Text", href: "sms:?&body=" + e(text + " " + url) },
    { id: "email", label: "Email", href: "mailto:?subject=" + e(title) + "&body=" + e(blurb + "\n\n" + url) },
    { id: "x", label: "X", href: "https://x.com/intent/post?text=" + e(text) + "&url=" + e(url) },
    { id: "facebook", label: "Facebook", href: "https://www.facebook.com/sharer/sharer.php?u=" + e(url) },
  ];
}
