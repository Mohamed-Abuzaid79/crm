#!/usr/bin/env python3
"""
build_inspect.py — regenerate the static screen dump of the MEPiX CRM dev build.

For every screen it renders the real app in headless Chrome at 1440x1000, saves the
resulting DOM as a standalone HTML file with the stylesheet inlined and every real
business value replaced by a placeholder, then writes an index page and an all.txt twin.

Usage (from anywhere):
    python3 dev/tools/build_inspect.py            # full rebuild
    python3 dev/tools/build_inspect.py --fast     # skip the slow routes

Requires: google-chrome on PATH, network access to the published dev build.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request

BASE = "https://mohamed-abuzaid79.github.io/crm/dev/"
SUPABASE = "https://dowygakmxwhisgrmockc.supabase.co"
ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvd3lnYWtteHdoaXNncm1vY2tjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MjAzMzMsImV4cCI6MjExMjk5NjMzM30.HvFamSuSzPPDLJ-AQKv1GJi4vMjqB7sKtWnM_T5Sb0k"
DEMO = ("demo@mbmepix.local", "Demo-WocBIaUXcU6dHWVK")
SCHEMA = "dev"
OUT = os.path.dirname(os.path.abspath(__file__)).replace("/tools", "") + "/inspect"

ROUTES = [
    ("dashboard", "Dashboard", "KPI cards, pipeline by currency, charts, quick actions", "#/dashboard"),
    ("my-workspace", "My Workspace", "Personal projects, follow-ups, activity, daily report status", "#/my"),
    ("clients", "Clients", "Client list with search, country filter and project counts", "#/clients"),
    ("clients-prospects", "Prospects", "Clients without a client code, kept apart until coded", "#/clients?view=prospects"),
    ("contacts", "Contacts", "Contact directory with client link and WhatsApp shortcut", "#/contacts"),
    ("projects", "Projects (list)", "Project list with stage, priority, owner, value, health", "#/projects"),
    ("projects-kanban", "Projects (kanban)", "Drag-and-drop board across the open stages", "#/projects?view=kanban"),
    ("project-new", "New project (wizard)", "Five-step creation wizard, step 1", "#/projects/new"),
    ("followups", "Follow-ups", "Today, overdue, upcoming, without result", "#/followups"),
    ("visits", "Visits", "Visit list with status and next follow-up", "#/visits"),
    ("visit-new", "New visit", "Structured visit report form with business-card upload", "#/visits/new"),
    ("activities", "Daily Activities", "System-recorded and manually logged activity", "#/activities"),
    ("calendar", "Calendar & Tasks", "Month grid with visits, follow-ups, tasks and quotation expiry", "#/calendar"),
    ("quotations", "Quotations", "Quotation register with status and expiry", "#/quotations"),
    ("suppliers", "Suppliers", "Supplier register with linked project counts", "#/suppliers"),
    ("machines", "Machine Catalog", "Machines grouped by category", "#/machines"),
    ("pipeline", "Sales Pipeline", "Weighted and unweighted pipeline per currency, forecasts", "#/pipeline"),
    ("targets", "Sales Targets", "Targets per year, quarter, month and employee", "#/targets"),
    ("reports", "Reports & Analytics", "Fifteen reports with filters and export", "#/reports"),
    ("daily-reports", "Daily Team Reports", "Automatic daily report built from recorded activity", "#/daily"),
    ("documents", "Document Center", "All uploaded files with entity and size", "#/documents"),
    ("users", "Users", "Accounts, roles, invite links", "#/admin/users"),
    ("settings", "System Settings", "Company data, cities and client codes, stages, demo switch", "#/admin/settings"),
    ("audit", "Audit Log", "Append-only change history", "#/admin/audit"),
    ("data", "Import / Export", "CSV import with preview, CSV/Excel export", "#/admin/data"),
    ("backup", "Backup & Recovery", "JSON backup export and restore notes", "#/admin/backup"),
    ("dashboard-ar", "Dashboard (Arabic)", "Dashboard with the full RTL Arabic interface", "&lang=ar#/dashboard"),
    ("projects-ar", "Projects (Arabic)", "Project list in Arabic RTL", "&lang=ar#/projects"),
]

# ----------------------------------------------------------------- masking
def fetch_rows(table, select):
    import urllib.request as u
    body = json.dumps({"email": DEMO[0], "password": DEMO[1]}).encode()
    req = u.Request(SUPABASE + "/auth/v1/token?grant_type=password", data=body,
                    headers={"apikey": ANON, "Content-Type": "application/json"})
    token = json.load(u.urlopen(req))["access_token"]
    url = f"{SUPABASE}/rest/v1/{table}?select={select}&limit=5000"
    req = u.Request(url, headers={"apikey": ANON, "Authorization": "Bearer " + token,
                                  "Accept-Profile": SCHEMA})
    return json.load(u.urlopen(req))


def build_mask():
    """Real values -> placeholder. Longest first so partial matches never leak."""
    pairs = []
    clients = fetch_rows("customers", "id,code,name,phone,email")
    for i, c in enumerate(sorted(clients, key=lambda r: (r.get("name") or ""))):
        n = f"Client {i + 1:03d}"
        if c.get("name"):
            pairs.append((c["name"], n))
        if c.get("code"):
            pairs.append((c["code"], f"CC{i + 1:03d}"))
        if c.get("phone"):
            pairs.append((c["phone"], "+20 100 000 0000"))
        if c.get("email"):
            pairs.append((c["email"], f"client{i + 1:03d}@example.com"))
    contacts = fetch_rows("contacts", "name,mobile,phone,email")
    for i, c in enumerate(sorted(contacts, key=lambda r: (r.get("name") or ""))):
        if c.get("name"):
            pairs.append((c["name"], f"Contact {i + 1:03d}"))
        for f in ("mobile", "phone"):
            if c.get(f):
                pairs.append((c[f], "+20 100 000 0000"))
        if c.get("email"):
            pairs.append((c["email"], f"contact{i + 1:03d}@example.com"))
    for i, s in enumerate(sorted(fetch_rows("suppliers", "name"), key=lambda r: r.get("name") or "")):
        if s.get("name"):
            pairs.append((s["name"], f"Supplier {i + 1:02d}"))
    for i, p in enumerate(sorted(fetch_rows("projects", "project_code"), key=lambda r: r.get("project_code") or "")):
        if p.get("project_code"):
            pairs.append((p["project_code"], f"CC{i + 1:03d}/XX/{200 + i}"))
    # drop values that are too short or too generic to replace safely
    clean = []
    for real, fake in pairs:
        real = real.strip()
        if len(real) < 3:
            continue
        if real.lower() in ("egypt", "cairo", "other", "supplier", "client", "contact"):
            continue
        clean.append((real, fake))
    clean.sort(key=lambda p: len(p[0]), reverse=True)
    # normalised phone variants
    extra = []
    for real, fake in list(clean):
        digits = re.sub(r"\D", "", real)
        if len(digits) >= 8:
            extra.append((digits, re.sub(r"\D", "", fake)))
    return clean + extra


def mask_html(html, pairs):
    for real, fake in pairs:
        if real in html:
            html = html.replace(real, fake)
    return html

# ----------------------------------------------------------------- capture
CHROME = shutil.which("google-chrome") or shutil.which("google-chrome-stable") or shutil.which("chromium")


def render(url, budget=9000):
    profile = tempfile.mkdtemp(prefix="inspect-")
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
           "--window-size=1440,1000", f"--virtual-time-budget={budget}",
           f"--user-data-dir={profile}", "--dump-dom", url]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=120).stdout
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    return out


FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Inter:wght@400;500;600&family=Cairo:wght@400;600;700&display=swap" rel="stylesheet">')


def shot(html_body, css, out_png, dir_attr="ltr"):
    tmp = tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8")
    tmp.write(f"""<!doctype html><html dir="{dir_attr}"><head><meta charset="utf-8">{FONTS}
<style>{css}</style></head><body>{html_body}</body></html>""")
    tmp.close()
    profile = tempfile.mkdtemp(prefix="shot-")
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
           "--window-size=1440,1000", "--virtual-time-budget=4000",
           f"--user-data-dir={profile}", f"--screenshot={out_png}", "file://" + tmp.name]
    try:
        subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    finally:
        shutil.rmtree(profile, ignore_errors=True)
        os.unlink(tmp.name)
    return os.path.exists(out_png)


def inline_css(html, css):
    html = re.sub(r'<link rel="stylesheet" href="[^"]*app\.css[^"]*">', f"<style>\n{css}\n</style>", html)
    html = re.sub(r"<script[^>]*>.*?</script>", "", html, flags=re.S)
    html = re.sub(r"<script[^>]*/>", "", html)
    return html


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fast", action="store_true", help="only the first eight screens")
    ap.add_argument("--only", default="", help="comma-separated slugs to build")
    args = ap.parse_args()
    if not CHROME:
        sys.exit("google-chrome not found")

    os.makedirs(OUT, exist_ok=True)
    css = urllib.request.urlopen(BASE + "assets/css/app.css").read().decode()
    pairs = build_mask()
    print(f"masking {len(pairs)} values")

    routes = ROUTES[:8] if args.fast else ROUTES
    if args.only:
        wanted = [x.strip() for x in args.only.split(",") if x.strip()]
        routes = [r for r in ROUTES if r[0] in wanted]
    results = []
    for slug, title, desc, hashroute in routes:
        url = BASE + "?inspect=1" + hashroute
        html = render(url)
        html = inline_css(html, css)
        html = mask_html(html, pairs)
        body = re.sub(r"^.*?<body[^>]*>", "", html, flags=re.S)
        body = body.split("</body>")[0]
        title_tag = f"{title} — MEPiX CRM (static screen)"
        page = f"""<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title_tag}</title>
<meta name="description" content="{desc}. Static snapshot of the MEPiX CRM development build; no JavaScript required.">
<link rel="icon" href="../../assets/img/favicon.svg" type="image/svg+xml">
<style>
{css}
.inspect-bar{{position:sticky;top:0;z-index:999;background:#00142D;color:#fff;padding:10px 18px;font:13px/1.4 Inter,sans-serif;display:flex;gap:14px;align-items:center;flex-wrap:wrap}}
.inspect-bar a{{color:#E8C984;text-decoration:none}}
.inspect-bar b{{color:#fff}}
.inspect-bar span{{color:#9fb0c2}}
</style>
</head>
<body>
<div class="inspect-bar"><b>{title}</b><span>{desc}</span><a href="../index.html">← All screens</a><span>Static snapshot · data masked</span></div>
{body}
</body>
</html>
"""
        path = os.path.join(OUT, slug + ".html")
        open(path, "w", encoding="utf-8").write(page)
        size = len(page.encode())
        os.makedirs(os.path.join(OUT, "shots"), exist_ok=True)
        png = os.path.join(OUT, "shots", slug + ".png")
        ok = shot(body, css, png, "rtl" if slug.endswith("-ar") else "ltr")
        png_size = os.path.getsize(png) if ok else 0
        print(f"  {slug:20s} {size:7d} bytes html / {png_size:7d} bytes png")
        results.append((slug, title, desc, size, png_size))

    # index is always built from every screen present on disk, so chunked runs still produce a full index
    present = []
    for slug, title, desc, _hash in ROUTES:
        hp = os.path.join(OUT, slug + ".html")
        pp = os.path.join(OUT, "shots", slug + ".png")
        if os.path.exists(hp) and os.path.exists(pp):
            present.append((slug, title, desc, os.path.getsize(hp), os.path.getsize(pp)))
    if present:
        results = present
    # index
    cards = "\n".join(
        f'<section class="mod"><header><h2>{title}</h2><p>{desc}</p></header>'
        f'<a href="shots/{slug}.png"><img src="shots/{slug}.png" alt="{title} screen" loading="lazy"></a>'
        f'<footer><a href="shots/{slug}.png">Full-size image</a> &middot; <a href="{slug}.html">Static HTML snapshot</a>'
        f'<span>{size // 1024} KB &middot; {png_size // 1024} KB</span></footer></section>'
        for slug, title, desc, size, png_size in results)
    index = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MEPiX CRM — static screen dump</title>
<meta name="description" content="Static, JavaScript-free snapshots of every MEPiX CRM development screen with all client data masked.">
<link rel="icon" href="../../assets/img/favicon.svg" type="image/svg+xml">
<style>
body{{margin:0;font:15px/1.6 Inter,system-ui,sans-serif;color:#10202f;background:#F4F6F9}}
header{{background:#00142D;color:#fff;padding:28px 26px}}
header h1{{margin:0 0 6px;font:600 22px Montserrat,sans-serif}}
header p{{margin:0;color:#a9b8c8;font-size:14px}}
main{{max-width:1100px;margin:0 auto;padding:22px}}
main{{max-width:1240px}}
.mod{{background:#fff;border:1px solid #e3e8ee;border-radius:12px;overflow:hidden;margin-bottom:22px}}
.mod header{{padding:16px 18px;border-bottom:1px solid #eef1f5}}
.mod header h2{{margin:0;font:600 16px Montserrat,sans-serif;color:#00142D}}
.mod header p{{margin:3px 0 0;color:#66788a;font-size:13.5px}}
.mod img{{display:block;width:100%;height:auto;border-bottom:1px solid #eef1f5}}
.mod footer{{padding:10px 18px;font-size:13px;color:#66788a}}
.mod footer span{{float:right;color:#8794a3}}
a{{color:#0b5cad;text-decoration:none}}a:hover{{text-decoration:underline}}
.note{{background:#fff;border:1px solid #e3e8ee;border-radius:10px;padding:14px 16px;margin:18px 0;font-size:13.5px;color:#44546a}}
</style>
</head>
<body>
<header>
  <h1>MEPiX CRM — static screen dump</h1>
  <p>Every screen of the development build, rendered in a real browser and saved without JavaScript. All client names, phones, emails and codes are placeholders.</p>
</header>
<main>
  <div class="note">This package exists so the interface can be reviewed by tools that do not run JavaScript. Each page is a full HTML snapshot with the stylesheet inlined; the live app is at <a href="../index.html">/crm/dev/</a>. A plain-text twin is at <a href="all.txt">all.txt</a>.</div>
{cards}
</main>
</body>
</html>
"""
    open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(index)

    # all.txt twin
    lines = ["MEPiX CRM — static screen dump (plain text)", "=" * 60,
             "Every screen of the development build, with all client data masked.", ""]
    for slug, title, desc, size, png_size in results:
        html = open(os.path.join(OUT, slug + ".html"), encoding="utf-8").read()
        body = html.split("<body>")[1].split("</body>")[0]
        text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", body, flags=re.S)
        text = re.sub(r"<[^>]+>", " ", text)
        text = re.sub(r"&nbsp;", " ", text)
        text = re.sub(r"&amp;", "&", text)
        text = re.sub(r"[ \t]+", " ", text)
        text = re.sub(r"\n\s*\n+", "\n", text).strip()
        lines.append("-" * 60)
        lines.append(f"SCREEN: {title}  ({slug}.html)")
        lines.append(desc)
        lines.append("")
        lines.append(text[:6000])
        lines.append("")
    open(os.path.join(OUT, "all.txt"), "w", encoding="utf-8").write("\n".join(lines))
    print(f"index.html + all.txt written ({len(results)} screens)")


if __name__ == "__main__":
    main()
