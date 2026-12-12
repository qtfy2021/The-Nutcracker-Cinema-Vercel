"""Inject chat widget CSS/JS into the original HTML files for Vercel deployment."""
from pathlib import Path

BASE = Path(__file__).parent
PUBLIC = BASE / "public"
ORIG_DIR = BASE.parent

CHAT_CSS_LINK = '<link rel="stylesheet" href="/chat-widget.css">'
CHAT_JS_SCRIPT = '<script src="/chat-widget.js"></script>'

for html_name in ["nutcracker-cinema-desktop.html", "nutcracker-cinema-mobile.html"]:
    src = ORIG_DIR / html_name
    dst = PUBLIC / html_name
    content = src.read_text(encoding="utf-8")

    if "</head>" in content and "chat-widget.css" not in content:
        content = content.replace("</head>", CHAT_CSS_LINK + "\n</head>")

    if "</body>" in content and "chat-widget.js" not in content:
        content = content.replace("</body>", CHAT_JS_SCRIPT + "\n</body>")

    dst.write_text(content, encoding="utf-8")
    print(f"Injected chat widget into {html_name} -> {dst}")

print("Done.")