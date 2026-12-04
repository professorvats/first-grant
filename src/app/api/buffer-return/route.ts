// A Connect Link redirect is only a signal to poll. The board verifies the account.
export function GET() {
  const nonce = crypto.randomUUID();
  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Return to First Grant</title><style nonce="${nonce}">
:root{color-scheme:dark;font:1rem/1.5 system-ui,sans-serif;background:#101113;color:#ededee}
body{min-height:92vh;display:grid;place-items:center;margin:0 1.5rem}main{max-width:26rem}
h1{font-size:1.5rem;line-height:1.25}p{color:#c3c4c8}
</style></head><body><main><h1>Return to your task board</h1>
<p>First Grant checks the connection in the tab where you started. You can close this tab.</p>
</main><script nonce="${nonce}">
history.replaceState(null, "", location.pathname);
try {
  const channel = new BroadcastChannel("first-grant:buffer-return");
  channel.postMessage("recheck");
  channel.close();
} catch {}
window.close();
</script></body></html>`;
  return new Response(html, {headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`,
  }});
}

export const dynamic = "force-dynamic";
