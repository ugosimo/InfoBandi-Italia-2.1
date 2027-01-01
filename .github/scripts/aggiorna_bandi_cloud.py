"""Aggiornamento automatico della bacheca Bonus e bandi LIVE (sola lettura dal Foglio Google).

Progettato per girare in GitHub Actions (100% stdlib Python 3.12, zero dipendenze esterne).
Legge:
  - Scheda 'Scadenzario' (CSV export, solo lettura)
  - Scheda 'Letture_Live' (CSV export, solo lettura)
  - Eventuale file esistente assets/bandi-dati.js (per non perdere schede attive o bollettini validi)

Protezioni integrate (4 guardrail):
  1. Output JSON strutturato da Gemini API (se GEMINI_API_KEY è impostata)
  2. Allowlist URL: Gemini può citare solo link presenti davvero in Scadenzario o Letture_Live
  3. Protezione pagine vuote: mantiene le schede attive già pubblicate se lo scraper ha letto vuoto
  4. Fallback sicuro: se GEMINI_API_KEY manca o va in 429/errore, aggiorna comunque da Scadenzario

Genera:
  - assets/bandi-dati.js (solo se ci sono variazioni sostanziali oltre al timestamp)
  - Aggiorna ?v=YYYYMMDD-HHMM in index.html (cache-busting automatico per tutti gli utenti)
  - .github_pr_body.md con tabella di revisione e stato HTTP dei link cliccabili
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, date, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BANDI_FILE = ROOT / "assets" / "bandi-dati.js"
INDEX_FILE = ROOT / "index.html"
PR_BODY_FILE = ROOT / ".github_pr_body.md"

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

UMBRIA_KEYWORDS = (
    "umbria", "città di castello", "citta di castello", "san giustino",
    "perugia", "gubbio", "umbertide", "montone", "lisciano", "citerna",
    "pietralunga", "terni", "foligno", "assisi", "spoleto", "orvieto",
    "todi", "bastia", "corciano", "zona sociale", "adisu", "sviluppumbria",
)
TOSCANA_KEYWORDS = (
    "toscana", "arezzo", "sansepolcro", "cortona", "siena", "firenze",
    "pisa", "giovanisì", "giovanisi", "dsu toscana", "valdarno", "valtiberina",
    "anghiari", "pienza", "montepulciano", "livorno", "lucca", "prato", "pistoia",
)

URL_RE = re.compile(r"https?://[^\s\"'<>)\],;]+", re.IGNORECASE)


def clean_text(raw: str) -> str:
    return re.sub(r"\s+", " ", (raw or "").strip())


def clean_url(raw: str) -> str:
    s = (raw or "").strip().rstrip(".,;)")
    if s.lower().startswith(("https://", "http://")):
        return s
    return ""


def parse_date_it(raw: str) -> tuple[str, str]:
    s = (raw or "").strip()
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", s)
    if not m:
        return "", ""
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        dt = date(y, mo, d)
    except ValueError:
        return "", ""
    return dt.isoformat(), dt.strftime("%d/%m/%Y")


def normalize_tipo(raw: str) -> str:
    t = (raw or "").strip().lower()
    if "scaduto" in t:
        return "scaduto"
    if "annunciat" in t:
        return "annunciato"
    if "apertura attesa" in t or "stima" in t:
        return "in_arrivo"
    if "aperto" in t or "finestra attiva" in t:
        return "aperto"
    if "promemoria" in t:
        return "promemoria"
    if "scadenza" in t:
        return "scadenza"
    return "aperto"


def detect_area(territorio: str, ente: str, extra: str = "") -> str:
    txt = f"{territorio} {ente} {extra}".lower()
    if any(k in txt for k in UMBRIA_KEYWORDS):
        return "Umbria"
    if any(k in txt for k in TOSCANA_KEYWORDS):
        return "Toscana"
    return "Nazionale"


def dedup_key(url: str, titolo: str) -> str:
    if url:
        return "u:" + url.rstrip("/").lower()
    return "t:" + re.sub(r"[^a-z0-9]+", " ", titolo.lower()).strip()[:60]


def fetch_sheet_csv(sheet_id: str, tab_name: str) -> list[list[str]]:
    url = (
        f"https://docs.google.com/spreadsheets/d/{urllib.parse.quote(sheet_id)}"
        f"/gviz/tq?tqx=out:csv&sheet={urllib.parse.quote(tab_name)}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": BROWSER_UA})
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    return list(csv.reader(io.StringIO(raw)))


def load_existing_data() -> dict:
    if not BANDI_FILE.exists():
        return {"bollettino": None, "bandi": []}
    txt = BANDI_FILE.read_text(encoding="utf-8")
    m = re.search(r"window\.INFOBANDI_BANDI\s*=\s*(\{.*\})\s*;", txt, flags=re.DOTALL)
    if not m:
        return {"bollettino": None, "bandi": []}
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError:
        return {"bollettino": None, "bandi": []}


def parse_scadenzario(rows: list[list[str]]) -> list[dict]:
    if not rows or len(rows) < 2:
        raise RuntimeError("Scheda Scadenzario vuota o non valida.")
    bandi: list[dict] = []
    for row in rows[1:]:
        row = list(row) + [""] * max(0, 9 - len(row))
        raw_data, raw_tipo, misura, ente, territorio, _gg, segnalato, link, note = row[:9]
        titolo = clean_text(misura)
        if not titolo:
            continue
        data_iso, data_label = parse_date_it(raw_data)
        _, seg_label = parse_date_it(segnalato)
        stato = normalize_tipo(raw_tipo)
        territorio_clean = clean_text(territorio)
        ente_clean = clean_text(ente)
        url_clean = clean_url(link)
        bandi.append({
            "titolo": titolo,
            "ente": ente_clean,
            "territorio": territorio_clean,
            "area": detect_area(territorio_clean, ente_clean),
            "stato": stato,
            "tipoLabel": clean_text(raw_tipo),
            "data": data_iso,
            "dataLabel": data_label,
            "segnalato": seg_label,
            "link": url_clean,
            "note": clean_text(note),
        })
    return bandi


def build_allowlist(scad_bandi: list[dict], letture_rows: list[list[str]], existing_bandi: list[dict]) -> set[str]:
    allowed: set[str] = set()
    for b in scad_bandi + existing_bandi:
        u = clean_url(b.get("link", ""))
        if u:
            allowed.add(u)
            allowed.add(u.rstrip("/"))
    for row in letture_rows[1:]:
        for cell in row:
            for found in URL_RE.findall(cell or ""):
                u = clean_url(found)
                if u:
                    allowed.add(u)
                    allowed.add(u.rstrip("/"))
    return allowed


def url_in_allowlist(url: str, allowed: set[str]) -> bool:
    u = clean_url(url)
    if not u:
        return False
    return u in allowed or u.rstrip("/") in allowed


def summarize_letture_for_gemini(letture_rows: list[list[str]]) -> tuple[str, list[str], str]:
    if not letture_rows or len(letture_rows) < 2:
        return "", [], ""
    righe: list[str] = []
    empty_pages: list[str] = []
    latest_date = ""
    for row in letture_rows[1:]:
        row = list(row) + [""] * max(0, 6 - len(row))
        giorno, ente, pagina, url, data_ctrl, contenuto = [clean_text(c) for c in row[:6]]
        if not ente and not pagina:
            continue
        if data_ctrl and data_ctrl > latest_date:
            latest_date = data_ctrl
        if len(contenuto) < 25:
            empty_pages.append(f"{ente} – {pagina}")
            continue
        # Limita ogni riga per restare compatti nel prompt
        snippet = contenuto[:900]
        righe.append(f"[{giorno}] {ente} – {pagina} ({data_ctrl})\nURL: {url}\nESTRATTO: {snippet}")
    joined = "\n\n".join(righe)
    return joined[:24000], empty_pages, latest_date


def discover_gemini_models(api_key: str) -> list[str]:
    """Scopre dinamicamente i modelli Flash testuali disponibili per generateContent."""
    fallbacks = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"]
    req = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
        headers={"x-goog-api-key": api_key},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return fallbacks

    excluded = ("tts", "image", "audio", "embedding", "vision", "live", "robotics", "computer-use", "exp")
    candidates: list[tuple[tuple, str]] = []
    for m in data.get("models", []):
        methods = m.get("supportedGenerationMethods") or []
        if "generateContent" not in methods:
            continue
        raw_name = str(m.get("name", ""))
        short = raw_name.split("/", 1)[-1]
        low = short.lower()
        if "flash" not in low or any(tok in low for tok in excluded):
            continue
        vm = re.search(r"gemini-(\d+(?:\.\d+)?)", low)
        ver = float(vm.group(1)) if vm else 0.0
        is_stable = 1 if "preview" not in low else 0
        not_lite = 1 if "lite" not in low else 0
        # Ordina: versione più alta, poi stabile prima di preview, poi standard prima di lite
        candidates.append(((ver, not_lite, is_stable, -len(short)), short))

    candidates.sort(reverse=True)
    ordered = [name for _, name in candidates[:4]]
    for fb in fallbacks:
        if fb not in ordered:
            ordered.append(fb)
    return ordered


def call_gemini_bollettino(
    api_key: str,
    letture_text: str,
    latest_date: str,
    allowed_urls: set[str],
) -> tuple[dict | None, str]:
    if not api_key:
        return None, "GEMINI_API_KEY non configurata: mantenuto l'ultimo bollettino valido (aggiornato solo Scadenzario)."
    if not letture_text:
        return None, "Letture_Live non contiene nuovi estratti leggibili: mantenuto l'ultimo bollettino valido."

    prompt = (
        "Sei l'assistente editoriale di InfoBandi Italia (sito informativo gratuito per famiglie e lavoratori).\n"
        "Leggi gli estratti ufficiali provenienti da 'Letture_Live' qui sotto e produci ESCLUSIVAMENTE un oggetto JSON valido con questa struttura:\n"
        "{\n"
        '  "focus": "Focus sintetico in 1 riga (es. Focus Regioni, Lavoratori e Misure Nazionali)",\n'
        '  "inBreve": ["Massimo 3 frasi brevi e chiare con le novità più utili"],\n'
        '  "aggiornamenti": [\n'
        '    {"titolo": "Ente – Nome misura", "testo": "Descrizione breve", "link": "URL esatto preso dagli estratti oppure stringa vuota"}\n'
        "  ]\n"
        "}\n"
        "Regole tassative:\n"
        "- Non inventare mai scadenze, importi o URL. Ogni 'link' DEVE comparire identico negli estratti sotto.\n"
        "- Ignora comunicazioni di chiusura uffici, bandi solo per imprese senza impatto famiglie/lavoratori o feed RSS XML.\n"
        "- Scrivi in italiano semplice, chiaro e conciso. Nessun markdown, solo JSON puro.\n\n"
        f"ESTRATTI LETTURE_LIVE (ultimo controllo {latest_date}):\n{letture_text}"
    )

    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }).encode("utf-8")

    models = discover_gemini_models(api_key)
    parsed = None
    used_model = ""
    last_err = ""
    for model_name in models[:4]:
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text_out = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text_out)
            used_model = model_name
            break
        except urllib.error.HTTPError as e:
            last_err = f"HTTP {e.code} su `{model_name}`"
            if e.code in (404, 429, 500, 503):
                continue
            break
        except Exception as e:
            last_err = f"{type(e).__name__} su `{model_name}`"
            continue

    if parsed is None:
        return None, f"Gemini API non disponibile ({last_err}): mantenuto l'ultimo bollettino valido (fallback sicuro)."

    in_breve = [clean_text(str(x)) for x in parsed.get("inBreve", []) if clean_text(str(x))][:4]
    agg_out = []
    dropped_urls = 0
    for it in parsed.get("aggiornamenti", [])[:8]:
        if not isinstance(it, dict):
            continue
        t = clean_text(str(it.get("titolo", "")))
        desc = clean_text(str(it.get("testo", "")))
        lnk = clean_url(str(it.get("link", "")))
        if lnk and not url_in_allowlist(lnk, allowed_urls):
            lnk = ""
            dropped_urls += 1
        if t:
            agg_out.append({"titolo": t, "testo": desc, "link": lnk})

    if not in_breve and not agg_out:
        return None, "Risposta Gemini vuota: mantenuto l'ultimo bollettino valido."

    date_label = datetime.now(timezone.utc).strftime("%d/%m/%Y")
    if latest_date:
        m = re.search(r"(\d{1,2}/\d{1,2}/\d{4})", latest_date)
        if m:
            date_label = m.group(1)

    bollettino = {
        "titolo": "🔵 BANDI E AGEVOLAZIONI",
        "focus": clean_text(str(parsed.get("focus", ""))) or "Aggiornamento dalle fonti ufficiali",
        "data": date_label,
        "inBreve": in_breve,
        "aggiornamenti": agg_out,
    }
    note = f"Bollettino generato con Gemini API (`{used_model}`)."
    if dropped_urls:
        note += f" Rimossi {dropped_urls} link non presenti nell'allowlist delle fonti."
    return bollettino, note


def check_url_status(url: str) -> tuple[str, str]:
    if not url:
        return "—", "Nessun link"
    ctx = ssl.create_default_context()
    for method in ("HEAD", "GET"):
        req = urllib.request.Request(url, headers={"User-Agent": BROWSER_UA}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
                code = resp.status
                final_url = resp.geturl()
                if final_url.rstrip("/") != url.rstrip("/"):
                    return "↪️", f"HTTP {code} (redirect)"
                return "✅", f"HTTP {code} OK"
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 405, 501):
                continue
            return "⚠️", f"HTTP {e.code}"
        except Exception as e:
            if method == "HEAD":
                continue
            return "⚠️", f"Errore rete ({type(e).__name__})"
    return "⚠️", "Non verificabile"


def canonical_content(payload: dict) -> str:
    clone = dict(payload)
    clone.pop("aggiornato", None)
    clone.pop("aggiornatoISO", None)
    return json.dumps(clone, ensure_ascii=False, sort_keys=True)


def bump_index_version(version_tag: str) -> bool:
    if not INDEX_FILE.exists():
        return False
    raw = INDEX_FILE.read_bytes().decode("utf-8")
    new_raw, count = re.subn(
        r'assets/bandi-dati\.js\?v=[^"\'>\s]+',
        f"assets/bandi-dati.js?v={version_tag}",
        raw,
    )
    if count and new_raw != raw:
        INDEX_FILE.write_bytes(new_raw.encode("utf-8"))
        return True
    return False


def main() -> int:
    sheet_id = os.environ.get("SHEET_ID", "").strip()
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not sheet_id:
        print("ERRORE: GitHub Secret 'SHEET_ID' mancante.", file=sys.stderr)
        return 1

    print("1) Lettura Scadenzario e Letture_Live dal Foglio Google (sola lettura)...")
    scad_rows = fetch_sheet_csv(sheet_id, "Scadenzario")
    try:
        letture_rows = fetch_sheet_csv(sheet_id, "Letture_Live")
    except Exception as e:
        print(f"Avviso: Letture_Live non disponibile ({e}), continuo solo con Scadenzario.")
        letture_rows = []

    existing = load_existing_data()
    existing_bandi = existing.get("bandi") or []
    existing_bol = existing.get("bollettino")

    scad_bandi = parse_scadenzario(scad_rows)
    scad_by_key = {dedup_key(b["link"], b["titolo"]): b for b in scad_bandi}

    # Protezione non distruttiva:
    # - Per ogni bando presente in Scadenzario usiamo i dati aggiornati, ma se la scheda esistente
    #   aveva una scadenza o note più dettagliate e Scadenzario è vuoto su quei campi, le preserviamo.
    merged: dict[str, dict] = {}
    preserved_extra = 0
    for b in scad_bandi:
        k = dedup_key(b["link"], b["titolo"])
        merged[k] = dict(b)

    for old in existing_bandi:
        k = dedup_key(old.get("link", ""), old.get("titolo", ""))
        if k in merged:
            cur = merged[k]
            # Se il foglio non ha scadenza ma noi avevamo già una data verificata e il bando non è scaduto, preservala
            if cur["stato"] != "scaduto" and not cur["data"] and old.get("data"):
                cur["data"] = old["data"]
                cur["dataLabel"] = old.get("dataLabel", "")
                if old.get("stato") == "scadenza":
                    cur["stato"] = "scadenza"
                    cur["tipoLabel"] = old.get("tipoLabel", cur["tipoLabel"])
            if cur["stato"] != "scaduto" and len(old.get("note", "")) > len(cur.get("note", "")) + 40:
                cur["note"] = old["note"]
            if not cur["link"] and old.get("link"):
                cur["link"] = old["link"]
        else:
            # Bando attivo già pubblicato (es. da bollettino) non ancora in Scadenzario: proteggi da pagine vuote
            if old.get("stato") != "scaduto":
                merged[k] = dict(old)
                preserved_extra += 1

    bandi_list = sorted(
        merged.values(),
        key=lambda b: (b.get("data", "") == "", b.get("data", "") or "9999-12-31", b.get("titolo", "").lower()),
    )

    allowed_urls = build_allowlist(scad_bandi, letture_rows, existing_bandi)
    letture_text, empty_pages, latest_date = summarize_letture_for_gemini(letture_rows)

    print("2) Generazione bozza bollettino...")
    new_bol, bol_status_note = call_gemini_bollettino(gemini_key, letture_text, latest_date, allowed_urls)
    final_bol = new_bol if new_bol is not None else existing_bol

    now_utc = datetime.now(timezone.utc)
    new_payload = {
        "aggiornato": now_utc.strftime("%d/%m/%Y %H:%M UTC"),
        "aggiornatoISO": now_utc.date().isoformat(),
        "fonte": "Scadenzario InfoBandi + Ultimo bollettino",
        "bollettino": final_bol,
        "bandi": bandi_list,
    }

    changed = canonical_content(new_payload) != canonical_content(existing)
    if not changed:
        print("Nessuna modifica sostanziale rispetto a main. Uscita pulita (nessuna PR creata).")
        return 0

    print("3) Rilevate novità: scrivo assets/bandi-dati.js e aggiorno cache-busting ?v=...")
    js_out = (
        "/* File generato automaticamente da .github/scripts/aggiorna_bandi_cloud.py (sola lettura). */\n"
        "window.INFOBANDI_BANDI = "
        + json.dumps(new_payload, ensure_ascii=False, indent=2)
        + ";\n"
    )
    if BANDI_FILE.exists() and b"\r\n" in BANDI_FILE.read_bytes():
        js_out = js_out.replace("\n", "\r\n")
    BANDI_FILE.write_bytes(js_out.encode("utf-8"))
    ver_tag = now_utc.strftime("%Y%m%d-%H%M")
    bumped = bump_index_version(ver_tag)
    print(f"   Cache-busting index.html aggiornato ({ver_tag}): {bumped}")

    # Differenze rispetto alla versione pubblicata
    old_keys = {dedup_key(b.get("link", ""), b.get("titolo", "")): b for b in existing_bandi}
    nuovi_titoli = [b["titolo"] for k, b in merged.items() if k not in old_keys]
    stati_cambiati = [
        f"{b['titolo']} (`{old_keys[k].get('stato')}` → `{b.get('stato')}`)"
        for k, b in merged.items()
        if k in old_keys and old_keys[k].get("stato") != b.get("stato")
    ]

    # Verifica HTTP sui link dei bandi attivi / in arrivo (e aggiornamenti bollettino)
    print("4) Controllo HTTP dei link ufficiali per la tabella di revisione...")
    urls_to_check: list[tuple[str, str, str]] = []
    for b in bandi_list:
        if b.get("stato") in ("scadenza", "aperto", "in_arrivo", "annunciato"):
            urls_to_check.append((b.get("area", ""), b.get("titolo", ""), b.get("link", "")))
    if final_bol:
        for it in final_bol.get("aggiornamenti", []):
            if it.get("link"):
                urls_to_check.append(("Bollettino", it.get("titolo", ""), it.get("link", "")))

    table_rows = []
    seen_check = set()
    ok_count = warn_count = 0
    for area, titolo, url in urls_to_check:
        ck = (titolo, url)
        if ck in seen_check:
            continue
        seen_check.add(ck)
        icon, desc = check_url_status(url)
        if icon in ("✅", "↪️"):
            ok_count += 1
        elif icon == "⚠️":
            warn_count += 1
        titolo_md = titolo.replace("|", "\\|")
        link_md = f"[Apri ↗]({url})" if url else "—"
        table_rows.append(f"| {icon} | **{area}** | {titolo_md} | {desc} | {link_md} |")

    lines = [
        "## Bozza aggiornamento Bonus e bandi LIVE",
        "",
        "Controlla rapidamente la tabella qui sotto, clicca i link che vuoi verificare e premi **Merge pull request** per pubblicare subito sul sito.",
        "",
        f"- **Bandi totali nella bacheca:** {len(bandi_list)} *(protetti da rimozione accidentale: {preserved_extra})*",
        f"- **Controllo link:** {ok_count} OK · {warn_count} da verificare",
        f"- **Bollettino:** {bol_status_note}",
        f"- **Aggiornamento automatico cache:** `assets/bandi-dati.js?v={ver_tag}`",
        "",
    ]
    if nuovi_titoli:
        lines.append("### 🆕 Nuovi bandi aggiunti")
        for t in nuovi_titoli:
            lines.append(f"- {t}")
        lines.append("")
    if stati_cambiati:
        lines.append("### 🔄 Cambi di stato")
        for s in stati_cambiati:
            lines.append(f"- {s}")
        lines.append("")
    if empty_pages:
        lines.append("### ⚠️ Pagine vuote nell'ultima estrazione (protette)")
        lines.append("Le seguenti fonti risultavano vuote in `Letture_Live`; i bandi già pubblicati sono stati mantenuti:")
        for ep in empty_pages:
            lines.append(f"- {ep}")
        lines.append("")

    lines.extend([
        "### 🔗 Verifica link cliccabili",
        "| Stato | Area | Bando / Avviso | Esito HTTP | Link |",
        "| :---: | :--- | :--- | :--- | :---: |",
    ])
    lines.extend(table_rows or ["| — | — | Nessun link attivo da verificare | — | — |"])
    lines.extend([
        "",
        "---",
        "*Questa Pull Request è stata creata automaticamente in sola lettura dal Foglio Google. Nulla viene pubblicato finché non premi **Merge**.*",
    ])
    PR_BODY_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"OK: {len(bandi_list)} bandi, tabella con {len(table_rows)} righe pronta in {PR_BODY_FILE.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
