"""
Gestione Corrispettivi di Cassa e POS
Applicazione per attività commerciali al dettaglio
"""

from flask import Flask, render_template, request, jsonify, send_file
from datetime import datetime, date
import sqlite3
import os
import json
from io import BytesIO

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), "corrispettivi.db")


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.executescript("""
        CREATE TABLE IF NOT EXISTS vendite (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            data        TEXT    NOT NULL,          -- YYYY-MM-DD
            ora         TEXT    NOT NULL,          -- HH:MM:SS
            descrizione TEXT,
            importo     REAL    NOT NULL,
            iva_rate    REAL    NOT NULL DEFAULT 22.0,  -- aliquota IVA %
            metodo      TEXT    NOT NULL,          -- CONTANTI / POS / MISTO
            importo_contanti REAL NOT NULL DEFAULT 0,
            importo_pos      REAL NOT NULL DEFAULT 0,
            note        TEXT
        );

        CREATE TABLE IF NOT EXISTS chiusure (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            data            TEXT    NOT NULL UNIQUE,
            totale          REAL    NOT NULL,
            totale_contanti REAL    NOT NULL,
            totale_pos      REAL    NOT NULL,
            totale_imponibile REAL  NOT NULL,
            totale_iva      REAL    NOT NULL,
            n_operazioni    INTEGER NOT NULL,
            chiuso_alle     TEXT    NOT NULL,
            note            TEXT
        );

        CREATE TABLE IF NOT EXISTS impostazioni (
            chiave  TEXT PRIMARY KEY,
            valore  TEXT
        );

        INSERT OR IGNORE INTO impostazioni VALUES ('ragione_sociale', 'La Mia Attività');
        INSERT OR IGNORE INTO impostazioni VALUES ('indirizzo', 'Via Roma 1, 00100 Roma');
        INSERT OR IGNORE INTO impostazioni VALUES ('partita_iva', '00000000000');
        INSERT OR IGNORE INTO impostazioni VALUES ('codice_fiscale', '');
        INSERT OR IGNORE INTO impostazioni VALUES ('iva_default', '22');
    """)
    conn.commit()
    conn.close()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def today_str():
    return date.today().isoformat()


def calcola_iva(importo_lordo: float, aliquota: float):
    """Restituisce (imponibile, iva) dato il lordo e l'aliquota %."""
    imponibile = round(importo_lordo / (1 + aliquota / 100), 4)
    iva = round(importo_lordo - imponibile, 4)
    return imponibile, iva


def totali_giorno(data: str, conn):
    rows = conn.execute(
        "SELECT * FROM vendite WHERE data = ?", (data,)
    ).fetchall()
    totale = sum(r["importo"] for r in rows)
    totale_contanti = sum(r["importo_contanti"] for r in rows)
    totale_pos = sum(r["importo_pos"] for r in rows)
    imponibile = 0.0
    iva_tot = 0.0
    for r in rows:
        imp, iva = calcola_iva(r["importo"], r["iva_rate"])
        imponibile += imp
        iva_tot += iva
    return {
        "data": data,
        "totale": round(totale, 2),
        "totale_contanti": round(totale_contanti, 2),
        "totale_pos": round(totale_pos, 2),
        "totale_imponibile": round(imponibile, 2),
        "totale_iva": round(iva_tot, 2),
        "n_operazioni": len(rows),
    }


def get_impostazioni(conn):
    rows = conn.execute("SELECT chiave, valore FROM impostazioni").fetchall()
    return {r["chiave"]: r["valore"] for r in rows}


# ---------------------------------------------------------------------------
# Routes — Pagine HTML
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/storico")
def storico():
    return render_template("storico.html")


@app.route("/impostazioni")
def impostazioni_page():
    return render_template("impostazioni.html")


# ---------------------------------------------------------------------------
# API — Vendite
# ---------------------------------------------------------------------------

@app.route("/api/vendite", methods=["GET"])
def api_vendite_list():
    data = request.args.get("data", today_str())
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM vendite WHERE data = ? ORDER BY ora DESC", (data,)
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/vendite", methods=["POST"])
def api_vendite_add():
    payload = request.get_json(force=True)
    importo = float(payload["importo"])
    metodo = payload.get("metodo", "CONTANTI").upper()
    iva_rate = float(payload.get("iva_rate", 22))
    descrizione = payload.get("descrizione", "")
    note = payload.get("note", "")

    if metodo == "CONTANTI":
        imp_contanti, imp_pos = importo, 0.0
    elif metodo == "POS":
        imp_contanti, imp_pos = 0.0, importo
    else:  # MISTO
        imp_contanti = float(payload.get("importo_contanti", 0))
        imp_pos = round(importo - imp_contanti, 2)

    now = datetime.now()
    conn = get_db()
    # Controlla che il giorno non sia già chiuso
    giorno_chiuso = conn.execute(
        "SELECT id FROM chiusure WHERE data = ?", (now.date().isoformat(),)
    ).fetchone()
    if giorno_chiuso:
        conn.close()
        return jsonify({"error": "La giornata è già stata chiusa. Non è possibile aggiungere vendite."}), 409

    conn.execute(
        """INSERT INTO vendite
           (data, ora, descrizione, importo, iva_rate, metodo,
            importo_contanti, importo_pos, note)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (now.date().isoformat(), now.strftime("%H:%M:%S"),
         descrizione, importo, iva_rate, metodo,
         imp_contanti, imp_pos, note)
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True}), 201


@app.route("/api/vendite/<int:vid>", methods=["DELETE"])
def api_vendite_delete(vid):
    conn = get_db()
    row = conn.execute("SELECT data FROM vendite WHERE id=?", (vid,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "Vendita non trovata"}), 404
    giorno_chiuso = conn.execute(
        "SELECT id FROM chiusure WHERE data = ?", (row["data"],)
    ).fetchone()
    if giorno_chiuso:
        conn.close()
        return jsonify({"error": "La giornata è già chiusa. Impossibile eliminare."}), 409
    conn.execute("DELETE FROM vendite WHERE id=?", (vid,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# API — Totali giorno
# ---------------------------------------------------------------------------

@app.route("/api/totali")
def api_totali():
    data = request.args.get("data", today_str())
    conn = get_db()
    t = totali_giorno(data, conn)
    chiusa = conn.execute(
        "SELECT chiuso_alle FROM chiusure WHERE data=?", (data,)
    ).fetchone()
    conn.close()
    t["chiusa"] = bool(chiusa)
    t["chiusa_alle"] = chiusa["chiuso_alle"] if chiusa else None
    return jsonify(t)


# ---------------------------------------------------------------------------
# API — Chiusura giornaliera
# ---------------------------------------------------------------------------

@app.route("/api/chiudi", methods=["POST"])
def api_chiudi():
    payload = request.get_json(force=True) or {}
    data = payload.get("data", today_str())
    note = payload.get("note", "")
    conn = get_db()

    if conn.execute("SELECT id FROM chiusure WHERE data=?", (data,)).fetchone():
        conn.close()
        return jsonify({"error": "Giornata già chiusa"}), 409

    t = totali_giorno(data, conn)
    if t["n_operazioni"] == 0:
        conn.close()
        return jsonify({"error": "Nessuna vendita registrata per questo giorno"}), 400

    conn.execute(
        """INSERT INTO chiusure
           (data, totale, totale_contanti, totale_pos,
            totale_imponibile, totale_iva, n_operazioni, chiuso_alle, note)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (data, t["totale"], t["totale_contanti"], t["totale_pos"],
         t["totale_imponibile"], t["totale_iva"], t["n_operazioni"],
         datetime.now().strftime("%H:%M:%S"), note)
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "totali": t})


# ---------------------------------------------------------------------------
# API — Storico chiusure
# ---------------------------------------------------------------------------

@app.route("/api/chiusure")
def api_chiusure():
    mese = request.args.get("mese")  # formato YYYY-MM
    conn = get_db()
    if mese:
        rows = conn.execute(
            "SELECT * FROM chiusure WHERE data LIKE ? ORDER BY data DESC",
            (f"{mese}%",)
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM chiusure ORDER BY data DESC LIMIT 60"
        ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/chiusure/<string:data>")
def api_chiusura_dettaglio(data):
    conn = get_db()
    chiusura = conn.execute(
        "SELECT * FROM chiusure WHERE data=?", (data,)
    ).fetchone()
    vendite = conn.execute(
        "SELECT * FROM vendite WHERE data=? ORDER BY ora", (data,)
    ).fetchall()
    impostazioni = get_impostazioni(conn)
    conn.close()
    if not chiusura:
        return jsonify({"error": "Chiusura non trovata"}), 404
    return jsonify({
        "chiusura": dict(chiusura),
        "vendite": [dict(v) for v in vendite],
        "impostazioni": impostazioni,
    })


# ---------------------------------------------------------------------------
# API — Riepilogo mensile
# ---------------------------------------------------------------------------

@app.route("/api/riepilogo_mensile")
def api_riepilogo_mensile():
    anno = request.args.get("anno", str(date.today().year))
    conn = get_db()
    rows = conn.execute(
        """SELECT substr(data,1,7) as mese,
                  SUM(totale) as totale,
                  SUM(totale_contanti) as contanti,
                  SUM(totale_pos) as pos,
                  SUM(totale_imponibile) as imponibile,
                  SUM(totale_iva) as iva,
                  COUNT(*) as giorni
           FROM chiusure
           WHERE data LIKE ?
           GROUP BY mese
           ORDER BY mese DESC""",
        (f"{anno}%",)
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


# ---------------------------------------------------------------------------
# API — Impostazioni
# ---------------------------------------------------------------------------

@app.route("/api/impostazioni", methods=["GET"])
def api_impostazioni_get():
    conn = get_db()
    data = get_impostazioni(conn)
    conn.close()
    return jsonify(data)


@app.route("/api/impostazioni", methods=["POST"])
def api_impostazioni_set():
    payload = request.get_json(force=True)
    conn = get_db()
    for k, v in payload.items():
        conn.execute(
            "INSERT OR REPLACE INTO impostazioni (chiave, valore) VALUES (?,?)",
            (k, str(v))
        )
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    init_db()
    print("=" * 60)
    print("  Gestione Corrispettivi - avviato su http://localhost:5000")
    print("=" * 60)
    app.run(debug=True, port=5000)
